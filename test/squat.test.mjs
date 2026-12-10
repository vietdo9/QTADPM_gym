import test from 'node:test';
import assert from 'node:assert/strict';
import {createRepCounter, poseLeg} from '../web/squat.mjs';

const poseAt = angle => {
  const rad = (180-angle)*Math.PI/180;
  const hip={x:.5,y:.3,visibility:.99};
  const knee={x:.5,y:.6,visibility:.99};
  const ankle={x:.5+Math.sin(rad)*.25,y:.6+Math.cos(rad)*.25,visibility:.99};
  return [hip,knee,ankle];
};

test('poseLeg returns no angle when every leg has a missing or low visibility joint',()=>{
  const points=Array.from({length:33},()=>({x:.5,y:.5,visibility:.9,presence:.9}));
  points[25].visibility=.2;
  points[26].visibility=.2;
  assert.equal(poseLeg(points,640,480),null);
});

test('poseLeg calculates a straight knee from visible hip, knee and ankle landmarks',()=>{
  const points=Array.from({length:33},()=>({x:.5,y:.5,visibility:.95,presence:.95}));
  points[23]={x:.5,y:.2,visibility:.95,presence:.95};
  points[25]={x:.5,y:.5,visibility:.95,presence:.95};
  points[27]={x:.5,y:.8,visibility:.95,presence:.95};
  assert.ok(Math.abs(poseLeg(points,640,480).angle-180)<1);
});

test('rep counter completes only a full stand, squat, stand cycle',()=>{
  const counter=createRepCounter();
  [170,171,151,120,100,95,110,140,158,171,174].forEach((angle,i)=>counter.push(angle,i*100));
  assert.equal(counter.reps.length,1);
  assert.ok(counter.reps[0].angle<=122); // reports the smoothed lowest knee angle
  assert.equal(counter.reps[0].at,1);
});

test('rep counter requires the bottom phase to persist beyond a transient bounce',()=>{
  const counter=createRepCounter();
  [[170,0],[170,60],[100,80],[170,100],[170,160],[170,220],
    [100,280],[100,340],[100,400],[100,460],[100,520],[100,580],[150,640],[170,700],[170,760]]
    .forEach(([angle,time])=>counter.push(angle,time));
  assert.equal(counter.reps.length,1);
});

test('loss of pose resets an interrupted repetition and does not fabricate a count',()=>{
  const counter=createRepCounter();
  [170,170,118,105].forEach((angle,i)=>counter.push(angle,i*100));
  counter.push(null,1000);
  counter.push(null,1800);
  [170,170,118,105,170,171].forEach((angle,i)=>counter.push(angle,1900+i*100));
  assert.equal(counter.reps.length,1);
});

test('invalid angle samples cannot perturb a completed repetition',()=>{
  const counter=createRepCounter();
  [170,170,120,95,158,170].forEach((angle,i)=>counter.push(angle,i*100));
  [NaN,Infinity,-1].forEach((angle,i)=>counter.push(angle,700+i*100));
  assert.equal(counter.reps.length,1);
});

test('non-finite timestamps are ignored without changing the active phase',()=>{
  const counter=createRepCounter();
  [170,170,115,100].forEach((angle,i)=>counter.push(angle,i*100));
  counter.push(170,NaN);
  [115,100,100,170,170].forEach((angle,i)=>counter.push(angle,400+i*100));
  assert.equal(counter.reps.length,1);
});

test('rep thresholds can be tuned for a deeper squat and stronger recovery',()=>{
  const counter=createRepCounter({bottomAngle:110,returnAngle:165,minBottomMs:0});
  [170,170,130,95,90,90,90,120,155,168,172,172,172].forEach((angle,i)=>counter.push(angle,i*100));
  assert.equal(counter.reps.length,1);
  assert.ok(counter.reps[0].angle<=110);
});
