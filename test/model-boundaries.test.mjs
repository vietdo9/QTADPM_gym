import test from 'node:test';
import assert from 'node:assert/strict';
import {validDay} from '../web/model.mjs';

test('validDay accepts real leap days and rejects impossible calendar dates', () => {
  assert.equal(validDay('2024-02-29'), true);
  assert.equal(validDay('2000-02-29'), true);
  assert.equal(validDay('1900-02-29'), false);
  assert.equal(validDay('2023-02-29'), false);
  assert.equal(validDay('2026-04-31'), false);
  assert.equal(validDay('2026-13-01'), false);
  assert.equal(validDay('2026-1-01'), false);
});

test('weekDays starts Monday and crosses month and year boundaries in order', async () => {
  const {weekDays} = await import('../web/model.mjs');
  const days = weekDays(new Date(2021, 0, 1, 12));
  assert.deepEqual(days.map(day => day.key), [
    '2020-12-28', '2020-12-29', '2020-12-30', '2020-12-31',
    '2021-01-01', '2021-01-02', '2021-01-03'
  ]);
  assert.deepEqual(days.map(day => day.number), [28, 29, 30, 31, 1, 2, 3]);
});

test('defaultPlan keeps scheduled days unique and substitutes only bodyweight gear', async () => {
  const {defaultPlan, defaults, catalog} = await import('../web/model.mjs');
  for (let days = 1; days <= 5; days++) {
    const plan = defaultPlan({...defaults, days, gear:'body'});
    assert.equal(plan.length, days);
    assert.equal(new Set(plan.map(day => day.day)).size, days);
    for (const day of plan) {
      assert.equal(new Set(day.exercises.map(item => item.exercise)).size, day.exercises.length);
      for (const item of day.exercises) assert.equal(catalog[item.exercise][2], 'body');
    }
  }
  const dumbbellPlan = defaultPlan({...defaults, days:5, gear:'dumbbell'});
  assert.ok(dumbbellPlan.flatMap(day => day.exercises).some(item => catalog[item.exercise][2] === 'dumbbell'));
});

test('mergeState keeps the higher revision and deduplicates combined offline history', async () => {
  const {mergeState} = await import('../web/model.mjs');
  const session = (id, at) => ({id, at});
  const local = {revision:8, profile:{source:'local'}, history:[session('shared','2026-12-01T10:00:00Z'), session('local','2026-12-03T10:00:00Z')]};
  const remote = {revision:7, profile:{source:'remote'}, history:[session('shared','2026-12-01T10:00:00Z'), session('remote','2026-12-02T10:00:00Z')]};
  const merged = mergeState(local, remote);
  assert.equal(merged.revision, 8);
  assert.equal(merged.profile.source, 'local');
  assert.deepEqual(merged.history.map(entry => entry.id), ['local', 'remote', 'shared']);
  assert.equal(new Set(merged.history.map(entry => entry.id)).size, 3);
});

test('initialState creates independent nested profiles, plans, and histories', async () => {
  const {initialState, defaults} = await import('../web/model.mjs');
  const first = initialState();
  const second = initialState();
  first.profile.goal = 'Tăng cơ';
  first.plan[0].exercises[0].sets = 6;
  first.history.push({id:'only-first'});
  assert.equal(second.profile.goal, defaults.goal);
  assert.notEqual(second.plan[0].exercises[0].sets, 6);
  assert.deepEqual(second.history, []);
  assert.equal(defaults.goal, 'Duy trì thói quen');
});

test('validPlan accepts inclusive day and exercise bounds but rejects duplicates', async () => {
  const {validPlan} = await import('../web/model.mjs');
  const plan = [
    {day:0,title:'Start',exercises:[{exercise:'squat',sets:1,reps:1}]},
    {day:6,title:'End',exercises:[
      {exercise:'squat',sets:6,reps:50},{exercise:'pushup',sets:1,reps:1},
      {exercise:'bridge',sets:1,reps:1},{exercise:'lunge',sets:1,reps:1},
      {exercise:'deadbug',sets:1,reps:1},{exercise:'row',sets:1,reps:1},
      {exercise:'press',sets:1,reps:1},{exercise:'rdl',sets:1,reps:1}
    ]}
  ];
  assert.equal(validPlan(plan), true);
  assert.equal(validPlan([{...plan[0]}, {...plan[1], day:0}]), false);
  assert.equal(validPlan([{day:1,title:'Dup',exercises:[{exercise:'squat',sets:1,reps:1},{exercise:'squat',sets:1,reps:1}]}]), false);
  assert.equal(validPlan([{day:1,title:'Bad bounds',exercises:[{exercise:'squat',sets:7,reps:1}]}]), false);
  assert.equal(validPlan([{day:1,title:'Bad reps',exercises:[{exercise:'squat',sets:1,reps:51}]}]), false);
});

test('validWorkout enforces unique exercises and inclusive set value bounds', async () => {
  const {validWorkout} = await import('../web/model.mjs');
  const workout = {
    id:'workout_1', date:'2024-02-29', at:'2024-02-29T12:00:00.000Z',
    title:'Leap day', difficulty:'Vừa', items:[
      {exercise:'squat',sets:[{reps:1,kg:0},{reps:200,kg:500}]},
      {exercise:'row',sets:[{reps:10,kg:12.5}]}
    ]
  };
  assert.equal(validWorkout(workout), true);
  assert.equal(validWorkout({...workout, items:[...workout.items, workout.items[0]]}), false);
  assert.equal(validWorkout({...workout, items:[{...workout.items[0], sets:[{reps:0,kg:0}]}]}), false);
  assert.equal(validWorkout({...workout, items:[{...workout.items[0], sets:[{reps:201,kg:0}]}]}), false);
  assert.equal(validWorkout({...workout, items:[{...workout.items[0], sets:[{reps:1,kg:500.01}]}]}), false);
  assert.equal(validWorkout({...workout, id:'bad id'}), false);
});
