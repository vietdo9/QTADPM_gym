import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,weekDays} from '../web/model.mjs';
import {coach} from '../server/coach.mjs';

const valid=value=>async()=>({ok:true,json:async()=>({output:[{content:[{type:'output_text',text:JSON.stringify(value)}]}]})});
const response=(value,ok=true)=>({ok,json:async()=>({output:[{content:[{type:'output_text',text:JSON.stringify(value)}]}]})});

test('AI validates mode and requires a configured server key without calling the provider',async()=>{
  let called=false;
  const request=async()=>{called=true;return response({});};
  await assert.rejects(coach('other',initialState(),{request}),{status:400});
  await assert.rejects(coach('plan',initialState(),{request,key:''}),{status:503});
  assert.equal(called,false);
});

test('AI plan request uses strict schema, disables storage, limits exercises, and sorts the accepted plan',async()=>{
  const state=initialState();
  const plan=[...state.plan].reverse();
  let sent;
  const result=await coach('plan',state,{key:'mock-key',model:'test-model',request:async(url,options)=>{
    sent={url,options};return response({message:'  Phù hợp với thời lượng của bạn.  ',plan});
  }});
  assert.equal(sent.url,'https://api.openai.com/v1/responses');
  assert.equal(sent.options.method,'POST');
  assert.equal(sent.options.headers.Authorization,'Bearer mock-key');
  const body=JSON.parse(sent.options.body);
  assert.equal(body.store,false);
  assert.equal(body.model,'test-model');
  assert.equal(body.text.format.strict,true);
  assert.equal(body.text.format.schema.additionalProperties,false);
  assert.equal(body.text.format.schema.properties.plan.maxItems,5);
  assert.equal(body.text.format.schema.properties.plan.items.properties.day.minimum,0);
  assert.equal(body.text.format.schema.properties.plan.items.properties.exercises.items.properties.reps.maximum,50);
  assert.equal(result.message,'Phù hợp với thời lượng của bạn.');
  assert.deepEqual(result.plan.map(day=>day.day),[...result.plan.map(day=>day.day)].sort((a,b)=>a-b));
  const input=JSON.parse(body.input);
  assert.equal('sessions' in input,false);
  assert.equal('row' in input.allowed,false);
});

test('AI review sends only this week’s selected workout fields and returns a validated next plan',async()=>{
  const state=initialState();
  state.profile.secret='should not leave the server';
  const day=weekDays()[0].key;
  state.history=[{id:'private',date:day,difficulty:'Vừa',title:'private title',accountId:'private account',items:[{exercise:'squat',sets:[{reps:10,kg:20,comment:'private'}]}]}];
  let sent;
  const result=await coach('review',state,{key:'mock-key',request:async(url,options)=>{
    sent=JSON.parse(options.body);return response({message:'Tuần này có một buổi đã ghi. Tăng dần tải ở buổi kế tiếp.',plan:state.plan});
  }});
  const input=JSON.parse(sent.input);
  assert.equal(input.sessions.length,1);
  assert.deepEqual(Object.keys(input.sessions[0]),['date','difficulty','items']);
  assert.deepEqual(Object.keys(input.sessions[0].items[0].sets[0]),['reps','kg']);
  assert.equal(JSON.stringify(input).includes('private'),false);
  assert.equal(JSON.stringify(input).includes('should not leave the server'),false);
  assert.deepEqual(Object.keys(input.profile),['goal','level','gear','days','minutes']);
  assert.equal(input.report.workouts,1);
  assert.match(sent.options.body,/report\.workouts bằng 0/);
  assert.match(sent.options.body,/tối đa 15 buổi/);
  assert.match(result.message,/một buổi/);
});

test('AI review sorts its sample by recency and reports full-week metrics',async()=>{
  const state=initialState();
  const day=weekDays()[0].key;
  state.history=Array.from({length:17},(_,i)=>({date:day,at:`${day}T${String(i).padStart(2,'0')}:00:00.000Z`,difficulty:'Vừa',items:[{exercise:'squat',sets:[{reps:i+1,kg:20}]}]}));
  let input;
  await coach('review',state,{key:'mock-key',request:async(url,options)=>{
    input=JSON.parse(JSON.parse(options.body).input);
    return response({message:'Tóm tắt 17 buổi.',plan:state.plan});
  }});
  assert.equal(input.sessions.length,15);
  assert.equal(input.sessions[0].items[0].sets[0].reps,17);
  assert.equal(input.sessions.at(-1).items[0].sets[0].reps,3);
  assert.equal(input.sessions[0].date,day);
  assert.deepEqual(input.report,{workouts:17,sets:17,reps:153,load:3060});
});

test('AI review reports an empty week explicitly with zeroed totals',async()=>{
  const state=initialState();
  state.history=[];
  let body;
  await coach('review',state,{key:'mock-key',request:async(url,options)=>{
    body=JSON.parse(options.body);
    return response({message:'Chưa có buổi tập nào được ghi nhận.',plan:state.plan});
  }});
  assert.deepEqual(JSON.parse(body.input).report,{workouts:0,sets:0,reps:0,load:0});
  assert.deepEqual(JSON.parse(body.input).sessions,[]);
  assert.match(body.instructions,/report\.workouts bằng 0/);
});

test('AI rejects malformed, out-of-equipment and extra-field proposals',async()=>{
  const state=initialState();
  const bad=[
    {message:'',plan:state.plan},
    {message:'Lịch',plan:[null]},
    {message:'Lịch',plan:state.plan.slice(0,1)},
    {message:'Lịch',plan:state.plan.map(day=>({...day,exercises:[{exercise:'row',sets:2,reps:10}]}))},
    {message:'Lịch',plan:state.plan.map((day,index)=>index?{...day,day:state.plan[0].day}:day)},
    {message:'Lịch',plan:state.plan.map((day,index)=>index?day:{...day,exercises:[...day.exercises,day.exercises[0]]})},
    {message:'Lịch',plan:state.plan.map((day,index)=>index?day:{...day,exercises:day.exercises.map(item=>({...item,reps:51}))})},
    {message:'L'.repeat(1801),plan:state.plan},
    {message:'Lịch',plan:state.plan,extra:'unexpected'},
    {message:'Lịch',plan:state.plan.map(day=>({...day,extra:true}))}
  ];
  for(const value of bad)await assert.rejects(coach('plan',state,{key:'mock-key',request:valid(value)}),{status:502});
});

test('AI hides provider and parse errors behind a stable service response',async()=>{
  const state=initialState();
  await assert.rejects(coach('plan',state,{key:'mock-key',request:async()=>{throw Error('private provider detail');}}),{status:502,message:'AI chưa trả về giáo án hợp lệ. Hãy thử lại hoặc dùng lịch mẫu.'});
  await assert.rejects(coach('plan',state,{key:'mock-key',request:async()=>response({},false)}),{status:502});
  await assert.rejects(coach('plan',state,{key:'mock-key',request:async()=>({ok:true,json:async()=>({output:[]})})}),{status:502});
});
