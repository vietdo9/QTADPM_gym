import mysql from 'mysql2/promise';
import {readdir, readFile} from 'node:fs/promises';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
let pool;

export function createPool(env = process.env) {
  const database = env.DB_NAME || 'nhiptap_v2';
  if (database !== 'nhiptap_v2') {
    throw new Error('Development database must be nhiptap_v2.');
  }
  return mysql.createPool({
    host: env.DB_HOST || '127.0.0.1',
    port: Number(env.DB_PORT || 3306),
    user: env.DB_USER || 'root',
    password: env.DB_PASSWORD || '',
    database,
    charset: 'utf8mb4',
    connectionLimit: 6,
    queueLimit: 40,
    connectTimeout: 3500,
    jsonStrings: true,
    supportBigNumbers: true,
    bigNumberStrings: true
  });
}

export function getPool() {
  if (!pool) pool = createPool();
  return pool;
}

export async function query(sql, params = []) {
  return getPool().execute(sql, params);
}

export async function withTransaction(callback) {
  return transaction(getPool(), callback);
}

export async function migrationFiles(directory = join(projectRoot, 'db', 'migrations')) {
  return (await readdir(directory)).filter(name => /^\d+[^/]*\.sql$/.test(name))
    .sort((left, right) => Number(/^\d+/.exec(left)[0]) - Number(/^\d+/.exec(right)[0]) || left.localeCompare(right));
}

export async function transaction(databasePool, run) {
  const connection = await databasePool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await run(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}

export async function migrate(databasePool = getPool()) {
  const directory = join(projectRoot, 'db', 'migrations');
  const files = await migrationFiles(directory);
  await databasePool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name VARCHAR(190) CHARACTER SET ascii PRIMARY KEY,
    applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB`);
  for (const name of files) {
    const [[found]] = await databasePool.execute('SELECT name FROM schema_migrations WHERE name=?', [name]);
    if (found) continue;
    const contents = await readFile(join(directory, name), 'utf8');
    const statements = contents.split(';').map(statement => statement.trim()).filter(Boolean);
    for (const statement of statements) await databasePool.query(statement);
    await databasePool.execute('INSERT INTO schema_migrations(name) VALUES (?)', [name]);
  }
  // Keep the process-wide write mutex for safe, serialized bootstrap and demo seeding.
  await databasePool.query('INSERT IGNORE INTO rb_mutex (id) VALUES (1)');
  return files;
}

export async function openDatabase(env = process.env) {
  const databasePool = createPool(env);
  try {
    await migrate(databasePool);
    return databasePool;
  } catch (error) {
    await databasePool.end();
    throw error;
  }
}

export async function closePool() {
  if (pool) {
    const active = pool;
    pool = undefined;
    await active.end();
  }
}
