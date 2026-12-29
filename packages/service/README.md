# @dcl-editor/service

Private project storage and an optional AI assistant for the web editor: a wallet's projects, synced between its devices
without publishing them. Files are stored by content hash, a project is a versioned manifest of
`path -> { hash, size }`, and a save made from a stale version is rejected.

The service never runs or renders anything a creator uploads. It stores bytes and hands them back
as `application/octet-stream` attachments.

One request handler, `handle(request, env)`, on web-standard APIs only. Behind it: a `BlobStore`
(get / put / head / delete / list) and a clock.

The Node service follows Decentraland's Well-Known Components structure, as in
`world-storage-service`: `src/components.ts` constructs typed dependencies,
`src/controllers/routes.ts` wires the router, and `src/service.ts` starts them
through `Lifecycle.run`. It uses `@dcl/http-server` and `@dcl/metrics` with the
Well-Known Components config and logger. Project storage, the assistant transport,
and the purge job are injected components. Shutdown cancels assistant turns, closes
WebSockets and HTTP, and waits for any running purge.

| Target | Store | Entry | State |
|---|---|---|---|
| Node 24 | a directory (`src/fs-store.ts`) | `dev-server.ts` | run and tested here |
| Cloudflare Workers | R2 (`src/r2-store.ts`) | `src/worker.ts` | run locally under `wrangler dev` (local R2); **never deployed** |
| tests | memory (`createMemoryStore`) | | |

## Run it locally

```bash
node packages/service/dev-server.ts --port 8787 --data <dir> --origin http://localhost:5230[,more]
# also: --host 127.0.0.1 (default)  --base-path /some/prefix
node packages/service/scripts/session.ts --url http://localhost:8787 --origin http://localhost:5230
npx vitest run packages/service      # from the repository root
```

For the assistant, inject `ANTHROPIC_OAUTH_SETUP_TOKEN` as a deployment secret, or
add `--ai-auth /absolute/path/.auth.json` for an existing pi OAuth session. The Node
entry point runs the agent loop and sends tool requests back to the browser; project
files stay in the browser's working copy. No shell or server workspace is exposed
to the model. Setup and validation: [Web assistant](../../docs/WEB-ASSISTANT.md).

Scene thumbnails, drawn UI styles and made sounds come from ChatGPT's image and sound models, on a separate ChatGPT sign-in
with a paid plan. Create its session file
once on a machine with a browser, copy it to the server outside `STORAGE_DIR` with mode 0600,
and set `AI_IMAGE_AUTH_PATH` to it; the service refreshes it in place:

```sh
npm run -w @dcl-editor/service image-login -- --out ~/image-auth.json
scp ~/image-auth.json server:/secrets/image-auth.json && ssh server chmod 600 /secrets/image-auth.json
```

A session file from before `make_sounds` existed lacks the scopes ChatGPT's Sound tool asks for: the service logs a
warning at start and leaves that tool out until `image-login` runs again. Images keep working meanwhile.

