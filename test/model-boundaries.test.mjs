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
