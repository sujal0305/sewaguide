// SewaGuide website vault, version 0.
// The browser version of the local vault. Personal details are encrypted in the user's own
// browser with a key made from their password (PBKDF2-SHA256 -> AES-256-GCM, using the
// browser's built-in WebCrypto). Only the encrypted text is stored, in the browser's storage.
// The password and the details are never sent to the web server.

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SewaWebVault = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const STORAGE_KEY = 'sewaguide.vault';
  const DEFAULT_ITERATIONS = 600000; // slows down password guessing
  const EMPTY_DATA = { profile: {}, progress: {} };
  const MAX_BACKUP_CHARS = 1000000;

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  function toBase64(bytes) {
    let text = '';
    for (let i = 0; i < bytes.length; i++) text += String.fromCharCode(bytes[i]);
    return btoa(text);
  }

  function fromBase64(text) {
    const raw = atob(text);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return bytes;
  }

  class WebVault {
    constructor({
      storage,
      now = () => Date.now(),
      iterations = DEFAULT_ITERATIONS,
      autoLockMs = 5 * 60 * 1000,
      crypto = globalThis.crypto,
    }) {
      this.storage = storage;
      this.now = now;
      this.iterations = iterations;
      this.autoLockMs = autoLockMs;
      this.crypto = crypto;

      this.key = null; // the encryption key, kept only in memory while unlocked
      this.salt = null;
      this.kdfIterations = iterations;
      this.data = null;
      this.lastActivity = 0;
      this.failedAttempts = 0;
      this.lockedUntil = 0;
    }

    hasVault() {
      return this.storage.getItem(STORAGE_KEY) !== null;
    }

    isUnlocked() {
      return this.key !== null;
    }

    async deriveKey(password, salt, iterations) {
      const base = await this.crypto.subtle.importKey(
        'raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']
      );
      return this.crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
        base,
        { name: 'AES-GCM', length: 256 },
        false, // the key cannot be exported out of the browser
        ['encrypt', 'decrypt']
      );
    }

    async persist() {
      const iv = this.crypto.getRandomValues(new Uint8Array(12));
      const plaintext = encoder.encode(JSON.stringify(this.data));
      const ciphertext = new Uint8Array(
        await this.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.key, plaintext)
      );
      const envelope = {
        version: 1,
        kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: this.kdfIterations },
        salt: toBase64(this.salt),
        iv: toBase64(iv),
        ciphertext: toBase64(ciphertext), // WebCrypto adds the GCM tamper check to the end
      };
      this.storage.setItem(STORAGE_KEY, JSON.stringify(envelope));
    }

    async create(password) {
      if (this.hasVault()) throw new Error('An account already exists in this browser');
      if (typeof password !== 'string' || password.length < 8) {
        throw new Error('Password must be at least 8 characters');
      }
      this.salt = this.crypto.getRandomValues(new Uint8Array(16));
      this.kdfIterations = this.iterations;
      this.key = await this.deriveKey(password, this.salt, this.kdfIterations);
      this.data = structuredClone(EMPTY_DATA);
      await this.persist();
      this.lastActivity = this.now();
    }

    async unlock(password) {
      if (!this.hasVault()) throw new Error('No account in this browser');

      const waitMs = this.lockedUntil - this.now();
      if (waitMs > 0) {
        throw new Error('Too many wrong attempts. Try again in ' + Math.ceil(waitMs / 1000) + ' seconds');
      }

      const envelope = JSON.parse(this.storage.getItem(STORAGE_KEY));
      const salt = fromBase64(envelope.salt);
      let key;
      let data;
      try {
        key = await this.deriveKey(password, salt, envelope.kdf.iterations);
        const plaintext = await this.crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: fromBase64(envelope.iv) },
          key,
          fromBase64(envelope.ciphertext)
        );
        data = JSON.parse(decoder.decode(plaintext));
      } catch (error) {
        this.failedAttempts += 1;
        if (this.failedAttempts >= 3) {
          const waitSeconds = Math.min(60, 2 ** (this.failedAttempts - 2));
          this.lockedUntil = this.now() + waitSeconds * 1000;
        }
        throw new Error('Wrong password or damaged vault');
      }

      this.key = key;
      this.salt = salt;
      this.kdfIterations = envelope.kdf.iterations;
      this.data = data;
      this.failedAttempts = 0;
      this.lockedUntil = 0;
      this.lastActivity = this.now();
    }

    lock() {
      this.key = null;
      this.salt = null;
      this.data = null;
    }

    touch() {
      if (this.isUnlocked()) this.lastActivity = this.now();
    }

    checkAutoLock() {
      if (this.isUnlocked() && this.now() - this.lastActivity > this.autoLockMs) {
        this.lock();
        return true;
      }
      return false;
    }

    getData() {
      if (!this.isUnlocked()) throw new Error('Locked');
      return structuredClone(this.data);
    }

    async saveData(newData) {
      if (!this.isUnlocked()) throw new Error('Locked');
      this.data = structuredClone(newData);
      await this.persist();
      this.lastActivity = this.now();
    }

    // The encrypted text, for the user to download as a backup file.
    exportBackup() {
      const text = this.storage.getItem(STORAGE_KEY);
      if (text === null) throw new Error('Nothing to back up');
      return text;
    }

    // Restores a backup file. It stays encrypted; the user still needs the password to open it.
    importBackup(text) {
      if (typeof text !== 'string' || text.length > MAX_BACKUP_CHARS) {
        throw new Error('Invalid backup file');
      }
      let envelope;
      try {
        envelope = JSON.parse(text);
      } catch (error) {
        throw new Error('Invalid backup file');
      }
      const valid =
        envelope && envelope.version === 1 && envelope.kdf && typeof envelope.salt === 'string' &&
        typeof envelope.iv === 'string' && typeof envelope.ciphertext === 'string' &&
        Number.isInteger(envelope.kdf.iterations) && envelope.kdf.iterations >= 1000;
      if (!valid) throw new Error('Invalid backup file');
      this.lock();
      this.storage.setItem(STORAGE_KEY, text);
    }
  }

  return { WebVault, STORAGE_KEY, DEFAULT_ITERATIONS };
});
