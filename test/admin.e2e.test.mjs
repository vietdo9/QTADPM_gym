import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {assertLocalE2EURL, e2eBaseURL} from '../test-support/e2e-config.mjs';

test('administrator can create, audit, and remove a synthetic account', {
  skip: !e2eBaseURL && 'Set NHIPTAP_E2E_URL to run against a local Nhịp Tập server.'
}, async () => {
  const baseURL = assertLocalE2EURL();
  const credentialsFile = process.env.NHIPTAP_E2E_ADMIN_CREDENTIALS_FILE ||
    fileURLToPath(new URL('../data/admin-login.txt', import.meta.url));
  const credentials = await readFile(credentialsFile, 'utf8');
  const username = /^Tên đăng nhập: (\S+)$/m.exec(credentials)?.[1];
  const password = /^Mật khẩu: (\S+)$/m.exec(credentials)?.[1];
  assert.ok(username && password, 'local bootstrap administrator credentials are unavailable');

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

  const signedIn = await request('login', {body: {username, password}});
  assert.equal(signedIn.status, 200, 'bootstrap administrator login should succeed');
  assert.equal(signedIn.data.account.role, 'admin');
  const adminToken = signedIn.data.token;
  assert.match(adminToken, /^[A-Za-z0-9_-]{43}$/);

  const selfDemotion = await request('admin/edit', {
    token: adminToken,
    body: {id:signedIn.data.account.id,username,name: signedIn.data.account.name,password:'',role:'member'}
  });
  assert.equal(selfDemotion.status, 409, 'an administrator cannot remove their own administrator role');
  const selfRemoval = await request('admin/remove', {
    token: adminToken,
    body: {id:signedIn.data.account.id,confirmation:username}
  });
  assert.equal(selfRemoval.status, 409, 'an administrator cannot remove the active account');

  const suffix = `${Date.now().toString(36)}${randomBytes(5).toString('hex')}`;
  const member = {
    username: `test_${suffix}`,
    name: `Synthetic Admin Test ${suffix}`,
    password: randomBytes(24).toString('base64url'),
    role: 'member'
  };
  let created;
  let removed = false;

  try {
    const added = await request('admin/add', {token: adminToken, body: member});
    assert.equal(added.status, 201, 'administrator can create a synthetic member');
    created = added.data;
    assert.equal(created.username, member.username);
    assert.equal(created.role, 'member');

    const memberLogin = await request('login', {body:{username:member.username,password:member.password}});
    assert.equal(memberLogin.status, 200);
    const edited = await request('admin/edit', {
      token:adminToken,
      body:{id:created.id,username:member.username,name:member.name+' Edited',role:'member',password:''}
    });
    assert.equal(edited.status, 200, 'an omitted optional password leaves the account password unchanged');
    const survivingSession = await request('session', {token:memberLogin.data.token});
    assert.equal(survivingSession.status, 200, 'profile-only edits preserve member sessions');
    await request('logout', {token:memberLogin.data.token});

    const duplicateEdit = await request('admin/edit', {
      token:adminToken,
      body:{id:created.id,username,name:member.name,role:'member',password:''}
    });
    assert.equal(duplicateEdit.status, 409, 'account edits cannot claim an existing administrator username');

    const roleSession = await request('login', {body:{username:member.username,password:member.password}});
    assert.equal(roleSession.status, 200);
    const promoted = await request('admin/edit', {
      token:adminToken,
      body:{id:created.id,username:member.username,name:member.name,role:'admin',password:''}
    });
    assert.equal(promoted.status, 200);
    const revokedOnPromotion = await request('session', {token:roleSession.data.token});
    assert.equal(revokedOnPromotion.status, 401, 'changing a member into an administrator revokes old sessions');
    const demoted = await request('admin/edit', {
      token:adminToken,
      body:{id:created.id,username:member.username,name:member.name,role:'member',password:''}
    });
    assert.equal(demoted.status, 200);

    const listed = await request('admin/accounts', {token: adminToken});
    assert.equal(listed.status, 200);
    assert.ok(listed.data.accounts.some(account => account.id === created.id && account.username === member.username));

    const validHistory = await request('admin/history', {
      token: adminToken,
      body: {id: created.id, from: '2000-01-01', to: '2999-12-31'}
    });
    assert.equal(validHistory.status, 200, 'a valid date range is accepted');
    assert.equal(validHistory.data.account.id, created.id);
    assert.deepEqual(validHistory.data.sessions, []);

    const fromOnlyHistory = await request('admin/history', {
      token:adminToken, body:{id:created.id,from:'2999-01-01'}
    });
    assert.equal(fromOnlyHistory.status, 200, 'a lower date bound may be supplied on its own');
    assert.deepEqual(fromOnlyHistory.data.sessions, []);
    const toOnlyHistory = await request('admin/history', {
      token:adminToken, body:{id:created.id,to:'2000-01-01'}
    });
    assert.equal(toOnlyHistory.status, 200, 'an upper date bound may be supplied on its own');
    assert.deepEqual(toOnlyHistory.data.sessions, []);

    const wrongConfirmation = await request('admin/remove', {
      token: adminToken,
      body: {id: created.id, confirmation: member.username.toUpperCase()}
    });
    assert.equal(wrongConfirmation.status, 400, 'deletion requires the exact account username');
    const afterRejectedRemoval = await request('admin/accounts', {token: adminToken});
    assert.ok(afterRejectedRemoval.data.accounts.some(account => account.id === created.id),
      'a rejected confirmation leaves the account intact');

    const impossibleHistory = await request('admin/history', {
      token: adminToken,
      body: {id: created.id, from: '2026-02-30', to: '2026-03-01'}
    });
    assert.equal(impossibleHistory.status, 400, 'an impossible calendar date is rejected');

    const removalSession = await request('login', {body:{username:member.username,password:member.password}});
    assert.equal(removalSession.status, 200);

    const deleted = await request('admin/remove', {
      token: adminToken,
      body: {id: created.id, confirmation: member.username}
    });
    assert.equal(deleted.status, 200, 'administrator can remove the synthetic member');
    removed = true;
    const revokedByRemoval = await request('session', {token:removalSession.data.token});
    assert.equal(revokedByRemoval.status, 401, 'removing an account makes its existing sessions unusable');

    const afterRemoval = await request('admin/accounts', {token: adminToken});
    assert.equal(afterRemoval.status, 200);
    assert.equal(afterRemoval.data.accounts.some(account => account.id === created.id), false);
  } finally {
    if (created && !removed) {
      await request('admin/remove', {
        token: adminToken,
        body: {id: created.id, confirmation: member.username}
      });
    }
    await request('logout', {token: adminToken});
  }
});
