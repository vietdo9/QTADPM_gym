import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {migrationFiles, migrate} from '../server/db.mjs';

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

test('migration registry skips files already recorded on repeat startup', async () => {
  const applied = new Set(), ddl = [];
  const database = {
    query: async sql => { ddl.push(sql); return [[], []]; },
    execute: async (sql, values = []) => {
      if (sql.startsWith('SELECT name FROM schema_migrations')) return [[applied.has(values[0]) ? {name:values[0]} : undefined].filter(Boolean), []];
      if (sql.startsWith('INSERT INTO schema_migrations')) applied.add(values[0]);
      return [{affectedRows:1}, []];
    }
  };
  const files = await migrate(database);
  const countAfterFirstRun = ddl.length;
  assert.deepEqual(files, await migrationFiles());
  assert.equal(applied.size, files.length);
  await migrate(database);
  assert.equal(ddl.length, countAfterFirstRun + 2);
  assert.equal(applied.size, files.length);
});
