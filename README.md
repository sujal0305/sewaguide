# SewaGuide

Final year project by Sujal Mandal. A privacy-first government service navigator with personalised
document checklists, citizen charter information and a guided form assistant.
It comes in two forms: a WEBSITE for everyday users on any device, and a DESKTOP app.
Personal details stay only on the user's own device (in the browser or the desktop app),
encrypted and behind a local login. The web server never receives them.

## Status (version 0.2)
- Checklist engine (one file, used by the website, the desktop app and the tests)
- Desktop app (Electron): encrypted file vault, login, lock, auto-lock, sample checklist
- Web server (Node.js): serves the website, a read-only public content API, and problem reports
- Website: browser vault (WebCrypto PBKDF2 + AES-256-GCM), login, lock, checklist, encrypted backup
- 40 automated tests

## Folder structure
    content/         public service data (sample only for now)
    docs/            diagrams and notes
    server/          web server (server.js)
    web/             the website (index.html, styles.css, js/app.js, js/webvault.js)
    src/core/        engine.js, vault.js, session.js (desktop logic, no Electron needed)
    src/main/        Electron main process and preload (desktop app)
    src/renderer/    the desktop window (HTML, CSS, JavaScript)
    test/            automated tests

## Run
    npm test                          all 40 tests
    npm run server                    start the web server, then open http://127.0.0.1:3000
    npm install --save-dev electron   (once, for the desktop app)
    npm start                         open the desktop app
