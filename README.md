# Relay Online — 1.0.1

A private-room, direct WebRTC file-sharing website for Cloudflare Workers Free. It is separate from the original USB Transfer Python program. Both peers must remain connected during a transfer. No TURN, R2, account login, paid bindings, analytics or cloud file storage are configured. A bounded WebSocket fallback uses the existing Worker when direct connectivity fails.

## Deploy with Cloudflare

1. Extract this ZIP. Open its folder (the one containing `wrangler.jsonc`) in a terminal. Use Node.js 22 LTS or newer.
2. Run `npm install` and `npm test`.
3. Run `npx wrangler login` and authorize the correct Cloudflare account in your browser. If you are not eligible to manage an account yourself, have an eligible parent or guardian manage deployment with you. Stay on Workers Free; do not enable paid products.
4. Run `npm run deploy`. Wrangler uploads the static assets and Worker, creates the SQLite Durable Object namespace and prints the actual HTTPS `workers.dev` URL. If prompted to configure a workers.dev subdomain, use the dashboard or Wrangler instructions. No API token needs to be embedded in the source.
5. Open the printed URL on two devices. Create a room, scan or share its invitation, and accept a file. Verify transfer success in both directions.

Optional local development: `npm run dev`. A production HTTPS URL is recommended for testing mobile devices. For Git deployment, create a new repository, add these project files, connect it using Cloudflare Workers Builds, and set the deploy command to `npx wrangler deploy`. Never commit credentials or node_modules.

## How it works

* A random 128-bit room link is the invitation secret. Only two active sockets per room. Anyone with the link can join if a slot is open, so share it privately. The Worker forwards SDP/ICE and, only in fallback mode, transfer messages through a SQLite Durable Object with the WebSocket hibernation API. Signaling metadata is visible to the service; no separate identity verification is provided.
* WebRTC reliable, ordered data channels transmit files directly using DTLS encryption in transit. Public STUN (`stun.cloudflare.com:3478`) helps discover network paths. In direct mode no file bytes pass through the Worker. In fallback mode file bytes pass through Cloudflare over TLS without deliberate persistent storage; fallback is not end-to-end encrypted. Direct connections can expose network addresses to the peer; only pair with people you trust.
* Files are sent in 32 KiB chunks with a bounded 2 MiB application window and acknowledged receive progress. Both peers can send simultaneously; each direction queues one active file at a time. The recipient accepts/declines, and the sender only reports complete after the receiver confirms the correct length and local storage completion. No cryptographic file hash is computed; WebRTC transport is reliable and authenticated.
* Received files remain on the receiving device. Up to 128 MiB total is held in memory; larger data uses browser-private origin storage (OPFS) if supported and space is available. Download saves the already received local file, not a second internet transfer. Automatic downloads are opt-in and browser-dependent. Remove/clear completed items to release storage. Browser storage can be cleared in site settings; abrupt tab closure may leave temporary files. Download anything important before closing. Folder selection queues files with relative-path labels but does not rebuild folders.
* File size is capped at 100 GiB in the protocol, not a guarantee: actual capacity depends on browser, device, quota, and connection. The queue is capped at 100 outstanding outgoing files and 30 retained received files. Interruptions require a fresh transfer; no cross-session resume or offline sharing. Keep both tabs open and devices awake. If direct ICE fails, both peers switch to the WebSocket fallback automatically after up to 10 seconds, or via Use relay now. Relay allows 256 MiB per sender connection and applies frame/control caps; reconnecting can reset per-connection allowances. These are not global billing caps. TURN is deliberately off. Rooms are invitation-only, not discoverable, and server rate limits signaling per socket, not all account abuse. Use platform free-plan limits and restrict link distribution.

## Files and verification

`src/worker.mjs` signaling Worker + Durable Object; `public/` all frontend code, CSS and QR generator; `wrangler.jsonc` deployment config. No frontend build step or runtime third-party library. `npm test` runs Node unit tests. `tests/browser_smoke.py` is an optional local integration test using Chromium, Playwright and aiohttp (Python dependencies are for testing only). The authoring environment blocked browser navigation, so the browser test and live Cloudflare deployment are not verified. QR output was compared module-by-module against an independent QR implementation. Test on actual devices before depending on the app.

Cloudflare free quotas still apply to signaling, and the account's plan determines charges; this project does not provision usage-billed products. Check current official docs: https://developers.cloudflare.com/durable-objects/platform/pricing/ and https://developers.cloudflare.com/realtime/turn/faq/ .
