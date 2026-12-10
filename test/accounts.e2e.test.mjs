import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {assertLocalE2EURL, e2eBaseURL} from '../test-support/e2e-config.mjs';

test('account authorization, password rotation, and logout work through the HTTP API', {
  skip: !e2eBaseURL && 'Set NHIPTAP_E2E_URL to run against a local Nhịp Tập server.'
}, async () => {
  const baseURL = assertLocalE2EURL();
  const username = `nt${Date.now().toString(36)}${randomBytes(5).toString('hex')}`;
  const initialPassword = randomBytes(24).toString('base64url');
  const nextPassword = randomBytes(24).toString('base64url');

  async function request(route, {token, body = {}} = {}) {
    const response = await fetch(`${baseURL}/api/${route}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? {Authorization: `Bearer ${token}`} : {})
      },
      body: JSON.stringify(body)
    });
    return {status: response.status, data: await response.json()};
  }

  const created = await request('register', {
    body: {username, name: 'E2E Test Member', password: initialPassword, confirm: initialPassword}
  });
  assert.equal(created.status, 200, JSON.stringify(created.data));
  assert.equal(created.data.account.role, 'member');
  const firstToken = created.data.token;
  assert.match(firstToken, /^[A-Za-z0-9_-]{43}$/);

  const duplicate = await request('register', {
    body: {username:` ${username.toUpperCase()} `, name:'Duplicate Account',
      password:initialPassword, confirm:initialPassword}
  });
  assert.equal(duplicate.status, 409, 'normalized usernames remain unique through the HTTP API');

  const wrongPassword = await request('login', {body:{username,password:'incorrect-password'}});
  assert.equal(wrongPassword.status, 401, 'incorrect credentials do not establish a session');
  const malformedToken = await request('session', {token:'not-a-session-token'});
  assert.equal(malformedToken.status, 401, 'malformed bearer tokens are rejected by protected routes');

  const activeSession = await request('session', {token: firstToken});
  assert.equal(activeSession.status, 200);
  assert.equal(activeSession.data.account.id, created.data.account.id);

  const adminGate = await request('admin/accounts', {token: firstToken});
  assert.equal(adminGate.status, 403, 'member tokens must not access administrator APIs');

  const wrongCurrent = await request('password', {
    token:firstToken,
    body:{current:'wrong-current-password',password:nextPassword,confirm:nextPassword}
  });
  assert.equal(wrongCurrent.status, 400, 'password rotation checks the existing credential');
  const mismatchedConfirmation = await request('password', {
    token:firstToken,
    body:{current:initialPassword,password:nextPassword,confirm:'different-new-password'}
  });
  assert.equal(mismatchedConfirmation.status, 400, 'password rotation requires a matching confirmation');
  const retainedSession = await request('session', {token:firstToken});
  assert.equal(retainedSession.status, 200, 'rejected password changes preserve the current session');

  const changed = await request('password', {
    token: firstToken,
    body: {current: initialPassword, password: nextPassword, confirm: nextPassword}
  });
  assert.equal(changed.status, 200, JSON.stringify(changed.data));

  const revokedSession = await request('session', {token: firstToken});
  assert.equal(revokedSession.status, 401, 'password changes revoke all existing sessions');

  const signedIn = await request('login', {body: {username, password: nextPassword}});
  assert.equal(signedIn.status, 200, JSON.stringify(signedIn.data));
  const secondToken = signedIn.data.token;
  assert.match(secondToken, /^[A-Za-z0-9_-]{43}$/);

  const secondAdminGate = await request('admin/accounts', {token: secondToken});
  assert.equal(secondAdminGate.status, 403, 'a new member session retains its member role');

  const loggedOut = await request('logout', {token: secondToken});
  assert.equal(loggedOut.status, 200, JSON.stringify(loggedOut.data));
  const loggedOutSession = await request('session', {token: secondToken});
  assert.equal(loggedOutSession.status, 401, 'logout revokes the bearer token');

  const missingAuthorization = await request('session');
  assert.equal(missingAuthorization.status, 401, 'protected routes require a valid bearer token');
});
