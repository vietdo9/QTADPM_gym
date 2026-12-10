import test from 'node:test';
import assert from 'node:assert/strict';
import {scryptSync, timingSafeEqual} from 'node:crypto';
import {accountFields, identity, login, logout, passwordHash, register, safeAccount, validPassword} from '../server/accounts.mjs';
import {HttpError} from '../server/http.mjs';

test('account fields normalize usernames and retain a trimmed display name', () => {
  assert.deepEqual(accountFields({username: '  Mai_01 ', name: '  Mai Anh  ', password: 'password123'}, true), {
    username: 'mai_01', name: 'Mai Anh', password: 'password123'
  });
});

test('account fields accept exact username and display-name length boundaries', () => {
  assert.equal(accountFields({username: 'a'.repeat(30), name: 'n'.repeat(60), password: 'password123'}, true).username.length, 30);
  assert.equal(accountFields({username: 'abc', name: ' n ', password: 'password123'}, true).name, 'n');
});

test('account fields reject invalid usernames, blank names, and weak required passwords', () => {
  for (const fields of [
    {username: 'ab', name: 'Mai', password: 'password123'},
    {username: 'a'.repeat(31), name: 'Mai', password: 'password123'},
    {username: 'valid_user', name: 'n'.repeat(61), password: 'password123'},
    {username: 'a user', name: 'Mai', password: 'password123'},
    {username: 'valid_user', name: '  ', password: 'password123'},
    {username: 'valid_user', name: 'Mai', password: 'short'}
  ]) {
    assert.throws(() => accountFields(fields, true), error => error instanceof HttpError && error.status === 400);
  }
});

test('password validation enforces the documented length bounds', () => {
  assert.equal(validPassword('1234567'), false);
  assert.equal(validPassword('12345678'), true);
  assert.equal(validPassword('x'.repeat(128)), true);
  assert.equal(validPassword('x'.repeat(129)), false);
  assert.equal(validPassword(null), false);
  assert.equal(validPassword('💪'.repeat(8)), true);
  assert.equal(validPassword('💪'.repeat(7)), false);
  assert.equal(validPassword('💪'.repeat(129)), false);
});

test('password hashes use a fresh salt and verify without storing the password', async () => {
  const first = await passwordHash('sample-pass-2026');
  const second = await passwordHash('sample-pass-2026');
  assert.notEqual(first, second);
  const [salt, encoded] = first.split(':');
  const actual = scryptSync('sample-pass-2026', salt, 32);
  assert.equal(timingSafeEqual(actual, Buffer.from(encoded, 'hex')), true);
  assert.equal(first.includes('sample-pass-2026'), false);
});

test('safe account projection omits password and internal fields', () => {
  assert.deepEqual(safeAccount({id: 'id-1', username: 'mai', name: 'Mai', role: 'member', hash: 'secret'}), {
    id: 'id-1', username: 'mai', name: 'Mai', role: 'member'
  });
});

