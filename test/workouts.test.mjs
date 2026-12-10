import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultPlan, defaults, initialState} from '../web/model.mjs';
import {HttpError} from '../server/http.mjs';
import {auditHistory, syncState} from '../server/workouts.mjs';

function databaseFixture({failInsert=false,role='member',revision=0}={}) {
  const stored = {profile:{...defaults},plan:defaultPlan(),revision,history:[]};
  const trace = {commits:0,rollbacks:0,releases:0,inserted:[],batchSizes:[]};
  const execute = async (sql, params=[]) => {
    if (sql.startsWith('SELECT role FROM rb_accounts')) return [[{role}], []];
    if (sql.startsWith('UPDATE rb_preferences')) {
      const [profile,plan,revision] = params;
      if (Number(revision)>stored.revision) Object.assign(stored,{profile:JSON.parse(profile),plan:JSON.parse(plan),revision:Number(revision)});
      return [{affectedRows:1}, []];
    }
    if (sql.startsWith('INSERT INTO rb_training')) {
      if (failInsert) throw Error('simulated insert failure');
      trace.batchSizes.push(params.length / 7);
      const batch=[];
      for (let offset=0;offset<params.length;offset+=7) {
        const [accountId,id,date,at,title,difficulty,items] = params.slice(offset,offset+7);
        batch.push({accountId,id,date,at,title,difficulty,items:JSON.parse(items)});
      }
      trace.inserted.push(...batch);
      stored.history.push(...batch);
      return [{affectedRows:batch.length}, []];
    }
    if (sql.startsWith('SELECT profile,plan,revision')) return [[{profile:JSON.stringify(stored.profile),plan:JSON.stringify(stored.plan),revision:String(stored.revision)}], []];
    if (sql.startsWith('SELECT workout_id AS id')) return [stored.history.map(row=>({id:row.id,date:row.date,at:row.at,title:row.title,difficulty:row.difficulty,items:JSON.stringify(row.items)})), []];
    throw Error('Unexpected SQL: '+sql);
  };
  const connection = {execute,beginTransaction:async()=>{},commit:async()=>{trace.commits++;},rollback:async()=>{trace.rollbacks++;},release:()=>{trace.releases++;}};
  return {pool:{getConnection:async()=>connection},stored,trace};
}

function sampleWorkout(id='session-1', title='Toàn thân A') {
  return {id,date:'2026-12-10',at:'2026-12-10T11:30:00.000Z',title,difficulty:'Vừa',items:[{exercise:'squat',sets:[{reps:10,kg:0}]}]};
}

test('sync rejects malformed state before opening a database transaction', async () => {
  let opened=false;
  const pool={getConnection:async()=>{opened=true;throw Error('should not connect');}};
  await assert.rejects(syncState(pool,'member-id',{...initialState(),profile:{...defaults,days:0}}),error=>error instanceof HttpError&&error.status===400);
  assert.equal(opened,false);
});

test('sync atomically saves newer preferences and immutable deduplicated date history', async () => {
  const {pool,stored,trace}=databaseFixture();
  const state={...initialState(),profile:{...defaults,goal:'Tăng cơ'},revision:42,history:[sampleWorkout('repeat','First'),sampleWorkout('repeat','Last')]};
  const result=await syncState(pool,'member-id',state);
  assert.equal(result.revision,42);
  assert.equal(result.profile.goal,'Tăng cơ');
  assert.equal(result.history.length,1);
  assert.equal(result.history[0].title,'Last');
  assert.equal(trace.inserted.length,1);
  assert.equal(trace.inserted[0].date,'2026-12-10');
  assert.equal(trace.commits,1);
  assert.equal(trace.rollbacks,0);
  assert.equal(trace.releases,1);
  assert.equal(stored.history[0].accountId,'member-id');
});

