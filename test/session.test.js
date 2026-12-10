// Run with:  node --test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Session } = require('../src/core/session.js');

const password = 'correct horse battery';

// A fake clock lets the tests move time forward without waiting.
function makeSession(options = {}) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sewaguide-session-'));
  const vaultPath = path.join(folder, 'vault.json');
  const clock = { time: 1000000 };
  const session = new Session({ vaultPath, now: () => clock.time, ...options });
  return { session, clock, vaultPath, folder };
}

function cleanup(folder) {
  fs.rmSync(folder, { recursive: true, force: true });
}

test('a new device has no account; creating one unlocks the session', () => {
  const { session, folder } = makeSession();
  assert.strictEqual(session.hasAccount(), false);
  session.createAccount(password);
  assert.strictEqual(session.hasAccount(), true);
  assert.strictEqual(session.isUnlocked(), true);
  cleanup(folder);
});

test('a second account cannot be created over the first', () => {
  const { session, folder } = makeSession();
  session.createAccount(password);
  assert.throws(() => session.createAccount(password), /already exists/);
  cleanup(folder);
});

test('data cannot be read while locked', () => {
  const { session, folder } = makeSession();
  session.createAccount(password);
  session.lock();
  assert.throws(() => session.getData(), /Locked/);
  cleanup(folder);
});

test('saved data is still there after locking and unlocking', () => {
  const { session, folder } = makeSession();
  session.createAccount(password);
  const data = session.getData();
  data.profile = { fullName: 'Test Person' };
  session.saveData(data);
  session.lock();
  session.unlock(password);
  assert.strictEqual(session.getData().profile.fullName, 'Test Person');
  cleanup(folder);
});

test('saved data survives a restart (new Session on the same file)', () => {
  const { session, vaultPath, folder } = makeSession();
  session.createAccount(password);
  const data = session.getData();
  data.profile = { fullName: 'Test Person' };
  session.saveData(data);

  const restarted = new Session({ vaultPath });
  assert.strictEqual(restarted.isUnlocked(), false);
  restarted.unlock(password);
  assert.strictEqual(restarted.getData().profile.fullName, 'Test Person');
  cleanup(folder);
});

test('a wrong password is rejected and the session stays locked', () => {
  const { session, folder } = makeSession();
  session.createAccount(password);
  session.lock();
  assert.throws(() => session.unlock('wrong password'), /Wrong password/);
  assert.strictEqual(session.isUnlocked(), false);
  cleanup(folder);
});

test('three wrong attempts cause a wait, and the wait ends with time', () => {
  const { session, clock, folder } = makeSession();
  session.createAccount(password);
  session.lock();

  assert.throws(() => session.unlock('wrong 1 password'), /Wrong password/);
  assert.throws(() => session.unlock('wrong 2 password'), /Wrong password/);
  assert.throws(() => session.unlock('wrong 3 password'), /Wrong password/);

  // Even the right password is refused during the wait.
  assert.throws(() => session.unlock(password), /Too many wrong attempts/);

  clock.time += 10 * 1000; // ten seconds later
  session.unlock(password);
  assert.strictEqual(session.isUnlocked(), true);
  cleanup(folder);
});

test('the session locks itself after inactivity, and activity keeps it open', () => {
  const { session, clock, folder } = makeSession({ autoLockMs: 60 * 1000 });
  session.createAccount(password);

  clock.time += 50 * 1000;
  assert.strictEqual(session.checkAutoLock(), false);

  session.touch(); // the user did something
  clock.time += 50 * 1000;
  assert.strictEqual(session.checkAutoLock(), false);

  clock.time += 20 * 1000; // 70 seconds without activity
  assert.strictEqual(session.checkAutoLock(), true);
  assert.strictEqual(session.isUnlocked(), false);
  cleanup(folder);
});
