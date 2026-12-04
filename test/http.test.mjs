import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {readJson} from '../server/http.mjs';

const request = (body, contentType = 'application/json') => Object.assign(Readable.from([Buffer.from(body)]), {
  headers:{'content-type':contentType}
});

test('JSON request parser accepts API object payloads', async () => {
  assert.deepEqual(await readJson(request('{"revision":3}')), {revision:3});
});

test('JSON request parser rejects primitive and array payloads with a client error', async () => {
  for (const body of ['null', 'false', '3', '"state"', '[]']) {
    await assert.rejects(readJson(request(body)), error => error.status === 400);
  }
});