test('sync rolls the transaction back when a history write fails', async () => {
  const {pool,trace}=databaseFixture({failInsert:true});
  const state={...initialState(),revision:7,history:[sampleWorkout()]};
  await assert.rejects(syncState(pool,'member-id',state),/simulated insert failure/);
  assert.equal(trace.commits,0);
  assert.equal(trace.rollbacks,1);
  assert.equal(trace.releases,1);
});

test('history audit rejects non-object ranges before querying accounts', async () => {
  let queried=false;
  const pool={execute:async()=>{queried=true;return [[],[]];}};
  for (const range of [null, '2026-12-10', [], 4]) {
    await assert.rejects(auditHistory(pool,'member-id',range),error=>error instanceof HttpError&&error.status===400);
  }
  assert.equal(queried,false);
});

test('history audit rejects impossible or reversed day filters', async () => {
  let queried=false;
  const pool={execute:async()=>{queried=true;return [[],[]];}};
  for (const range of [{from:'2026-02-30'}, {to:'2026-12-11T00:00:00Z'}, {from:'2026-12-11',to:'2026-12-10'}]) {
    await assert.rejects(auditHistory(pool,'member-id',range),error=>error instanceof HttpError&&error.status===400);
  }
  assert.equal(queried,false);
});

test('history audit passes either one-sided date bound through to SQL', async () => {
  const calls=[];
  const pool={execute:async(sql,params)=>{
    calls.push({sql,params});
    if (sql.startsWith('SELECT id,username')) return [[{id:'member-id',username:'ana',name:'Ana'}],[]];
    return [[],[]];
  }};
  await auditHistory(pool,'member-id',{from:'2026-12-01'});
  assert.deepEqual(calls[1].params,['member-id','2026-12-01','9999-12-31']);
  calls.length=0;
  await auditHistory(pool,'member-id',{to:'2026-12-10'});
  assert.deepEqual(calls[1].params,['member-id','0000-01-01','2026-12-10']);
});

test('history audit returns not found without querying sessions for deleted accounts', async () => {
  const calls=[];
  const pool={execute:async(sql,params)=>{calls.push({sql,params});return [[],[]];}};
  await assert.rejects(auditHistory(pool,'removed-id',{}),error=>error instanceof HttpError&&error.status===404);
  assert.equal(calls.length,1);
  assert.match(calls[0].sql,/FROM rb_accounts/);
});

test('sync blocks administrator accounts before changing member preferences', async () => {
  const {pool,trace,stored}=databaseFixture({role:'admin'});
  await assert.rejects(syncState(pool,'admin-id',{...initialState(),revision:4,history:[sampleWorkout()]}),
    error=>error instanceof HttpError&&error.status===403);
  assert.equal(stored.revision,0);
  assert.equal(trace.inserted.length,0);
  assert.equal(trace.commits,0);
  assert.equal(trace.rollbacks,1);
  assert.equal(trace.releases,1);
});

test('sync writes large history in bounded batches of one hundred rows', async () => {
  const {pool,trace}=databaseFixture();
  const history=Array.from({length:205},(_,index)=>sampleWorkout('workout-'+index));
  const result=await syncState(pool,'member-id',{...initialState(),revision:12,history});
  assert.equal(result.history.length,205);
  assert.deepEqual(trace.batchSizes,[100,100,5]);
  assert.equal(trace.commits,1);
});

test('stale sync keeps server preferences while still importing offline workouts', async () => {
  const {pool,stored,trace}=databaseFixture({revision:20});
  const stale={...initialState(),profile:{...defaults,goal:'Tăng cơ'},revision:12,history:[sampleWorkout('offline-session')]};
  const result=await syncState(pool,'member-id',stale);
  assert.equal(stored.revision,20);
  assert.equal(stored.profile.goal,defaults.goal);
  assert.equal(result.revision,20);
  assert.equal(result.history.length,1);
  assert.equal(result.history[0].id,'offline-session');
  assert.equal(trace.commits,1);
});
