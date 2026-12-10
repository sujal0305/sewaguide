// Run with:  node --test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createVault, openVault, writeVaultFile, readVaultFile } = require('../src/core/vault.js');

const profile = { fullName: 'Test Person', dateOfBirth: '2000-01-01', address: 'Made-up Street 1' };
const password = 'correct horse battery';

test('data can be saved and opened again with the right password', () => {
  const envelope = createVault(password, profile);
  assert.deepStrictEqual(openVault(envelope, password), profile);
});

test('a wrong password is rejected', () => {
  const envelope = createVault(password, profile);
  assert.throws(() => openVault(envelope, 'not the password'), /Wrong password or damaged vault/);
});

test('a changed file is detected', () => {
  const envelope = createVault(password, profile);
  const bytes = Buffer.from(envelope.ciphertext, 'base64');
  bytes[0] = bytes[0] ^ 1; // flip one bit
  envelope.ciphertext = bytes.toString('base64');
  assert.throws(() => openVault(envelope, password), /Wrong password or damaged vault/);
});

test('the same data encrypts differently each time', () => {
  const one = createVault(password, profile);
  const two = createVault(password, profile);
  assert.notStrictEqual(one.ciphertext, two.ciphertext);
  assert.notStrictEqual(one.salt, two.salt);
  assert.notStrictEqual(one.iv, two.iv);
});

test('short passwords are refused', () => {
  assert.throws(() => createVault('short', profile), /at least 8 characters/);
});

test('the file on disk contains no readable personal details', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sewaguide-'));
  const file = path.join(folder, 'vault.json');
  writeVaultFile(file, password, profile);

  const onDisk = fs.readFileSync(file, 'utf8');
  assert.ok(!onDisk.includes('Test Person'));
  assert.ok(!onDisk.includes('Made-up Street'));
  assert.deepStrictEqual(readVaultFile(file, password), profile);

  fs.rmSync(folder, { recursive: true, force: true });
});
