// SewaGuide session, version 0.
// Handles: create account, unlock (login), lock, auto-lock, slowed wrong attempts.
// Works on top of vault.js. The password is kept in memory only while unlocked.

const fs = require('node:fs');
const { writeVaultFile, readVaultFile } = require('./vault.js');

const EMPTY_DATA = { profile: {}, progress: {} };

class Session {
  constructor({ vaultPath, now = () => Date.now(), autoLockMs = 5 * 60 * 1000 }) {
    this.vaultPath = vaultPath;
    this.now = now;
    this.autoLockMs = autoLockMs;

    this.password = null;
    this.data = null;
    this.lastActivity = 0;
    this.failedAttempts = 0;
    this.lockedUntil = 0;
  }

  hasAccount() {
    return fs.existsSync(this.vaultPath);
  }

  isUnlocked() {
    return this.password !== null;
  }

  createAccount(password) {
    if (this.hasAccount()) {
      throw new Error('An account already exists on this device');
    }
    writeVaultFile(this.vaultPath, password, EMPTY_DATA); // throws if the password is too short
    this.password = password;
    this.data = structuredClone(EMPTY_DATA);
    this.lastActivity = this.now();
  }

  unlock(password) {
    if (!this.hasAccount()) {
      throw new Error('No account on this device');
    }

    const waitMs = this.lockedUntil - this.now();
    if (waitMs > 0) {
      const seconds = Math.ceil(waitMs / 1000);
      throw new Error('Too many wrong attempts. Try again in ' + seconds + ' seconds');
    }

    try {
      this.data = readVaultFile(this.vaultPath, password);
    } catch (error) {
      this.failedAttempts += 1;
      if (this.failedAttempts >= 3) {
        const waitSeconds = Math.min(60, 2 ** (this.failedAttempts - 2));
        this.lockedUntil = this.now() + waitSeconds * 1000;
      }
      throw new Error('Wrong password or damaged vault');
    }

    this.password = password;
    this.failedAttempts = 0;
    this.lockedUntil = 0;
    this.lastActivity = this.now();
  }

  lock() {
    this.password = null;
    this.data = null;
  }

  // Call this whenever the user does something.
  touch() {
    if (this.isUnlocked()) {
      this.lastActivity = this.now();
    }
  }

  // Call this on a timer. Returns true if it locked the session just now.
  checkAutoLock() {
    if (this.isUnlocked() && this.now() - this.lastActivity > this.autoLockMs) {
      this.lock();
      return true;
    }
    return false;
  }

  getData() {
    if (!this.isUnlocked()) {
      throw new Error('Locked');
    }
    return structuredClone(this.data);
  }

  saveData(newData) {
    if (!this.isUnlocked()) {
      throw new Error('Locked');
    }
    writeVaultFile(this.vaultPath, this.password, newData);
    this.data = structuredClone(newData);
    this.lastActivity = this.now();
  }
}

module.exports = { Session };
