import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {migrationFiles} from '../server/db.mjs';

test('migration files run in numeric version order rather than lexical order', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'nhiptap-migrations-'));
  try {
    for (const name of ['10_later.sql', '2_next.sql', '001_first.sql', 'README.sqlx', 'notes.sql']) {
      await writeFile(join(directory, name), 'SELECT 1;');
    }
    assert.deepEqual(await migrationFiles(directory), ['001_first.sql', '2_next.sql', '10_later.sql']);
  } finally {
    await rm(directory, {recursive:true, force:true});
  }
});
