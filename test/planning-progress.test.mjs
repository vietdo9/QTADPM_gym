import test from 'node:test';
import assert from 'node:assert/strict';
import {defaults,defaultPlan,weekDays} from '../web/model.mjs';
import {proposalPlan,readProfile,replacePlanDay,requestCoach} from '../web/planning.mjs';
import {filterHistory,summarizeWeek} from '../web/progress.mjs';

const session=(date,id,sets=1)=>({id,date,at:`${date}T12:00:00.000Z`,title:'Buổi tập',difficulty:'Vừa',items:[{exercise:'squat',sets:Array.from({length:sets},()=>({reps:10,kg:20}))}]});

test('profile form converts numbers and rejects invalid choices and bounds',()=>{
  const value=readProfile({...defaults,days:'4',minutes:'45'});
  assert.equal(value.days,4);
  assert.equal(value.minutes,45);
  assert.equal(Object.hasOwn(readProfile({...defaults,unexpected:'injected'}),'unexpected'),false);
  assert.throws(()=>readProfile({...defaults,days:'0'}),/Kiểm tra/);
  assert.throws(()=>readProfile({...defaults,gear:'unknown'}),/Kiểm tra/);
  assert.throws(()=>readProfile(null),/Kiểm tra/);
});

test('plan day editor keeps sorted, validated plans and prevents duplicate exercises or dates',()=>{
  const plan=defaultPlan({...defaults,days:3});
  const moved={...plan[0],day:6};
  const updated=replacePlanDay(plan,0,moved);
  assert.equal(plan[0].day,0,'editing returns a new plan without mutating the saved plan');
  assert.notEqual(updated[0].exercises,plan[0].exercises);
  assert.equal(updated[0].day,2);
  assert.equal(updated.at(-1).day,6);
  assert.throws(()=>replacePlanDay(plan,0,{...plan[0],day:plan[1].day}),/Kiểm tra/);
  assert.throws(()=>replacePlanDay(plan,0,{...plan[0],exercises:[...plan[0].exercises,plan[0].exercises[0]]}),/Kiểm tra/);
  assert.throws(()=>replacePlanDay(plan,5,plan[0]),/không còn/);
  assert.throws(()=>replacePlanDay(plan,0,null),/Kiểm tra/);
  assert.throws(()=>replacePlanDay(null,0,plan[0]),/không còn/);
});

test('proposal application revalidates the current gear and strips untrusted fields',()=>{
  const plan=defaultPlan({...defaults,days:3});
  const proposal={plan:plan.map(day=>({...day,secret:'ignored'}))};
  const accepted=proposalPlan(proposal,{...defaults,days:3});
  assert.equal(accepted.length,3);
  assert.equal(Object.hasOwn(accepted[0],'secret'),false);
  assert.throws(()=>proposalPlan({plan:plan.map((day,index)=>index?day:{...day,exercises:[{exercise:'row',sets:2,reps:10}]})},{...defaults,days:3}),/hồ sơ hiện tại/);
  assert.throws(()=>proposalPlan({plan:plan.slice(0,1)},{...defaults,days:3}),/hồ sơ hiện tại/);
  assert.throws(()=>proposalPlan(proposal,null),/hồ sơ hiện tại/);
});

test('weekly summary counts scheduled training days, volume and out-of-plan sessions',()=>{
  const today=new Date(2026,11,10,12);
  const days=weekDays(today);
  const plan=[{day:0},{day:2},{day:4}];
  const history=[session(days[0].key,'monday',2),session(days[3].key,'thursday'),session('2026-11-30','older')];
  const result=summarizeWeek(history,plan,today);
  assert.equal(result.totals.workouts,2);
  assert.equal(result.totals.sets,3);
  assert.equal(result.totals.reps,30);
  assert.equal(result.totals.load,600);
  assert.equal(result.days[0].load,400);
  assert.equal(result.days[0].reps,20);
  assert.equal(result.days[0].workouts,1);
  assert.equal(result.scheduled,3);
  assert.equal(result.completed,1);
  assert.equal(result.missed,2);
  assert.equal(result.extraWorkouts,1);
  assert.equal(result.completionRate,33);
  assert.equal(result.days[3].scheduled,false);
  assert.equal(result.records.some(item=>item.id==='older'),false);
});

