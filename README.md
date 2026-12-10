# Nhịp Tập Next

Independent local rebuild of the Nhịp Tập training tracker. The application supports Vietnamese member and administrator flows, workout planning and recording, progress history, camera-assisted squat counting, account management, and Android WebView access.

## Local requirements

- Node.js 22 or newer
- MySQL on loopback, with an isolated `nhiptap_v2` database
- For Android packaging, Android SDK and JDK 17

Copy `.env.example` to `.env`, set local MySQL connection values, then run `npm install` and `npm start`. The default local web address is `http://127.0.0.1:8791`. Database migrations run at startup. This rebuild must use `nhiptap_v2`; never configure it with production data.

Run `npm test` for offline unit tests. The demo database can be seeded with `npm run seed`; this command only uses the configured local `nhiptap_v2` database.

For native wrapper setup, see `android/build.ps1`. Read [CONTRACTS.md](CONTRACTS.md) for module boundaries and API conventions.
