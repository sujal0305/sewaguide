# SewaGuide

Final year project by Sujal Mandal. A privacy-first desktop government service navigator with
personalised document checklists, citizen charter information and a guided form assistant.
Personal details stay only on the user's device, encrypted and behind a local login.

## Status (version 0.1)
- Checklist engine with tests (sample data only)
- Encrypted local vault (scrypt + AES-256-GCM) with tests
- Session: create account, login, lock, auto-lock, slowed wrong attempts, with tests
- Electron desktop shell: login screen and a sample checklist screen

## Folder structure
    content/    service data (sample only for now; real data later, with source and verified date)
    docs/       diagrams and notes
    src/core/   engine.js, vault.js, session.js (plain logic, no Electron, fully tested)
    src/main/   Electron main process and preload
    src/renderer/ the window the user sees (HTML, CSS, JavaScript)
    test/       automated tests

## Run
    npm install --save-dev electron   (once)
    npm test                          (all tests)
    npm start                         (open the desktop app)
