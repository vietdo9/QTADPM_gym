import test from 'node:test';
import assert from 'node:assert/strict';
import {attachSquatCount,canAddSet,canRemoveSet,formatRestClock,lastSetRequiresConfirmation,normalizeRestDuration,normalizeSet,normalizeSetCount,restDeadline,restoreRestTimer,secondsRemaining,validSetInput} from '../web/workout_state.mjs';

test('set counts stay within the supported range and reject fractions',()=>{
  assert.equal(normalizeSetCount(0),1);
  assert.equal(normalizeSetCount(4.5),1);
  assert.equal(normalizeSetCount(99),10);
});

test('set controls preserve one required set and enforce the maximum',()=>{
  assert.equal(canRemoveSet([]),false);
  assert.equal(canRemoveSet([{}]),false);
  assert.equal(canRemoveSet([{},{}]),true);
  assert.equal(canAddSet(Array(9).fill({})),true);
  assert.equal(canAddSet(Array(10).fill({})),false);
  assert.equal(lastSetRequiresConfirmation([{}, {done:true}]),true);
  assert.equal(lastSetRequiresConfirmation([{}, {done:false}]),false);
});

test('workout input accepts bounded reps and quarter-kilogram increments',()=>{
  assert.equal(validSetInput('reps',200),true);
  assert.equal(validSetInput('reps',2.5),false);
  assert.equal(validSetInput('kg',12.25),true);
  assert.equal(validSetInput('kg',12.1),false);
});

test('camera counts fill only the next open squat set and cap reps',()=>{
  const draft={items:[{exercise:'squat',sets:[{done:true,reps:8},{done:false,reps:8}]}]};
  assert.equal(attachSquatCount(draft,240),true);
  assert.deepEqual(draft.items[0].sets,[{done:true,reps:8},{done:true,reps:200}]);
  assert.equal(attachSquatCount(draft,6),false);
  assert.equal(attachSquatCount(draft,0),false);
});

test('restored set values fall back safely without clearing completion state',()=>{
  assert.deepEqual(normalizeSet({reps:0,kg:Infinity,done:true},8),{reps:8,kg:0,done:true});
  assert.deepEqual(normalizeSet({reps:12,kg:20.5,done:'yes'},8),{reps:12,kg:20.5,done:false});
});

test('rest clock clamps expired deadlines and formats minute boundaries',()=>{
  assert.equal(secondsRemaining(900,1000),0);
  assert.equal(secondsRemaining(2999,1000),2);
  assert.equal(formatRestClock(60),'01:00');
  assert.equal(formatRestClock(-1),'00:00');
  assert.equal(formatRestClock(Infinity),'00:00');
  assert.equal(formatRestClock(NaN),'00:00');
});

test('rest duration only persists a supported preset',()=>{
  assert.equal(normalizeRestDuration('90'),90);
  assert.equal(normalizeRestDuration(73),60);
  assert.equal(normalizeRestDuration(NaN),60);
  assert.equal(restDeadline(45,1000),46000);
  assert.equal(restDeadline(73,1000),61000);
});

test('restored timer keeps valid deadlines and resets malformed values',()=>{
  const draft={rest:'45',restUntil:123456};
  assert.equal(restoreRestTimer(draft),draft);
  assert.deepEqual(draft,{rest:45,restUntil:123456});
  assert.deepEqual(restoreRestTimer({rest:17,restUntil:'later'}),{rest:60,restUntil:0});
});
