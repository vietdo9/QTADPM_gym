import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {readJson} from '../server/http.mjs';

const request = (body, contentType = 'application/json') => Object.assign(Readable.from([Buffer.isBuffer(body) ? body : Buffer.from(body)]), {
  headers:{'content-type':contentType}
});

test('JSON request parser accepts API object payloads', async () => {
  assert.deepEqual(await readJson(request('{"revision":3}')), {revision:3});
});

test('JSON request parser accepts case-insensitive media types and UTF-8 charset parameters', async () => {
  assert.deepEqual(await readJson(request('{"name":"Minh An"}', 'APPLICATION/JSON; charset="UTF-8"')), {name:'Minh An'});
});

test('JSON request parser rejects unsupported media types and charsets', async () => {
  await assert.rejects(readJson(request('{}', 'text/plain')), error => error.status === 415);
  await assert.rejects(readJson(request('{}', 'application/json; charset=iso-8859-1')), error => error.status === 415);
});

test('JSON request parser rejects primitive and array payloads with a client error', async () => {
  for (const body of ['null', 'false', '3', '"state"', '[]']) {
    await assert.rejects(readJson(request(body)), error => error.status === 400);
  }
});

test('JSON request parser rejects invalid UTF-8 instead of silently replacing bytes', async () => {
  await assert.rejects(readJson(request(Buffer.from([0x7b, 0x22, 0x78, 0x22, 0x3a, 0xff, 0x7d]))), error => error.status === 400);
});

test('JSON request parser enforces the three-megabyte streaming limit', async () => {
  const tooLarge=Buffer.alloc(3_000_001,0x20);
  await assert.rejects(readJson(request(tooLarge)), error => error.status === 413);
});
