// Run with:  node --test
const test = require('node:test');
const assert = require('node:assert');
const { WebVault, STORAGE_KEY, DEFAULT_ITERATIONS } = require('../web/js/webvault.js');

const password = 'correct horse battery';

// A fake browser storage and a fake clock keep the tests fast and independent of any browser.
function makeVault(options = {}) {
  const map = new Map();
  const storage = {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
  const clock = { time: 1000000 };
  const vault = new WebVault({ storage, now: () => clock.time, iterations: 1000, ...options });
  return { vault, storage, clock };
}

test('the real setting uses a slow key derivation (600,000 rounds)', () => {
  assert.ok(DEFAULT_ITERATIONS >= 600000);
});

test('a new browser has no account; creating one unlocks it', async () => {
  const { vault } = makeVault();
  assert.strictEqual(vault.hasVault(), false);
  await vault.create(password);
  assert.strictEqual(vault.hasVault(), true);
  assert.strictEqual(vault.isUnlocked(), true);
});

test('short passwords are refused', async () => {
  const { vault } = makeVault();
  await assert.rejects(() => vault.create('short'), /at least 8 characters/);
});

test('saved details survive lock and unlock', async () => {
  const { vault } = makeVault();
  await vault.create(password);
  const data = vault.getData();
  data.profile = { fullName: 'Test Person' };
  await vault.saveData(data);
  vault.lock();
  await vault.unlock(password);
  assert.strictEqual(vault.getData().profile.fullName, 'Test Person');
});

test('saved details survive a page reload (new vault on the same storage)', async () => {
  const { vault, storage } = makeVault();
  await vault.create(password);
  const data = vault.getData();
  data.profile = { fullName: 'Test Person' };
  await vault.saveData(data);

  const reloaded = new WebVault({ storage, iterations: 1000 });
  assert.strictEqual(reloaded.isUnlocked(), false);
  await reloaded.unlock(password);
  assert.strictEqual(reloaded.getData().profile.fullName, 'Test Person');
});

test('data cannot be read while locked', async () => {
  const { vault } = makeVault();
  await vault.create(password);
  vault.lock();
  assert.throws(() => vault.getData(), /Locked/);
});

test('the stored text contains no readable personal details', async () => {
  const { vault, storage } = makeVault();
  await vault.create(password);
  const data = vault.getData();
  data.profile = { fullName: 'Test Person', address: 'Made-up Street 1' };
  await vault.saveData(data);

  const stored = storage.getItem(STORAGE_KEY);
  assert.ok(!stored.includes('Test Person'));
  assert.ok(!stored.includes('Made-up Street'));
  assert.ok(!stored.includes(password));
});

test('a wrong password is rejected and the vault stays locked', async () => {
  const { vault } = makeVault();
  await vault.create(password);
  vault.lock();
  await assert.rejects(() => vault.unlock('not the password'), /Wrong password/);
  assert.strictEqual(vault.isUnlocked(), false);
});

test('a changed file is detected', async () => {
  const { vault, storage } = makeVault();
  await vault.create(password);
  vault.lock();
  const envelope = JSON.parse(storage.getItem(STORAGE_KEY));
  const bytes = Buffer.from(envelope.ciphertext, 'base64');
  bytes[0] = bytes[0] ^ 1;
  envelope.ciphertext = bytes.toString('base64');
  storage.setItem(STORAGE_KEY, JSON.stringify(envelope));
  await assert.rejects(() => vault.unlock(password), /Wrong password or damaged vault/);
});

test('three wrong attempts cause a wait, and the wait ends with time', async () => {
  const { vault, clock } = makeVault();
  await vault.create(password);
  vault.lock();
  await assert.rejects(() => vault.unlock('wrong one password'), /Wrong password/);
  await assert.rejects(() => vault.unlock('wrong two password'), /Wrong password/);
  await assert.rejects(() => vault.unlock('wrong three password'), /Wrong password/);
  await assert.rejects(() => vault.unlock(password), /Too many wrong attempts/);
  clock.time += 10 * 1000;
  await vault.unlock(password);
  assert.strictEqual(vault.isUnlocked(), true);
});

test('the vault locks itself after inactivity, and activity keeps it open', async () => {
  const { vault, clock } = makeVault({ autoLockMs: 60 * 1000 });
  await vault.create(password);
  clock.time += 50 * 1000;
  assert.strictEqual(vault.checkAutoLock(), false);
  vault.touch();
  clock.time += 50 * 1000;
  assert.strictEqual(vault.checkAutoLock(), false);
  clock.time += 20 * 1000;
  assert.strictEqual(vault.checkAutoLock(), true);
  assert.strictEqual(vault.isUnlocked(), false);
});

test('an encrypted backup can be restored into an empty browser and opened with the password', async () => {
  const first = makeVault();
  await first.vault.create(password);
  const data = first.vault.getData();
  data.profile = { fullName: 'Test Person' };
  await first.vault.saveData(data);
  const backup = first.vault.exportBackup();

  const second = makeVault();
  second.vault.importBackup(backup);
  await second.vault.unlock(password);
  assert.strictEqual(second.vault.getData().profile.fullName, 'Test Person');
});

test('a bad backup file is refused', () => {
  const { vault } = makeVault();
  assert.throws(() => vault.importBackup('not json'), /Invalid backup file/);
  assert.throws(() => vault.importBackup('{"version":2}'), /Invalid backup file/);
});