test('registration, login, session identity, and logout form one token lifecycle', async () => {
  const pool = new AccountPool();
  const created = await register(pool, {
    username: 'Mai_01', name: 'Mai Anh', password: 'sample-pass-2026', confirm: 'sample-pass-2026'
  });
  assert.equal(created.account.username, 'mai_01');
  assert.equal(created.account.role, 'member');
  assert.match(created.token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(created.state.revision, 0);
  assert.equal(Array.isArray(created.state.plan), true);
  assert.equal(Array.isArray(created.state.history), true);
  assert.equal(created.state.history.length, 0);
  assert.equal(pool.accounts[0].hash.includes('sample-pass-2026'), false);

  const signedIn = await login(pool, {username: 'MAI_01', password: 'sample-pass-2026'});
  assert.equal((await identity(pool, signedIn.token)).id, created.account.id);
  await logout(pool, signedIn.token);
  await assert.rejects(identity(pool, signedIn.token), error => error instanceof HttpError && error.status === 401);
  await assert.rejects(login(pool, {username: 'mai_01', password: 'wrong-password'}), error => error.status === 401);
});

test('registration rejects mismatched confirmation and duplicate normalized usernames', async () => {
  const pool = new AccountPool();
  const details = {username: 'New_Member', name: 'New Member', password: 'sample-pass-2026'};
  await assert.rejects(register(pool, {...details, confirm: 'different-password'}),
    error => error instanceof HttpError && error.status === 400);
  assert.equal(pool.accounts.length, 0);
  await register(pool, {...details, confirm: details.password});
  await assert.rejects(register(pool, {...details, username: ' new_member ', confirm: details.password}),
    error => error instanceof HttpError && error.status === 409);
  assert.equal(pool.accounts.length, 1);
});

test('login treats a malformed stored password hash as an authentication failure', async () => {
  const pool = new AccountPool();
  pool.accounts.push({id: 'damaged', username: 'mai_01', name: 'Mai', role: 'member', hash: 'broken:hash'});
  await assert.rejects(login(pool, {username: 'mai_01', password: 'sample-pass-2026'}),
    error => error instanceof HttpError && error.status === 401);
});

test('login rejects malformed credentials before querying account records', async () => {
  const pool = new AccountPool();
  await assert.rejects(login(pool, {username: 'x'.repeat(5000), password: 'short'}),
    error => error instanceof HttpError && error.status === 401);
  assert.deepEqual(pool.queries, []);
});

test('session identity rejects malformed bearer tokens without a database lookup', async () => {
  const pool = new AccountPool();
  for (const token of [null, '', 'short', 'x'.repeat(42)+'!', 'x'.repeat(44)]) {
    await assert.rejects(identity(pool, token), error => error instanceof HttpError && error.status === 401);
  }
  assert.deepEqual(pool.queries, []);
});

test('session identity rejects a correctly shaped token after its expiry', async () => {
  const pool = new AccountPool();
  const created = await register(pool, {
    username: 'expire_me', name: 'Expiry Case', password: 'sample-pass-2026', confirm: 'sample-pass-2026'
  });
  pool.tokens[0].expiry = Date.now() - 1;
  await assert.rejects(identity(pool, created.token), error => error instanceof HttpError && error.status === 401);
});

test('logout is safe to retry after a token has already been revoked', async () => {
  const pool = new AccountPool();
  const created = await register(pool, {
    username: 'retry_logout', name: 'Retry Logout', password: 'sample-pass-2026', confirm: 'sample-pass-2026'
  });
  await logout(pool, created.token);
  await logout(pool, created.token);
  assert.equal(pool.tokens.length, 0);
  await assert.rejects(identity(pool, created.token), error => error instanceof HttpError && error.status === 401);
});

class AccountPool {
  accounts = [];
  tokens = [];
  preferences = new Map();
  queries = [];

  async getConnection() {
    const snapshot = structuredClone({accounts: this.accounts, tokens: this.tokens, preferences: [...this.preferences]});
    return {
      beginTransaction: async () => {},
      commit: async () => {},
      rollback: async () => {
        this.accounts = snapshot.accounts;
        this.tokens = snapshot.tokens;
        this.preferences = new Map(snapshot.preferences);
      },
      release: () => {},
      execute: (sql, params) => this.execute(sql, params)
    };
  }

  async execute(sql, params = []) {
    this.queries.push(sql);
    if (sql.startsWith('INSERT INTO rb_accounts')) {
      const [id, username, name, hash, role] = params;
      if (this.accounts.some(account => account.username === username)) throw Object.assign(new Error(), {code: 'ER_DUP_ENTRY'});
      this.accounts.push({id, username, name, hash, role});
      return [{affectedRows: 1}];
    }
    if (sql.startsWith('INSERT IGNORE INTO rb_preferences')) {
      this.preferences.set(params[0], {profile: params[1], plan: params[2], revision: 0});
      return [{affectedRows: 1}];
    }
    if (sql.startsWith('DELETE FROM rb_tokens WHERE account_id=? AND expiry<=?')) {
      this.tokens = this.tokens.filter(token => token.accountId !== params[0] || token.expiry > params[1]);
      return [{affectedRows: 0}];
    }
    if (sql.startsWith('INSERT INTO rb_tokens')) {
      this.tokens.push({digest: params[0].toString('hex'), accountId: params[1], expiry: params[2]});
      return [{affectedRows: 1}];
    }
    if (sql.startsWith('SELECT id,password_hash AS hash FROM rb_accounts')) {
      const found = this.accounts.find(account => account.username === params[0]);
      return [[found ? {id: found.id, hash: found.hash} : undefined].filter(Boolean)];
    }
    if (sql.includes('FROM rb_accounts WHERE id=? FOR UPDATE')) {
      const found = this.accounts.find(account => account.id === params[0]);
      return [[found ? {...found, display_name: found.name, password_hash: found.hash} : undefined].filter(Boolean)];
    }
    if (sql.startsWith('DELETE FROM rb_tokens WHERE digest=?')) {
      this.tokens = this.tokens.filter(token => token.digest !== params[0].toString('hex'));
      return [{affectedRows: 1}];
    }
    if (sql.startsWith('SELECT profile,plan,revision FROM rb_preferences')) {
      const found = this.preferences.get(params[0]);
      return [[found ? {...found, revision: String(found.revision)} : undefined].filter(Boolean)];
    }
    if (sql.startsWith('SELECT workout_id AS id')) return [[]];
    if (sql.includes('JOIN rb_tokens')) {
      const token = this.tokens.find(item => item.digest === params[0].toString('hex') && item.expiry > params[1]);
      const account = this.accounts.find(item => item.id === token?.accountId);
      return [[account ? {id: account.id, username: account.username, name: account.name, role: account.role} : undefined].filter(Boolean)];
    }
    throw new Error(`Unexpected test query: ${sql}`);
  }
}
