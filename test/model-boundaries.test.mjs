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
