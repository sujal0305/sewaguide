// SewaGuide local vault, version 0.
// Personal details are encrypted with a key made from the user's password.
// The password is never stored. Nothing here uses the network.
//
// Method: scrypt (slow key derivation) -> AES-256-GCM (encryption + tamper check).

const crypto = require('node:crypto');
const fs = require('node:fs');

const KDF = { name: 'scrypt', N: 16384, r: 8, p: 1, keyLength: 32 };

function deriveKey(password, salt, params = KDF) {
  return crypto.scryptSync(password, salt, params.keyLength, {
    N: params.N,
    r: params.r,
    p: params.p,
  });
}

// Encrypts "data" (any JSON-friendly object) and returns an envelope that is safe to save to disk.
function createVault(password, data) {
  if (typeof password !== 'string' || password.length < 8) {
    throw new Error('Password must be at least 8 characters');
  }

  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12); // 96-bit nonce, the size GCM expects
  const key = deriveKey(password, salt);

  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(data), 'utf8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    version: 1,
    kdf: { name: KDF.name, N: KDF.N, r: KDF.r, p: KDF.p, keyLength: KDF.keyLength },
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: ciphertext.toString('base64'),
  };
}

// Decrypts an envelope. Throws if the password is wrong or the file was changed.
function openVault(envelope, password) {
  if (!envelope || envelope.version !== 1) {
    throw new Error('Unknown vault format');
  }

  const salt = Buffer.from(envelope.salt, 'base64');
  const iv = Buffer.from(envelope.iv, 'base64');
  const tag = Buffer.from(envelope.tag, 'base64');
  const ciphertext = Buffer.from(envelope.ciphertext, 'base64');
  const key = deriveKey(password, salt, envelope.kdf);

  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return JSON.parse(plaintext.toString('utf8'));
  } catch (error) {
    // Same message for a wrong password and for a damaged file, so nothing is leaked.
    throw new Error('Wrong password or damaged vault');
  }
}

function writeVaultFile(filePath, password, data) {
  const envelope = createVault(password, data);
  fs.writeFileSync(filePath, JSON.stringify(envelope), { encoding: 'utf8', mode: 0o600 });
}

function readVaultFile(filePath, password) {
  const envelope = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return openVault(envelope, password);
}

module.exports = { createVault, openVault, writeVaultFile, readVaultFile };