test('history filters validate calendar dates and inclusive boundaries',()=>{
  const history=[session('2026-12-01','one'),session('2026-12-02','two')];
  assert.deepEqual(filterHistory(history,{from:'2026-12-01',to:'2026-12-01'}).map(item=>item.id),['one']);
  assert.deepEqual(filterHistory(history).map(item=>item.id),['two','one']);
  assert.deepEqual(filterHistory(history,{from:'2026-02-30'}),[]);
  assert.deepEqual(filterHistory(history,{from:'2026-12-02',to:'2026-12-01'}),[]);
  assert.deepEqual(filterHistory(history,{exercise:'unknown'}),[]);
  assert.deepEqual(filterHistory(null),[]);
  assert.equal(filterHistory(history,null).length,2);
});

test('weekly ranges cross month and year boundaries from local Monday through Sunday',()=>{
  const days=weekDays(new Date(2023,0,1,12));
  assert.equal(days[0].key,'2022-12-26');
  assert.equal(days.at(-1).key,'2023-01-01');
  assert.equal(days[0].title,'Thứ Hai');
  assert.equal(days.at(-1).title,'Chủ nhật');
});

test('weekly progress remains finite for an empty plan and logs unscheduled activity',()=>{
  const today=new Date(2026,11,10,12);
  const record=session(weekDays(today)[2].key,'rest-day');
  const result=summarizeWeek([record],[],today);
  assert.equal(result.scheduled,0);
  assert.equal(result.completionRate,0);
  assert.equal(result.missed,0);
  assert.equal(result.extraWorkouts,1);
  assert.equal(Number.isFinite(result.completionRate),true);
});

test('weekly summary rejects an invalid anchor date instead of emitting broken day keys',()=>{
  assert.throws(()=>summarizeWeek([],[],new Date(Number.NaN)),/Ngày tổng kết không hợp lệ/);
});

test('duplicate coach actions share one request and one proposal',async()=>{
  globalThis.location={hash:'#progress'};
  let calls=0,flushes=0,proposal;
  let finish;
  const ctx={flush:async()=>{flushes++;},api:()=>{calls++;return new Promise(resolve=>{finish=resolve;});},setProposal:value=>proposal=value,render(){}};
  const button={disabled:false,textContent:'Create'};
  const first=requestCoach(ctx,'plan',button);
  const duplicate=requestCoach(ctx,'plan',button);
  assert.equal(first,duplicate);
  await Promise.resolve();
  assert.equal(calls,1);
  assert.equal(flushes,1);
  finish({message:'ok'});
  await first;
  assert.equal(proposal.message,'ok');
  assert.equal(location.hash,'plan');
  assert.equal(button.disabled,true);
});

test('coach response is ignored after navigating away from the initiating screen',async()=>{
  globalThis.location={hash:'#progress'};
  let finish,proposals=0;
  const ctx={flush:async()=>{},api:()=>new Promise(resolve=>{finish=resolve;}),setProposal:()=>proposals++,render(){},notify(){}};
  const button={disabled:false,textContent:'Review'};
  const pending=requestCoach(ctx,'review',button);
  await Promise.resolve();
  location.hash='workout';
  finish({message:'stale'});
  await pending;
  assert.equal(proposals,0);
  assert.equal(location.hash,'workout');
});

test('coach response is ignored when its source profile changes in flight',async()=>{
  globalThis.location={hash:'#plan'};
  let finish,proposals=0;
  const ctx={state:{profile:{days:3},plan:[]},flush:async()=>{},api:()=>new Promise(resolve=>{finish=resolve;}),setProposal:()=>proposals++,render(){},notify(){}};
  const pending=requestCoach(ctx,'plan',{disabled:false,textContent:'Create'});
  await Promise.resolve();
  await Promise.resolve();
  ctx.state.profile.days=4;
  finish({message:'stale'});
  await pending;
  assert.equal(proposals,0);
  assert.equal(location.hash,'#plan');
});

test('coach sync failure restores the action and reports a retryable message',async()=>{
  globalThis.location={hash:'#plan'};
  const notices=[];
  const ctx={flush:async()=>{throw Error('offline');},api:async()=>{throw Error('must not call');},setProposal(){},render(){},notify:value=>notices.push(value)};
  const button={disabled:false,textContent:'Create'};
  await requestCoach(ctx,'plan',button);
  assert.equal(button.disabled,false);
  assert.equal(button.textContent,'Tạo giáo án bằng AI');
  assert.deepEqual(notices,['offline']);
});
