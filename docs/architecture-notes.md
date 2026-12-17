# Architecture notes (version 0.2)

Put diagrams (draw.io exports, photos of sketches) in this folder too.

## Three parts
- Web server (server/): serves the website and the shared engine; gives a read-only API with
  PUBLIC content (services, questions, documents); accepts optional problem reports
  (service id + short comment only). It never receives personal details.
- Website (web/): runs in the user's browser. Works out the checklist in the browser with the
  shared engine. Keeps personal details in the browser, encrypted with a key made from the
  user's password (WebCrypto, PBKDF2-SHA256, AES-256-GCM).
- Desktop app (src/): the same idea, as an installed app, with an encrypted file on the computer
  (scrypt, AES-256-GCM). Works offline.

## Data flow for personal details
Password -> key (in the browser or desktop app) -> encrypted vault on the user's device.
Nothing is sent to the server. There is no analytics and no server-side account.
The server's own log keeps only method, path and status (no IP address, no body).

## Known limits of version 0.2
- No recovery code yet: a forgotten password means the vault cannot be opened.
- Browser data can be cleared by the user: they should download the encrypted backup.
- A website must be trusted to send honest JavaScript. If the server were hacked, it could send
  harmful code. Mitigations: strict Content Security Policy, no third-party scripts, HTTPS.
  The desktop app is the higher-assurance option.
- Only one sample service, in English. Not security-audited.
- The web server needs HTTPS when deployed (WebCrypto needs a secure context; localhost is allowed).
