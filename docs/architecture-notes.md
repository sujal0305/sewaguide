# Architecture notes (version 0.1)

Put diagrams (draw.io exports, photos of sketches) in this folder too.

## Parts
- Renderer (src/renderer): the window. It has no direct access to files or Node.
- Preload (src/main/preload.js): the only bridge. It exposes a small, fixed set of functions.
- Main process (src/main/main.js): owns the vault file and the session. Validates every request.
- Core (src/core): engine (checklist rules), vault (encryption), session (login, lock, attempts).

## Data flow for personal details
Password -> scrypt -> key -> AES-256-GCM -> vault.json in the app's user-data folder.
Nothing is sent over the network. There is no analytics and no server account.

## Known limits of version 0.1
- No recovery code yet: a forgotten password means the vault cannot be opened.
- The password is kept in memory while unlocked (cleared on lock).
- Only one sample service, in English.
- Not security-audited.