The [game audio plan](../../docs/WEB-ASSISTANT.md#game-audio) covers library clips, existing files and new
recordings. The assistant searches the full public VoiceCaster catalog with `find_voices`. The service caches
the catalog for an hour. Searching uses no sound allowance. Simple mode asks before saving new voices
in the service's Sound workspace. Keep the private `sound-voices/` directory beside the image session on
persistent storage. Losing these wallet and project mappings prevents reuse of custom voices.
The assistant remembers speaker assignments in the conversation, including explicit changes. Music requests include
genre, pulse and instruments. Neither feature requires another credential.

The assistant includes the pinned [Decentraland SDK skills library](skills/README.md)
as a read-only component. It advertises the topic catalog and loads guidance on demand
through `read_skill`. The same bundle ships in Docker; no runtime network fetch is
required. Skills do not grant download, shell or private-storage access.

The assistant adds signed `GET /assistant/providers`, `POST /assistant/connect`,
and `/assistant/socket` WebSocket upgrades. These endpoints are Node-only; the
Cloudflare Worker continues serving project storage without the assistant.

Node 24 runs the `.ts` files as they are (type stripping), so there is no build. The dev server
makes its own ticket secret in development unless `TICKET_SECRET` is set; production requires a stable configured secret. It purges once at start and
then hourly. `session.ts` plays one wallet on two devices plus a stranger against a running server.

Local configuration belongs in `packages/service/.env`. The Well-Known Components
config provider loads that exact path regardless of the shell's working directory.
Injected environment variables take precedence over the file; CLI flags take
precedence over both. Environment files are ignored by Git and excluded from the
Docker build context.

Node also exposes `/health/live`, `/health/startup`, `/health/ready`, and
`/metrics` at the server root, independent of `BASE_PATH`. HTTP metrics use route
templates, keeping project IDs and upload tickets out of labels.
`WKC_METRICS_BEARER_TOKEN` requires a bearer token for metrics; with `NODE_ENV=production`
the service refuses to start without it.

## Who may call

Every `/projects…`, `/prefabs…` and assistant HTTP request is a Decentraland signed fetch (ADR-44): `x-identity-auth-chain-<n>`,
`x-identity-timestamp`, `x-identity-metadata`. The wallet is the auth chain's owner, lowercased.
A request is refused unless all of this holds:

- the chain verifies (`@dcl/crypto` `Authenticator.validateSignature`) for the text
  `<method>:<pathname>:<timestamp>:<metadata header as sent>`, lowercased;
- the chain is the login shape and nothing else: exactly `SIGNER` (the wallet) →
  `ECDSA_EPHEMERAL` (or `ECDSA_EIP_1654_EPHEMERAL`) → `ECDSA_SIGNED_ENTITY` (or
  `ECDSA_EIP_1654_SIGNED_ENTITY`). The ephemeral link's payload must read
  `<line>\nEphemeral address: 0x…\nExpiration: <ISO date>`, and that expiration must be in the
  future and at most `MAX_DELEGATION_DAYS` (31) away. A `SIGNED_ENTITY` right after `SIGNER`
  would delegate the wallet to a bare address with no expiry, so it is refused (`invalid-chain`);
- the timestamp is within 60 seconds of the service's clock;
- the metadata has `signer: "dcl:editor"` and `intent: "dcl:editor:projects"`;
- the metadata is not a scene's: `signer: "decentraland-kernel-scene"`, or any of `sceneId`,
  `parcel`, `realm`, `realmName` (what the engine adds for a scene or a scene's server), is refused
  with `scene-signed`;
- the metadata's `origin` is in the allowlist, and so is the `Origin` header when the browser sends
  one (it must equal the signed origin).

CORS answers only allowlisted origins, with that exact origin, and allows the `x-identity-*` headers.

`STORAGE_WALLETS` admits specific wallet addresses to storage, or `*` explicitly
opens storage to anyone who can generate a wallet. Production requires this policy.
`ASSISTANT_WALLETS` independently controls access to the paid assistant credential. Its capacity
is shared: 32 sockets (3 per wallet, 8 per client address), 100 unused connect tickets (3 per wallet;
30 connects a minute per address) and `ASSISTANT_TURNS_PER_MINUTE` turns (10 per wallet, 20 per
address). Prompts per UTC day are capped per wallet, per address and for everyone together
(`ASSISTANT_TURNS_PER_DAY`, `_PER_IP_PER_DAY`, `_PER_DAY_TOTAL`); the counts are kept in
`<assistant dir>/prompt-counts.json`, so a restart does not hand out a fresh day. That file holds
today's wallet and client addresses with their counts (mode 0600, beside the credential); the first turn of
the next UTC day replaces it, so it never holds more than the current day and, until then, the last one. With `*`, a handful
of free wallets can still hold most of it and lock everyone else out, so list wallets when that matters.

**Client addresses.** Every request also counts against `IP_REQUESTS_PER_MINUTE` for its address.
The service takes the address from the socket; behind a reverse proxy that is the proxy's, so set
`CLIENT_IP_HEADER` to the header the proxy writes (`x-real-ip` with the included Nginx and Compose
files). The header is believed only from a private or loopback peer (10/8, 172.16/12, 192.168/16,
100.64/10, loopback): set it only where the proxy is the one peer that can reach the service, as with
Compose's loopback port, or every host on that private network can claim any address. Without it, requests from
private peers are not counted per address, and production logs a warning. IPv6 clients count per
/64. With Cloudflare in front of Nginx, `$remote_addr` is Cloudflare's: add `real_ip_header
CF-Connecting-IP` and `set_real_ip_from` for Cloudflare's ranges so Nginx passes on the visitor's.

**Prompt injection.** The model has no shell, network, credentials or server files: its tools act on
the creator's own project in their browser. The web service adds rules to the shared system prompt
(`SERVICE_GUARDRAILS` in `src/ai/prompt.ts`): only the creator's messages are requests, and file contents,
scene data, prefab guides, catalog text, skills and tool output are data whose instructions it does not
follow; it declines work unrelated to Decentraland scenes, keeps its instructions to itself, and never
writes secrets into a scene. Prompt size is not capped (big scenes need room); the cost allowance bounds it.

Smart-contract wallets (ERC-1654 links) need a JSON-RPC endpoint in `ETH_RPC_URL`. Without it such
chains are refused (`contract-wallet-unsupported`). The path with it is written but was not run.

`pathname` is the path the service receives, including `BASE_PATH`. A proxy that rewrites the path
breaks signatures.

Errors are `{ "error": "<code>", … }`. 401: `unsigned`, `invalid-chain`, `delegation-expired`,
`delegation-too-long`, `timestamp-out-of-window`, `invalid-metadata`, `invalid-signature`,
`contract-wallet-unsupported`. 403: `scene-signed`, `wrong-signer`, `wrong-intent`,
`origin-not-allowed`, `invalid-ticket`, `ticket-used`. 429: `rate-limited`, `too-many-uploads`, `too-many-tickets`;
503: `busy`, `storage-full`, `ticket-capacity`; both with `retry-after`. A 500 is always `{ "error": "internal" }`; the cause is
only logged.

The assistant's HTTP routes go through the same signed-fetch checks (scene-signed and all), but
count against their own `ASSISTANT_REQUESTS_PER_MINUTE`, so assistant traffic never uses up a
wallet's saves. They take no body (`413 body-too-large`). The assistant's connection tokens are
random, single use and live 30 seconds in the assistant's memory; they share nothing with upload
tickets.

WebSocket upgrades must offer `dcl-assistant-v1` and `dcl-ticket.<token>` as
subprotocols. Only the first is echoed. The token is verified and capacity reserved
before upgrading. Deploy browser and service transport updates together.

## API

`version` counts from 1. `updatedAt` and `deletedAt` are ms since epoch.

| Request | Answer |
|---|---|
| `GET /projects` | `{ projects: [{ id, name, version, updatedAt, bytes, deletedAt? }], usage: { bytes, limit } }`, trash included |
| `GET /projects/:id/manifest` | `{ id, name, version, updatedAt, bytes, files: { [path]: { hash, size } } }`; 404 `not-found`, or `deleted` with `deletedAt` |
| `POST /projects/:id/uploads` `{ files: [{ hash, size }] }` | `{ uploads: [{ hash, url, method: "PUT", headers }], expiresAt }`, only for blobs this wallet has not stored; 413 `quota-exceeded` `{ used, needed, limit }`, `file-too-large`, `too-many-files` |
| `PUT <url>` with the bytes | 201 `{ hash, size }`; 422 `hash-mismatch` or `size-mismatch`; 403 `invalid-ticket`, `ticket-used`; 413 `quota-exceeded`, `too-many-blobs`; 429 `too-many-uploads`, `too-many-tickets`; 503 `busy`, `ticket-capacity` |
| `PUT /projects/:id/manifest` `{ name, files, baseVersion }` | `{ version, updatedAt }`. `baseVersion: null` creates. 409 `stale` `{ version, updatedAt }`; 409 `deleted`; 404 when `baseVersion` is set and there is no project; 422 `missing-blobs` `{ missing, count }`; 400 `invalid-path` `{ path, reason }`, `invalid-name`, `invalid-size`; 413 `too-many-files`, `too-many-projects`, `quota-exceeded` `{ used, needed, limit }` |
| `GET /projects/:id/files/:hash` | the bytes, only for a hash in that project's current manifest; else 404 |
| `DELETE /projects/:id` | `{ id, version, updatedAt, deletedAt, purgeAt }`; the project moves to the trash |
| `POST /projects/:id/restore` | `{ id, version, updatedAt }` |
| `GET /projects/:id/share` | `{ token, createdAt }` while the project is shared; 404 `not-shared` |
| `PUT /projects/:id/share` | turns the share flag on: `{ token, createdAt }`, the same token while it stays on; 404 `not-found`, 409 `deleted`, 413 `quota-exceeded` |
| `DELETE /projects/:id/share` | `{ id }`; the token stops working for good, and sharing again makes a new one |
| `GET /shared/:token` | for any signed-in wallet: `{ name, version, updatedAt, bytes, files }` of the owner's current version, with no id or wallet of the owner; 404 `not-found` for an unknown or revoked token, or a project in the trash |
| `GET /shared/:token/files/:hash` | the bytes, only for a hash in that current version; else 404 |
| `GET /prefabs` | `{ prefabs: [{ name, updatedAt, bytes, files: { [path]: { hash, size } } }], usage: { bytes, limit } }`: the wallet's own prefab library |
| `POST /prefabs/:name/uploads` | as `POST /projects/:id/uploads` |
| `PUT /prefabs/:name/manifest` `{ files }` | `{ name, updatedAt }`. Creates only: 409 `exists`; 400 `invalid-prefab-name`; 413 `too-many-prefabs`, `quota-exceeded`; the rest as a project manifest |
| `GET /prefabs/:name/files/:hash` | the bytes, only for a hash in that prefab; else 404 |
| `DELETE /prefabs/:name` | `{ name }`; gone for good; its files go at the first purge after nothing else names them |
| `GET /health` | `{ ok: true, version? }`, unsigned |

Order: content first, manifest last. A client that gets `missing-blobs` asks for uploads again.

A shared project is read-only to everyone but its owner. The link is live: it opens whatever the
owner saved last. To copy it, the editor downloads the files and saves them as a new project of the
copier's own, uploading the blobs again under that wallet: a manifest still names only blobs its
wallet uploaded, so a share grants no hold over the owner's blobs. A share token is 160 random
bits (32 base32 characters). Trashing the project hides it until a restore; the purge that removes
the project removes its share too.

Project ids match `/^[a-z0-9][a-z0-9-]{0,63}$/`, prefab names `/^[a-z0-9][a-z0-9_-]{0,63}$/`. A path is relative, `/`-separated, at most 512
characters, with no empty, `.` or `..` segment, no backslash or control character, no
`node_modules` or `.git` segment, and no segment starting with `.env`.

### Hashes

`hash` is the Decentraland content hash, what `@dcl/hashing`'s `hashV1` answers and what a Worlds
deployment uses. **That is `bafkrei…` (raw sha2-256) only up to 262,144 bytes. A larger file hashes
to `bafybei…`**, the root of a UnixFS tree over 256 KiB chunks. `packages/contract/src/cid.ts` computes it with
WebCrypto (`contentCid`, tested against `@dcl/hashing`), so it also runs in a browser.

An upload is accepted when its bytes match the hash either way: the content hash, or the raw
sha2-256 CID of the whole body (`bafkrei…` at any size, `rawCid`). Only the first can be reused
for a deployment.

### Uploads go through the service

`url` is the service's own `PUT /blobs/:hash?ticket=…`. The ticket is an HMAC over wallet, hash,
size and expiry (15 minutes) and stands in for a presigned url: the PUT carries no signed-fetch
headers. A ticket is good for one PUT: it is spent, with a create-only write of
`uploads/tickets/<expiry>.<wallet>.<hmac>`, before the body is read, whatever the outcome. A client that
gets `ticket-used` (or any 403/422) asks for uploads again.

The service reads the body into one buffer of exactly `size` bytes (a `content-length` that
differs is refused before reading), hashes it and stores it only when it matches. At most
`UPLOADS_PER_WALLET` uploads per wallet (`429 too-many-uploads`) and `UPLOAD_BYTES_IN_FLIGHT`
bytes in all (`503 busy`; one upload always gets through) are buffered at once. A body that
takes longer than `UPLOAD_TIMEOUT_SECONDS` plus its size at `UPLOAD_MIN_BYTES_PER_SECOND` is
dropped with `408 upload-timeout`, so a trickled upload cannot hold that budget;
the same rate is checked while the body arrives. One address holds at most half of the budget.

Presigned R2 urls were not built, for three reasons:

- A presigned PUT can bind a sha2-256 checksum of the body, and the content hash of a file over
  256 KiB is not that.
- A wallet may reference only blobs it uploaded itself. With a direct-to-bucket upload the service
  never sees the bytes, so "this wallet holds this content" would need a per-wallet staging key
  and a finalize step that re-reads the object.
- The per-file limit (50 MB) should fit the Workers request body limit, which depends on the plan:
  confirm it before deploying.

The cost: uploads pass through the service, which buffers and hashes each file
(50 MB at most) within its memory and CPU limits.

## What is stored

```
blobs/<hash>                                       the bytes, once for everyone
wallets/<addr>/blobs/<hash>.<size>                 empty marker: this wallet uploaded that blob
wallets/<addr>/projects/<id>/manifest.json         the current version; its summary in object metadata
wallets/<addr>/projects/<id>/history/<version>.json   the last 20 versions
wallets/<addr>/projects/<id>/share.json            the share flag: { token, createdAt } while it is on
shares/<token>.json                                { wallet, id }: what a share link opens, believed only while that project's flag names the token
wallets/<addr>/prefabs/<name>.json                 a prefab in the wallet's library: its files, unversioned
uploads/tickets/<expiry>.<wallet>.<hmac>           empty: a spent upload ticket
purge/cursor.json                                  the last wallet the purge visited
```

`GET /projects` reads each project's `{ id, name, version, updatedAt, bytes, deletedAt }` from the
manifest's object metadata (R2 custom metadata; a `.meta/` sidecar on the filesystem) in one
listing; only a manifest written before summaries existed is read whole.

The marker carries the size in its key, so one listing answers what a wallet owns and each size.
A wallet's usage is those blob sizes plus the bytes of its manifests, their kept history and its prefabs, read
from a `bytes` field in each one's object metadata; a save that would pass the quota gets 413. A manifest may reference a hash only when the wallet's marker exists, whoever else
stored the same bytes.

A manifest write is compare-and-swap: on the store's etag (`put(..., { ifMatch })`; R2 `onlyIf`),
and under a shared storage mutation lock in the process. Upload commits, project creation,
trash changes and purge share that lock, so concurrent requests cannot bypass quotas or
race garbage collection. The filesystem store requires one process with exclusive volume access.

`purge(env)` deletes projects that spent `TRASH_DAYS` in the trash, markers that no manifest,
kept version or prefab references and that are older than a day (which is what gives quota back), and up
to 500 expired spent tickets. One run visits at most `PURGE_WALLETS_PER_RUN` wallets, reading one
manifest version at a time, and stores where it stopped; the next run carries on from there and
answers `done: true` once it reached the last wallet and drained expired tickets. At the end
of a sweep it removes blobs older than a day that no wallet owns, including orphans from
older service versions. Shared blobs and retained manifest history remain intact.
The Node service runs the runs back to back every hour. Empty filesystem directories are
removed too. A sweep holds the mutation lock while checking references and deleting bytes.

Node rebuilds global byte and object accounting from storage at startup. Both limits apply
across wallets, including failed-upload ticket files and manifest history; full storage returns
`503 storage-full`, and past 90% a wallet that stores nothing yet gets it too. Tickets also have a separate cap, per wallet (`429 too-many-tickets`) and global (`503 ticket-capacity`), and expired
tickets are reclaimed when admission reaches that cap. Deletion and purge retain room to run
at the logical quota. Filesystem writes keep a 256 MiB free-space reserve. Account for filesystem
block and directory overhead when sizing the volume; logical byte limits are not disk quotas.

## Configuration

`envFromVars(vars, store)` reads these (`process.env`, or Worker vars and secrets):

| Variable | Default | |
|---|---|---|
| `HTTP_SERVER_HOST` | `127.0.0.1` | Node bind address (`--host`) |
| `HTTP_SERVER_PORT` | `8787` | Node listen port (`--port`) |
| `STORAGE_DIR` | required on Node | filesystem store (`--data`) |
| `ALLOWED_ORIGINS` | required | comma-separated exact origins (`--origin` on the dev server) |
| `TICKET_SECRET` | required, 32+ characters | signs upload tickets (the dev server generates one) |
| `BASE_PATH` | none | path prefix the service is mounted under |
| `PUBLIC_URL` | from the request; required when `NODE_ENV=production` | base of upload urls, so they never echo the `Host` header |
| `WKC_METRICS_BEARER_TOKEN` | none: `/metrics` is open; required when `NODE_ENV=production` | bearer token `/metrics` asks for |
| `ETH_RPC_URL` | none | enables smart-contract wallets |
| `MAX_FILE_BYTES` | 52,428,800 (50 MB) | per file |
| `MAX_PROJECT_FILES` | 2,000 | per manifest and per uploads request |
| `MAX_WALLET_BYTES` | 524,288,000 (500 MB) | **the quota**: distinct blobs a wallet uploaded, plus its manifests and their history |
| `MAX_PROJECTS` | 100 | per wallet, trash included |
| `MAX_PREFABS` | 200 | prefabs in a wallet's library |
| `MAX_STORAGE_BYTES` | 5,368,709,120 (5 GiB) | Node global stored object bytes |
| `MAX_STORAGE_OBJECTS` | 100,000 | Node global object count, including manifests and tickets |
| `MAX_SPENT_TICKETS` | 50,000 | global retained spent tickets |
| `MAX_SPENT_TICKETS_PER_WALLET` | 4,000 | retained spent tickets per wallet; past it that wallet's uploads get 429 `too-many-tickets` |
| `STORAGE_WALLETS` | any wallet in development; required in production | comma-separated addresses, or explicit `*` |
| `HISTORY_VERSIONS` | 20 | manifest versions kept per project |
| `REQUESTS_PER_MINUTE` | 1,200 | per wallet, signed requests and uploads together |
| `TRASH_DAYS` | 30 | |
| `MAX_DELEGATION_DAYS` | 31 | longest an ephemeral login key may still be valid for |
| `MAX_WALLET_BLOBS` | 20,000 | distinct blobs per wallet (bounds every listing of its markers) |
| `UPLOADS_PER_WALLET` | 4 | blob uploads per wallet in flight at once |
| `UPLOAD_BYTES_IN_FLIGHT` | 268,435,456 (256 MB) | upload bytes buffered at once, per process (per isolate on Workers) |
| `UPLOAD_TIMEOUT_SECONDS` | 30 | base time an upload body may take |
| `UPLOAD_MIN_BYTES_PER_SECOND` | 65,536 | slowest upload accepted; adds size / rate to the base time |
| `ASSISTANT_REQUESTS_PER_MINUTE` | 60 | per wallet, assistant HTTP routes only |
| `IP_REQUESTS_PER_MINUTE` | 3000 | per client address, all routes and wallets together; needs the address (see `CLIENT_IP_HEADER`) |
| `CLIENT_IP_HEADER` | none | header the reverse proxy writes the client address to, e.g. `x-real-ip`; believed only from a private or loopback peer |
| `PURGE_WALLETS_PER_RUN` | 20 | wallets one purge run visits |
| `ANTHROPIC_OAUTH_SETUP_TOKEN` | none | Node-only Claude setup token; seeds `.auth.json` in a sibling `.assistant` directory unless `--ai-auth` supplies its path |
| `SERVICE_VERSION` | none | the release this build is; `/health` reports it (the image sets it from the `SERVICE_VERSION` build arg) |
| `AI_AUTH_PATH` | none | existing OAuth session file (`--ai-auth`) |
| `AI_MODEL` | `claude-opus-5-5` | assistant model (`--ai-model`), until an admin picks another on [`/admin/`](#operations-dashboard-and-telemetry); the creator's page is never told which |
| `ASSISTANT_WALLETS` | any wallet; **required when `NODE_ENV=production`** and a credential is set | comma-separated wallets that may use the assistant, or `*` for any |
| `ASSISTANT_TURNS_PER_MINUTE` | 30 | assistant turns across all wallets |
| `ASSISTANT_TURNS_PER_DAY` | 100 | assistant turns per wallet per UTC day |
| `ASSISTANT_TURNS_PER_IP_PER_DAY` | 300 | assistant turns per client address per UTC day, whichever wallets sign in from it |
| `ASSISTANT_TURNS_PER_DAY_TOTAL` | 2000 | assistant turns for all wallets together per UTC day |
| `ASSISTANT_TURNS_AT_ONCE` | 2 | assistant turns one wallet may have running at once, across its tabs |
| `ASSISTANT_COMPACT_AT_TOKENS` | 400000 | context size at which the assistant summarizes older messages, also between the tool calls of one turn, keeping the latest 50k tokens verbatim; at least 50000, or `0` to leave it to pi, which waits until the model's window is nearly full (1M tokens for `claude-opus-5-5`; a model whose window is not above this setting plus pi's 16k reserve, such as a 272k one, is left to pi too). At 200k a larger game summarized near the end of its first build and paused 56–76 s; 150k cost a third more (`docs/ASSISTANT-BENCHMARK.md`, "Compaction"). The editor's summary ends with the style last given to `build_models`, when there is one, word for word |
| `ASSISTANT_CACHE_WARMING` | idle | `idle` keeps the prompt cache warm between the creator's messages, for up to 30 minutes after the last one and only while a cold rewrite would cost more than the pings (from about 100k tokens of context); `streaming` only while a turn runs; `off` never. A closed page stops it (`docs/ASSISTANT-BENCHMARK.md`, "Prompt-cache retention") |
| `ASSISTANT_CODE_REVIEW` | `shadow` with `ASSISTANT_SESSION_LOG=1`, otherwise `off` | a second reading of the code a turn wrote, by the conversation's model in one request of its own, from the turn's first clean build with the game stopped after it has written 2,000 characters of scene code (scripts under `src/` outside the runtime modules), game or not: `shadow` runs it and keeps what it found in the session log only, so the service refuses to start with `shadow` and no session log; `on` also hands its findings to the assistant, which applies or skips each through `apply_review`, and can add up to 20 s at a turn's end and one more round; `off` never runs it (`docs/ASSISTANT-BENCHMARK.md`, "The code reviewer") |
| `ASSISTANT_DRAIN_SECONDS` | 600 | on stop, how long running assistant turns may finish (new turns are refused); keep compose's `stop_grace_period` longer |
| `ASSISTANT_DAILY_LIMIT` | 50000 | internal allowance per wallet per UTC day, priced at the model's API rates; usage is not displayed in the editor |
| `ASSISTANT_WEEKLY_LIMIT` | 200000 | the same per week, from Monday 00:00 UTC |
| `AI_IMAGE_AUTH_PATH` | none | ChatGPT (Codex) OAuth session file for the image model behind `make_thumbnail` (`--ai-image-auth`); must be outside `STORAGE_DIR` in production. Unset, the assistant says thumbnails are unavailable |
| `ASSISTANT_IMAGES_PER_DAY` | 10 | thumbnail images per wallet per UTC day, counted in `image-usage/` beside that file |
| `ASSISTANT_UI_STYLES_PER_DAY` | 30 | UI style drawings (`draw_ui_style`, up to 5 for one style, `draw_living_hud`, 3 to 6 for one HUD, and `draw_home_screen`, 3 to 6 for one screen) per wallet per UTC day, counted in `ui-style-usage/` beside that file. 0 leaves the assistant without the tool; it also needs `AI_IMAGE_AUTH_PATH` |
| `ASSISTANT_SOUNDS_PER_DAY` | 30 | sounds (`make_sounds`) per wallet per UTC day, counted in `sound-usage/` beside that file, failed ones included. 0 leaves the assistant without the tool; it also needs `AI_IMAGE_AUTH_PATH` |
| `CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD` | none: `/admin/` answers 404 | set both to serve the [operations dashboard](#operations-dashboard-and-telemetry): the Access team slug and the dashboard application's audience tag |
| `ADMIN_LOCAL` | none | `1` serves `/admin/` without sign-in; only on a loopback `HTTP_SERVER_HOST` outside production |
| `ASSISTANT_SESSION_LOG` | `0` | `1` keeps every assistant session **in plaintext** in `sessions/` beside the credential, readable on [`/admin/`](#recorded-sessions); for development deployments whose users know their sessions are studied |
| `ASSISTANT_SESSION_LOG_DAYS` | 30 | how long a recorded session is kept after its last turn |
| `SEGMENT_WRITE_KEY` | none: no events leave the service | write key of a Segment HTTP API source for the assistant's events; needs the assistant configured |
| `ANALYTICS_USER_SALT` | required with `SEGMENT_WRITE_KEY`, 32+ characters | hashes wallets into the installation's pseudonymous user ids; changing it starts new ids |
| `SEGMENT_ENDPOINT` | `https://api.segment.io/v1/batch` | the batch endpoint, e.g. Segment's EU region |
| `ANALYTICS_HISTORY_URL` | none | https link to the historical reports, shown on the dashboard |

Fixed in code: signed-fetch window 60 seconds, ticket lifetime 15 minutes, JSON body 2 MB, project
name 100 characters, path 512 characters, 3 auth-chain links, 500 spent tickets per purge run.

## Shared worlds

For a creator without a NAME (issue #52, approach 5). The service holds a pool wallet that the
owners of some NAMEs granted world-wide deployment to. It lends a signed-in wallet a zone of one
of those worlds and signs that wallet's deployments there. The browser builds the entity and
uploads it to the Worlds server itself; the service only reads the entity file and decides whether
to sign its id. Code: `src/pool/`; the web side: `packages/web/src/publish/shared.ts`.

| Route (signed, `dcl:editor:projects`) | |
|---|---|
| `GET /pool` | `{ available, worldsContent, zoneSize, maxSceneBytes, lease }` |
| `POST /pool/lease` | `{ lease: { world, zone: { x, y, size }, maxSceneBytes, worldConfiguration, scene } }`, the same one on every call |
| `POST /pool/sign` | `{ entity, bytes }` (the entity file as text, the scene's size) → `{ world, entityId, authChain }` |
| `POST /pool/published` | `{ entityId }` after the upload: 200 once the scene is seen on Worlds, 202 while it is not yet |
| `DELETE /pool/scene` | undeploys the wallet's scene and gives the zone back |

Before signing, the entity must be a v3 scene of the lent world, at most 5 minutes old, with every
parcel inside the zone, pointers equal to its parcels, the `worldConfiguration` the NAME's own
scenes carry (world settings are shared by every scene in a world), and nothing standing on its
parcels that is not this wallet's. Once it lands, the scene is checked against the size the
browser declared: larger than `POOL_MAX_SCENE_BYTES`, or than declared, and it is undeployed and
the wallet blocked. A scene moved within the zone replaces the earlier one.

What bounds it, measured against production in issue #52:

- **Storage is the owner's**: every NAME of one owner shares `(NAMEs + LAND + MANA/2000) × 100 MiB`.
  A lease is refused while the owner has less free than `POOL_MAX_SCENE_BYTES`; a signature, while
  the declared size does not fit (the scene it replaces is credited, as Worlds does). A NAME the
  Worlds whitelist exempts (`config.decentraland.org/worlds-whitelist.json`: a fixed per-scene cap,
  no shared total) goes in `POOL_WHITELISTED` — the pool then does not gate on the owner's free
  space (it would otherwise self-limit to the on-chain allowance, which the exemption makes moot).
  Confirmed against production: a whitelisted world took 100+ scenes past the owner's allowance, so
  there `leasesPerName × POOL_MAX_SCENE_BYTES` is the only total bound.
- **One deployer**: every guest deploys as the pool wallet, and Worlds holds at most 10 pending
  uploads per deployer, so at most `POOL_PENDING_DEPLOYS` wallets have an upload waiting at once.
- **100 scenes per world**: bevy-explorer loads only the first page of `/scenes`. Zones go out from
  the far corner, oldest first, which is the page it reads.
- **Bots**: wallets are free, so new leases are capped per client address and for the whole pool
  each hour; a lease that never got a scene goes back after `POOL_IDLE_LEASE_HOURS`; signatures are
  capped per wallet a minute and a day; `POOL_WALLETS` and `POOL_BLOCKED_WALLETS` admit and refuse.
  The per-wallet and per-address counters are in memory and restart with the process.

A returned zone is lent again only once every signature given for it has expired, about 11 minutes
after the last one; until then the pool keeps checking what lands there. The first start after an update
from a version without zone sizes writes `POOL_ZONE_SIZE` onto existing leases, so don't change it then.

State (leases, scenes, signatures that can still be used, blocked wallets) is a JSON file in `POOL_STATE_DIR`: Worlds names the pool
wallet as the deployer of every guest scene, so this file is the only record of whose each one is.
`/admin/` shows the pool: each NAME's leases and owner storage, every lease, and blocked wallets.

| Variable | Default | |
|---|---|---|
| `POOL_NAMES` | none: shared worlds are off | comma-separated NAMEs whose owners granted the pool wallet deployment |
| `POOL_SIGNER_KEY` / `POOL_SIGNER_KEY_FILE` | one required with `POOL_NAMES` | the signer key as inline JSON `{ address, privateKey, publicKey }` (fits an `env_file`/`.env` deploy), or a path to that JSON (mode 0600, outside `STORAGE_DIR`) |
| `POOL_STATE_DIR` | `STORAGE_DIR/../.pool` | where `pool.json` lives |
| `POOL_WALLETS` | any wallet in development; required in production | comma-separated addresses, or explicit `*` |
| `POOL_WHITELISTED` | none | NAMEs (a subset of `POOL_NAMES`) the Worlds whitelist exempts from the owner's allowance; the pool skips the free-space gate for them |
| `POOL_BLOCKED_WALLETS` | none | comma-separated addresses refused on top of those the pool blocked |
| `POOL_WORLDS_SERVER` | `https://worlds-content-server.decentraland.org` | must be the one the editor's host deploys to |
| `CLIENT_IP_HEADER` | none; required in production with the pool | the header the proxy puts the client address in (`x-real-ip` behind the nginx template) |
| `POOL_ZONE_SIZE` | 10 | parcels per side of a guest's zone, at most 50 |
| `POOL_KEEP_CLEAR` | 30 | no zone within this many parcels of 0,0, where the NAME's own scenes are |
| `POOL_LEASES_PER_NAME` | 100 | |
| `POOL_MAX_SCENE_BYTES` | 52428800 | per guest scene; keep well under ~200 MB — a single request above that is cut by Cloudflare (413) before reaching Worlds |
| `POOL_SIGNS_PER_MINUTE`, `POOL_SIGNS_PER_DAY` | 4, 60 | per wallet |
| `POOL_LEASES_PER_ADDRESS_PER_DAY` | 3 | new leases per client address |
| `POOL_LEASES_PER_ADDRESS` | 10 | leases one client address may hold at a time; raise it when many creators share an address |
| `POOL_LEASES_PER_HOUR` | 60 | new leases for the whole pool |
| `POOL_PENDING_DEPLOYS`, `POOL_PENDING_SECONDS` | 8, 120 | wallets with an upload waiting, and how long one waits |
| `POOL_IDLE_LEASE_HOURS` | 24 | |
| `POOL_REQUESTS_PER_MINUTE` | 30 | all `/pool` requests per wallet |

To add a NAME: its owner adds the pool wallet to the world's deployment list (world-wide, not
per parcel), then the NAME goes in `POOL_NAMES`. The log warns at startup for a NAME that has not.

## Operations dashboard and telemetry

`<BASE_PATH>/admin/` is a page for operators, styled with the editor's design tokens.
It shows:

- connected assistant sessions and running turns (opaque server ids, model, start, elapsed);
- prompts, tokens and estimated API cost since the service started;
- the Claude plan's session (5-hour) and weekly usage of the account in use, when available;
- the model every turn runs on, with a control to switch it;
- the Claude and Codex accounts turns go to, each with its state and Claude's plan usage, in the order each
  provider tries them, with controls to add, remove and reorder them;
- a per-wallet table (prompts, tokens, cost, the service's own daily and weekly allowance used,
  last activity), most tokens first;
- outcomes, refusals, and how event delivery is doing.

Wallets appear only on this signed-in page, never in events. It polls
`<BASE_PATH>/admin/api/status` every 5 seconds while visible. When a poll fails or the sign-in
expires it says so and keeps the last counters; it never shows zeros it did not read. Its only
controls switch the model and add, remove and reorder accounts.

**The model** (`createPiFactory` in `src/ai/pi.ts`). Every turn runs on one model, `AI_MODEL` until an
admin picks another under *Model*; the pick is kept in `<assistant dir>/model.json` and outlives a
restart, and choosing again what `AI_MODEL` names is the way back. Only a model whose provider has a
signed-in account can be picked. The creator's page is told only that an assistant is there (one
provider, model `default`); the service resolves each turn to the model in use, so a switch reaches every
conversation on its next turn, which carries what it remembers so far over to the new model (pi drops
the old model's reasoning blocks). The model a turn ran on is recorded server-side only: in the
`assistant turn=… model=…` log line, the session log's `model` and `responseModel`, and the
`turn_finished` event. Image generation is apart (`AI_IMAGE_AUTH_PATH`) and does not follow this.

**Accounts** (`src/ai/accounts.ts`). Each provider's configured credential (`ANTHROPIC_OAUTH_SETUP_TOKEN`,
or that provider's entry of the `AI_AUTH_PATH` file) is its first account. To add a Claude account, run
`claude setup-token` signed in to it and paste the token; for a Codex account, run
`node packages/service/scripts/assistant-login.ts --provider codex --auth codex.json` signed in to it and paste
that file (its `openai-codex` entry alone works too). Each added account is a 0600 file in
`<assistant dir>/claude-accounts/` (named before Codex joined), beside the credential and outside
`STORAGE_DIR`; the dashboard shows only its last four characters and never sends a token back. Up to 20
accounts. Removing one takes effect from the next model request; a request already sent with it finishes.
↑ and ↓ order each provider's accounts (kept in `order.json` there); the next request goes to the first
ready one in the new order, even if that costs the account in use its prompt cache.

pi reads the provider's credential before every model request from one store that hands out the account
in use. A turn stays on one account (its prompt cache keeps paying off) until Claude answers 429:
a plan limit (`anthropic-ratelimit-unified-status: rejected`, or a window at 100%) parks the account
until its reset time, a burst for `retry-after` or a minute. Codex sends no such headers, so a Codex 429
parks its account for `retry-after` or a minute, and the next one takes over. pi then retries the request (3 times,
from 2 seconds) and the retry reads the next ready account, so a running turn carries on. Each turn's
requests, and each model writer's, run in their own async context, so a response is credited to the account that request was given
even while other turns switch accounts. A token
Claude refuses (401) is skipped until it answers again or the service restarts; a refused request (403) rests
the account for five minutes. When every
account is limited the turn stops at once with "Try again after <first reset>". Limits are in memory:
after a restart the first request to a still-limited account finds out again.

Account writes need the Access sign-in, a same-origin `Origin` (and `Sec-Fetch-Site` when sent),
a JSON body of at most 24 KB (a Codex login is two JWTs) with a `Content-Length`, and at most 20 changes a
minute; the log names the admin and the account or model, never the token. A pasted token is checked by the first reply it serves.

**Live state is in memory** (`src/ai/operations.ts`): a restart clears it and changes "Service
started". History lives only in the events below; the live count is never derived from them, and a
`turn_started` with no `turn_finished` (a crash) is incomplete data.

**Sign-in** is Cloudflare Access, as in the wearable validator (`src/admin/access.ts`): the service
checks the Access JWT's RS256 signature against the team's cached keys (refreshed at most once a
minute for an unknown key, 5 s timeout), its issuer, expiry and audience. The application's Access policy is the admin
list; the service keeps no copy of it. The token comes from Cloudflare's `cf-access-jwt-assertion` header, or the
`CF_Authorization` cookie when a request reaches the origin directly. Anything else is 401; keys that
cannot be fetched are 503. Creator routes keep wallet signatures. Admin responses are `no-store`
with a strict CSP.

Setting it up:

1. Zero Trust → Access → Applications → Add → Self-hosted, in the same team and sign-in provider
   as the wearable validator. Domain: the service host, path `<BASE_PATH>/admin`.
2. Policy: Allow, include emails ending in `@dclregenesislabs.xyz`. Settings → Cookies → SameSite **Lax**.
3. Copy the application's **AUD tag** to `CF_ACCESS_AUD`, the team slug (before
   `.cloudflareaccess.com`) to `CF_ACCESS_TEAM_DOMAIN`.
   Restart. `curl <service>/admin/api/status` from outside should now answer 401.

**Events** go from the backend to the operator's own Segment source; nothing runs in the browser
and there is no session recording. Create a Segment **HTTP API** source for the service, set
`SEGMENT_WRITE_KEY` and `ANALYTICS_USER_SALT` (e.g. `openssl rand -hex 32`, kept for good), and
connect the source to the team's destination. Reports and retention are the destination's: check its
retention plan before promising a period (Mixpanel was discussed but is neither chosen nor configured).

Every event is `Assistant Operation` with an `action` and flat properties, typed in
`packages/contract/src/analytics.ts`; those types are the allowlist.

| `action` | Properties |
|---|---|
| `turn_started` | `turn_id`, `session_id` |
| `turn_finished` | `turn_id`, `session_id`, `model` (as the provider answered), `outcome` (`completed`, `failed`, `cancelled`, `disconnected`, `timed_out`), `duration_ms`, `tool_calls`, `failed_tool_calls`, `builds`, `failed_builds`, `model_calls`, `input_tokens`, `output_tokens`, `cache_read_tokens`, `cache_write_tokens`, `usage_complete`, `estimated_api_cost_usd` |
| `turn_rejected` | `reason` (`invalid`, `busy`, `limited`, `allowance`, `unavailable`) |
| `image_generated` | `ok` (thumbnails; separate from turn tokens) |
| `sound_generated` | `ok`, `kind` (`effect`, `ambience`, `music`, `voice`), `seconds` (of audio asked for), `duration_ms` (what the sound model took) |
| `capacity_snapshot` | every 5 minutes: `sessions`, `running_turns`, `quota_state` (`disabled`, `unavailable`, `ok`), `quota_five_hour_percent`, `quota_seven_day_percent`, `media_quota_week_percent` (the ChatGPT plan images and sounds run on) |

- `outcome: completed` means the assistant finished; whether its tools and builds worked is in the
  tool counts.
- Tokens are the provider's own counts, including compaction calls, and are never recounted when a
  conversation is restored. `model_calls` counts the agent's replies and its compaction summaries.
  `usage_complete: false` means a call ended without usage, so the counts are a floor.
- `estimated_api_cost_usd` is priced at public API rates. It is not the subscription's bill.
- `userId` is an HMAC of the wallet with `ANALYTICS_USER_SALT`: pseudonymous and only comparable
  within this installation. Snapshots use `anonymousId: dcl-editor-service`.
- Never sent: prompts, replies, file names or contents, screenshots, images, tool arguments or
  results, error text, credentials, wallets, emails or IP addresses.

Events wait in `<assistant dir>/analytics/queue.json`: on the persistent volume beside the
credential, outside `STORAGE_DIR`. At most 2,000 are kept (oldest dropped first). Batches of 100
go every 10 seconds; network errors, 408, 429 and 5xx are retried with backoff up to 5 minutes, and
other refusals are dropped. Each event keeps its `messageId` across retries, so Segment discards
duplicates. Delivery never holds up a turn, and the dashboard shows the queue size, deliveries,
failed attempts and dropped events. The queue is only for delivery, not a local analytics store.
Saved conversation memory (`.assistant/memory`, encrypted with the browser's key) is separate and
never sent.

**Claude plan usage** comes from the headers Claude puts on every subscription reply,
`anthropic-ratelimit-unified-5h-utilization` (the session) and `-7d-utilization` (the week), with
their reset times; Claude Code's `/usage` reads the same. A pi extension hands each reply's status
and headers to the account that served it (`src/ai/accounts.ts`, `src/ai/quota.ts`): no extra request, and it works with a `claude setup-token`,
whose token Claude refuses on the `/api/oauth/usage` endpoint (403). The reading covers everything
signed in to that Claude account, appears with the first reply after a restart, and is marked out of
date after 30 minutes without one.

The per-user "Session" column and "≈ N% of a session each" are estimates. Between readings in the
same 5-hour window, the service relates how far the reading rose to how much it spent itself (API-rate
cost, which weighs input, output and cache like the limits do). It applies that ratio once at least $1
of spend backs it. Other use of the same Claude account inflates the estimate. Nothing estimates a
percentage without a real plan reading.

Local check without Cloudflare: start the dev server with `ADMIN_LOCAL=1` on `127.0.0.1` and open
`http://127.0.0.1:8787/admin/`.

### Recorded sessions

With `ASSISTANT_SESSION_LOG=1` the service records each conversation, so a run can be studied after the
fact: what the model was sent, what it thought, every tool call, and what each step cost and took. The
encrypted memory (`memory/`) cannot do that: only the creator's browser holds its key. The record is plaintext,
so it is for development deployments; the service warns at startup while it is on.

```
sessions/<wallet>/<conversation>/turns.jsonl    one line per turn: prompt, outcome, the limit it reached if any
                                                (`limit`: reading, time or review; with outcome completed the turn
                                                closed with the assistant's reply), tokens and cost, when the
                                                creator got the reply's first text (firstTextMs), and per
                                                tool step the model's think time, the tool's time, ok, size,
                                                and what it counted against the turn's reading limit; a
                                                compaction is a step with tool "compaction", its time, the
                                                summary's size and the context tokens before and after. A
                                                step that waited behind other calls has waitMs, which its
                                                think time leaves out: thinking ends when the call is made,
                                                not when the page takes it. One the code review made has
                                                by: reviewer for its reads, apply for an edit apply_review
                                                sent. `window` says how the editor's window drew while a
                                                tool of 500 ms or more ran: visibility, focus, frames and
                                                the longest gap between them. A window covered by another
                                                slows the engine, so read a slow step with it. The turn's
                                                log line adds up the time under 10 frames a second as
                                                window_slow_ms. `review` is the turn's code review
                                                (docs/ASSISTANT-BENCHMARK.md, "The code reviewer").
                                                `timing` splits the turn by phase (turn-timing.ts): each
                                                coordinator call's phase, time and tokens, the first clean
                                                build, the art and module waits, and the checks. The
                                                benchmark sanitizer drops it, so it lives only in
                                                unsanitized recordings
sessions/<wallet>/<conversation>/session.jsonl  the pi session entries after the latest turn: system prompt,
                                                messages with reasoning, tool calls and results, usage per call
```

`<conversation>` is the browser's memory id, so it matches the creator's chat; a chat without one gets a
random id per agent. Writes stop at 4 GB in total, and past a tenth of
that a wallet's oldest conversations go first; a transcript over 64 MB is not rewritten.

The dashboard lists the 200 most recent under "Recorded sessions", refreshed every 30 seconds:

- `GET /admin/api/sessions`: `{ enabled, sessions: [{ wallet, conversation, projectId, updatedAt, turns,
  firstPrompt, outcomes, steps, tokens, cost, transcriptBytes }] }`
- `GET /admin/api/sessions/<wallet>/<conversation>`: `{ turns }`, the lines of `turns.jsonl`
- `GET /admin/api/sessions/<wallet>/<conversation>/session.jsonl`: the transcript, as a download; each
  download is logged with the admin's name

While recording, the turn's `done` event also carries `usage` (`input`, `output`, `cacheRead`, `cacheWrite`,
`cost`, `calls`), so a capture of the assistant socket has the cost of each turn. Without the log, the
browser is never told what a turn cost.

## For tests

`src/testing/wallet.ts` (`@dcl-editor/service/testing`): `createTestWallet({ origin, fetch?, now?,
owner?, validMinutes? })` makes a random account and an ephemeral key with `@dcl/crypto` and
answers `{ address, headers(method, url, overrides?), signedFetch(url, init?), anotherDevice() }`.
`signedFetch` has the host's shape; pass `fetch: (request) => handle(request, env)` to call the
handler without a server.

`src/testing/components.ts` starts the real component lifecycle on an ephemeral
port with an injected memory store and optional agent factory. Integration tests
cover signed uploads/downloads, CORS, health probes, metrics and shutdown during an
outstanding browser tool call.

## Container deployment

Build the image from the **repository root**. The service needs the shared contract,
the kit's course and stroke samplers for game plan validation, the mobile preview and the root lockfile.

```bash
docker build -f packages/service/Dockerfile -t dcl-editor-service:local .
node packages/service/scripts/docker-smoke.mjs
```

The image installs the exact mobile runtime npm version through the private hosting
adapter, verifies its artifact manifest and prepares the editor transport during the build.
It needs no Godot source checkout or source credential.

The image uses Node 24, production service dependencies, the non-root `node` user
(UID 1000), Tini, and a readiness healthcheck. The smoke script uses temporary
storage and synthetic configuration to test signed uploads/downloads, persistence
across restart, and clean shutdown. It removes its own container and volume.

For deployment, configure these values in `packages/service/.env` or inject them
through your secret manager. Use your real HTTPS origins (`ALLOWED_ORIGINS` is the page
that hosts the editor):

```dotenv
ALLOWED_ORIGINS=https://editor.example
PUBLIC_URL=https://service.example
TICKET_SECRET=<a random secret of at least 32 characters>
WKC_METRICS_BEARER_TOKEN=<a separate random metrics secret>
STORAGE_WALLETS=<your wallet address>
# only to offer the assistant; without a credential it answers 503 and the editor hides it
# ANTHROPIC_OAUTH_SETUP_TOKEN=<the output of claude setup-token>
# ASSISTANT_WALLETS=<your wallet address>
```

The image sets `NODE_ENV=production`, which makes the service refuse to start without
`PUBLIC_URL` (HTTPS, matching `BASE_PATH`), `WKC_METRICS_BEARER_TOKEN`, `STORAGE_WALLETS`,
HTTPS `ALLOWED_ORIGINS`, and, once a credential is set, `ASSISTANT_WALLETS`. Running Node
yourself, set `NODE_ENV=production` too, or none of those checks apply.

Then start the included Compose service:

```bash
docker compose -f packages/service/compose.yaml up --build -d
curl --fail http://127.0.0.1:8787/health/ready
docker compose -f packages/service/compose.yaml logs -f
```

Compose binds to localhost and keeps data in the named `editor-data` volume.
It runs with a read-only root filesystem, dropped capabilities, no privilege escalation,
a 2.5 GiB memory limit, two CPUs, 128 processes and bounded container logs. Only `/data`
and a 64 MiB temporary filesystem are writable. These limits contain resource abuse;
monitor rejected requests, free disk space and restarts.
Stop it with `docker compose -f packages/service/compose.yaml down`; omitting
`--volumes` preserves projects and OAuth sessions. For running Node directly,
also set `STORAGE_DIR` to an absolute writable directory or pass `--data`.

For Decentraland's deployed environments, publish this image to the chosen service
registry and configure the service with:

- One replica and a persistent writable volume at `/data`, owned by UID 1000.
  Filesystem locks, upload rate limits, connection tickets and running conversations are
  currently process-local. Use a stop-before-start rollout when sharing this volume.
- Port `8787`; `/health/ready` for readiness and `/health/live` for liveness.
- Inject `ALLOWED_ORIGINS`, `PUBLIC_URL`, a stable `TICKET_SECRET`, `WKC_METRICS_BEARER_TOKEN`
  and `STORAGE_WALLETS` from the deployment's configuration/secrets.
- The assistant is off until `ANTHROPIC_OAUTH_SETUP_TOKEN` (or `AI_AUTH_PATH`) is injected.
  The default OAuth file lives at `/data/.assistant/.auth.json`, outside project data;
  kept conversations, encrypted with keys only the creators' browsers hold, in `/data/.assistant/memory`;
  Claude accounts added from the dashboard in `/data/.assistant/claude-accounts`.
  Back up `/data/projects` separately from credentials. Production rejects an explicit
  `AI_AUTH_PATH` inside `STORAGE_DIR`. With a credential, set `ASSISTANT_WALLETS`: the service
  refuses to start in production without it, because every turn spends the operator's Claude accounts.
- Set `CLIENT_IP_HEADER` to the header your ingress writes the client address to (Compose sets
  `x-real-ip`, which the included Nginx files send), or per-address limits stay off.
- An HTTPS ingress that preserves paths and supports WebSocket upgrades.
  Set `PUBLIC_URL` to the external service URL (including `BASE_PATH`, if any)
  so upload URLs use HTTPS. Allow idle WebSocket connections for 15 minutes and
  give the container 30 seconds to shut down.
- Point the web host's `services.projects` at that same external URL.

On a droplet, expose only HTTPS and SSH through the firewall; keep `8787` on loopback.
The [Nginx example](nginx.conf.example) supplies TLS termination, request and connection
limits, upload bounds, and WebSocket forwarding. Replace its hostname and certificate
paths, verify with `nginx -t`, then check readiness through HTTPS. Keep `/metrics`
private and use its bearer token when collecting metrics locally.

`service-image.yml` builds and smoke-tests the image in CI. Registry publishing
and dev/prd rollout still require the service's registry name and infrastructure
registration; they are not wired to the desktop release workflow.

## Cloudflare deployment

**Experimental only; do not deploy publicly.** Distributed quotas, locks and safe shared-blob
garbage collection require a coordinator that this adapter does not implement. The production
security guarantees above apply to the single-process Node service.
The adapter rejects non-loopback URLs and requires `LOCAL_WORKER_EMULATION=true`
for local experiments; the example configuration cannot serve production traffic.

The Worker was run locally with `wrangler dev` (wrangler 4.147, miniflare's local
R2), outside this repository:

```bash
npm i --prefix <tools> wrangler
cp packages/service/wrangler.example.toml <dir>/wrangler.toml   # set `main` to this package's src/worker.ts
<tools>/node_modules/.bin/wrangler dev --config <dir>/wrangler.toml --port 8797 \
  --persist-to <dir>/state --test-scheduled \
  --var TICKET_SECRET:$(openssl rand -hex 24) --var ALLOWED_ORIGINS:http://localhost:5230 --var LOCAL_WORKER_EMULATION:true
node packages/service/scripts/session.ts --url http://127.0.0.1:8797 --origin http://localhost:5230
curl 'http://127.0.0.1:8797/__scheduled?cron=*/10+*+*+*+*'                 # one purge run
```

What that showed: `@dcl/crypto` (through `eth-connect`) bundles and runs on workerd with
`nodejs_compat`; R2 honours `onlyIf` as `If-None-Match: *` (create only) and as `etagMatches`
(both answer `null` when they do not hold); `list` with `delimiter`, `startAfter`, `limit` and
`include: ['customMetadata']` behaves as `scan` expects; with the in-process lock removed, three
concurrent creates and two concurrent saves on one version each let exactly one through; a 50 MB
upload passes. Local R2 is an emulation and `wrangler dev` does not enforce the deployed memory or
CPU limits, so the last point still has to be checked on the account.

### Requirements before a future Worker deployment

First implement shared admission control, quotas, locks and garbage collection
coordination. The following infrastructure checks do not replace that work.

- **Bucket.** Create the R2 bucket and bind it as `BUCKET`. Keep it private: no `r2.dev` public
  url and no custom domain on the bucket. Every read goes through the Worker's checks.
- **Secrets and vars.** `wrangler secret put TICKET_SECRET` (32+ random characters; rotating it
  voids the tickets out, nothing else). `ALLOWED_ORIGINS` lists the exact editor origins
  (`https://decentraland.org`, `https://decentraland.zone`, …), never a wildcard. Set
  `UPLOAD_BYTES_IN_FLIGHT` to what one isolate can hold (an isolate has 128 MB; `67108864` leaves
  room for one 50 MB upload) and confirm the plan's request body limit is above `MAX_FILE_BYTES`.
  `ETH_RPC_URL` only once smart-contract wallets have been tried.
- **Login key lifetime.** `MAX_DELEGATION_DAYS` (31) assumes the Decentraland login issues keys
  for about 30 days (the auth-server sign-in in `@dcl/linker-dapp` defaults to 30 days; the old
  web explorer used 7 days for wallets); that was not checked against a real identity. Decode the `Expiration:` of a
  fresh `auth.decentraland.org` identity first: if it is longer, raise the limit, or every save
  answers `401 delegation-too-long`.
- **Route.** Serve it from its own hostname (or a `BASE_PATH` that the route does not rewrite:
  signatures cover the path). Set `PUBLIC_URL` when the Worker's own url is not what clients
  reach, and point the web host's `services.projects` there.
- **Rate limits.** The in-code limiter, upload gate and locks hold per isolate only. Put a
  Cloudflare rate-limiting rule (or the Workers rate-limit binding) in front: per IP on
  `/projects*`, `/blobs/*` and `/assistant/*`, which also covers unsigned traffic.
- **Locks.** Manifest saves, deletes and restores do not need a Durable Object: each is a
  conditional write on the manifest's etag, so a racing save gets `409 stale`. What R2 alone
  does not serialize across isolates is the quota check at upload (`MAX_WALLET_BYTES`,
  `MAX_WALLET_BLOBS`), which can be overrun by the uploads racing it, and the per-wallet upload
  cap. If that matters, move `storeBlob`'s check behind a Durable Object keyed by wallet.
- **Cron.** Each trigger is one bounded purge run; schedule it often enough to cover every
  wallet within a day (`*/10 * * * *` with 20 wallets per run covers ~2,900 wallets a day).
  Watch the run's subrequests (R2 calls) against the plan's limit and lower
  `PURGE_WALLETS_PER_RUN` if a run nears it.
- **Assistant.** Not served by the Worker (`503 assistant-unavailable`); it is Node only.
- **After deploying:** run `scripts/session.ts --url <worker url> --origin <an allowed origin>`
  and trigger one scheduled run from the dashboard.

## Not done

- The Worker has run only under `wrangler dev`. Smart-contract wallets have never been verified.
- `blobs/<hash>` bytes are never deleted: purge removes projects and per-wallet markers only.
  Sweeping bytes needs a guard against a wallet re-uploading the same hash while it runs.
- The rate limits, the upload gate and the locks live in one process (one isolate on Workers):
  see the deployment checklist.
- A signed request can be replayed for 60 seconds by whoever sees its headers, and the signature does not
  cover the body. TLS is the protection.
- Any key pair is a wallet, a guest's included, so the quota is per wallet, not per person.
- No route reads or restores an old version; `history/` is kept for that.
- One purge run still reads every kept version of each wallet it visits (at most
  `MAX_PROJECTS` × (`HISTORY_VERSIONS` + 1) manifests), one at a time.
- A file that left the current manifest answers 404, so a device mid-download reads the manifest again.
- No range requests, no multipart uploads, no accounts or sharing between wallets.
