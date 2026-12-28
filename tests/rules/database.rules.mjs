/**
 * QA-04: Firebase Realtime Database Emulator Rules Integration Test Suite.
 *
 * Run via:
 *   npx -y firebase-tools@latest emulators:exec --only database --project dadbucks-app "npm run test:rules"
 *
 * Uses unsigned emulator JWT tokens against the local RTDB Emulator REST API
 * (no extra npm dependencies required; runs on Node 22+ in CI and local dev).
 */
import assert from 'node:assert/strict';

const HOST = process.env.FIREBASE_DATABASE_EMULATOR_HOST || '127.0.0.1:9000';
const NS = process.env.FIREBASE_EMULATOR_NAMESPACE || 'dadbucks-app-default-rtdb';
const BASE = `http://${HOST}`;

function makeEmulatorJwt(uid, provider = 'google.com') {
  const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      sub: uid,
      user_id: uid,
      aud: 'dadbucks-app',
      iss: 'https://securetoken.google.com/dadbucks-app',
      iat: Math.floor(Date.now() / 1000) - 60,
      exp: Math.floor(Date.now() / 1000) + 3600,
      firebase: { sign_in_provider: provider }
    })
  ).toString('base64url');
  return `${header}.${payload}.`;
}

async function rtdbReq(method, path, body, authToken) {
  const sep = path.includes('?') ? '&' : '?';
  const authQuery = authToken ? `&auth=${encodeURIComponent(authToken)}` : '';
  const url = `${BASE}${path}.json${sep}ns=${NS}${authQuery}`;
  const res = await fetch(url, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  return { status: res.status, text: await res.text() };
}

async function run() {
  const ownerJwt = makeEmulatorJwt('parent_owner', 'google.com');
  const coParentJwt = makeEmulatorJwt('parent_co', 'password');
  const kidMayaJwt = makeEmulatorJwt('kid_maya_dev', 'anonymous');
  const strangerJwt = makeEmulatorJwt('stranger_uid', 'google.com');

  const roomPath = '/rooms/TESTROOM';

  // 1. Unauthenticated read/write must fail (401)
  const unauthRead = await rtdbReq('GET', roomPath, undefined, null);
  assert.equal(unauthRead.status, 401, 'Unauthenticated read should be denied');

  // 2. Owner can create a room with ownerUid + parentUids[owner] = true
  const createRes = await rtdbReq(
    'PUT',
    roomPath,
    {
      updatedAt: Date.now(),
      ownerUid: 'parent_owner',
      parentUids: { parent_owner: true },
      kidUids: { kid_maya_dev: { kidId: 'maya', label: 'Maya iPad', approvedAt: Date.now() } },
      data: {
        settings: { familyName: 'Test Family' },
        kidOrder: ['maya'],
        kids: {
          maya: { id: 'maya', name: 'Maya', avatar: '🦊', color: '#10b981', streakCurrent: 1, streakBest: 1, badges: {} }
        },
        chores: {
          c_1: { id: 'c_1', title: 'Make Bed', valueDb: 2, autoApprove: false }
        }
      }
    },
    ownerJwt
  );
  assert.equal(createRes.status, 200, `Owner room create failed: ${createRes.text}`);

  // 3. Stranger cannot read room
  const strangerRead = await rtdbReq('GET', roomPath, undefined, strangerJwt);
  assert.equal(strangerRead.status, 401, 'Stranger read should be denied');

  // 4. Owner approves co-parent
  const approveCo = await rtdbReq('PUT', `${roomPath}/parentUids/parent_co`, true, ownerJwt);
  assert.equal(approveCo.status, 200, `Owner approve co-parent failed: ${approveCo.text}`);

  // 5. Co-parent can update room updatedAt, but CANNOT revoke owner
  const coUpdatedAt = await rtdbReq('PUT', `${roomPath}/updatedAt`, Date.now(), coParentJwt);
  assert.equal(coUpdatedAt.status, 200, `Co-parent updatedAt failed: ${coUpdatedAt.text}`);

  const coRevokeOwner = await rtdbReq('DELETE', `${roomPath}/parentUids/parent_owner`, undefined, coParentJwt);
  assert.equal(coRevokeOwner.status, 401, 'Co-parent must not be allowed to revoke owner');

  // 6. Paired kid can read room and set their own Named Big Goal (without parentApproved / parentMatchPct)
  const kidRead = await rtdbReq('GET', roomPath, undefined, kidMayaJwt);
  assert.equal(kidRead.status, 200, `Paired kid read failed: ${kidRead.text}`);

  const kidGoalOk = await rtdbReq(
    'PUT',
    `${roomPath}/data/kids/maya/customGoal`,
    { title: 'LEGO Set', icon: '🧱', targetDb: 300, retailPriceUsd: 25, rateDbPerUsd: 12 },
    kidMayaJwt
  );
  assert.equal(kidGoalOk.status, 200, `Kid customGoal write failed: ${kidGoalOk.text}`);

  // 7. Paired kid MUST NOT forge parentApproved or parentMatchPct
  const kidForgeApprove = await rtdbReq(
    'PUT',
    `${roomPath}/data/kids/maya/customGoal`,
    { title: 'LEGO Set', icon: '🧱', targetDb: 300, parentApproved: true, parentMatchPct: 50 },
    kidMayaJwt
  );
  assert.equal(kidForgeApprove.status, 401, 'Kid must not forge parentApproved / parentMatchPct');

  // 8. Paired kid MUST NOT write root updatedAt or arbitrary ledger bonus
  const kidUpdatedAt = await rtdbReq('PUT', `${roomPath}/updatedAt`, Date.now(), kidMayaJwt);
  assert.equal(kidUpdatedAt.status, 401, 'Kid must not write updatedAt');

  const kidForgeBonus = await rtdbReq(
    'PUT',
    `${roomPath}/data/ledger/tx_hack`,
    { id: 'tx_hack', kidId: 'maya', type: 'bonus', amountDb: 999, note: 'hack', createdAt: Date.now(), createdBy: 'parent' },
    kidMayaJwt
  );
  assert.equal(kidForgeBonus.status, 401, 'Kid must not mint ledger bonuses');

  // 9. Paired kid can register their own FCM token under fcmTokens/$uid
  const kidFcmOk = await rtdbReq(
    'PUT',
    `${roomPath}/fcmTokens/kid_maya_dev`,
    { token: 'fcm_test_token_1234567890', role: 'kid', kidId: 'maya', updatedAt: Date.now() },
    kidMayaJwt
  );
  assert.equal(kidFcmOk.status, 200, `Kid FCM token write failed: ${kidFcmOk.text}`);

  console.log('QA-04 Firebase RTDB Emulator rules suite passed (9/9 security assertions)!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
