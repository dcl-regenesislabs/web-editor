# Editor host contract v1 (bevy-web <-> editor package)

v0 is implemented in dcl-one's explorer (rendering/bevy-explorer/source/react-web/src/features/editorHost/host/host.ts, and its copy in apps/ui3/src/play) and here (packages/ui/src/engine/hosted.ts, packages/web/README.md). v1 = v0 plus the following. Both sides implement exactly this; deviations must be reported loudly.

## Entering and leaving
- The editor is AVAILABLE when the page is on an allowed host and an editor package source exists (loopback: `<PAGE_DIR>editor/`; decentraland.zone: the pinned CDN package, currently none). Availability never downloads anything.
- The editor OPENS (host object published, script tag added) when the player clicks a Create entry point in the HUD (menu top bar item + sidebar rail icon), or automatically once in-world when the entry url has `?editor`. `?editor=<projectId>` asks the editor to open that project directly (host passes it as `host.openProject`).
- Re-entering after exit(): bevy-web calls `window.__dclEditor.mount()` (the module script only runs once per page).
- exit(): unmount, kill the editor scene, clear the inspection pin (`/set_scene` with no argument), restore the clock the player had, restore the HUD, travel back.

## New members on window.__dclEditorHost (version: 1)
```ts
interface DclEditorHostV1 extends DclEditorHostV0 {
  version: 1
  /** project id from `?editor=<id>`, or null */
  openProject: string | null
  services: {
    /** base url (no trailing slash) of the private project-storage service; null = sync unavailable */
    projects: string | null
    /** base url of the Worlds content server deployments go to */
    worldsContent: string
  }
  /** fetch `url` (must start with services.projects) signed as the signed-in wallet (Decentraland signed fetch, ADR-44 headers:
   *  x-identity-auth-chain-<n>, x-identity-timestamp, x-identity-metadata). The HOST fixes the metadata:
   *  { intent: 'dcl:editor:projects', signer: 'dcl:editor', origin: location.origin }. The editor cannot change it.
   *  Rejects with Error('not-signed-in') with no sign-in, Error('not-allowed') for any other url. */
  signedFetch(url: string, init?: { method?: string; headers?: Record<string, string>; body?: BodyInit | null }): Promise<Response>
  /** Sign a Worlds deployment. The HOST shows its own confirmation dialog (world name, title, file count, size) and only then
   *  signs `entityId` with the wallet's identity. Resolves with the auth chain to send with the deployment.
   *  Rejects with Error('cancelled') when declined, Error('not-signed-in') with no sign-in. */
  signDeployment(request: { world: string; entityId: string; title: string; fileCount: number; bytes: number }): Promise<Array<{ type: string; payload: string; signature: string }>>
}
```
Rules:
- The host API never hands the identity (the ephemeral key) to the editor, and the editor package by policy never reads localStorage identity entries or signs. This is policy, not isolation: `editor.js` runs in the page's realm and is trusted like the HUD bundle, enforced by the pinned version, SRI and review.
- Signing code must not grow the normal HUD bundle: it loads only when the editor opens (no dynamic import(); a separate same-origin script built by react-web and added with a script tag is fine).
- Signed payload for signedFetch (ADR-44): `${method}:${path}:${timestamp}:${metadataJson}` lowercased, where timestamp is ms since epoch as a string. `path` is the pathname plus the query (`search`) for `services.projects`, and the pathname only (no query) for `services.signed` (v1.2).

## v1.2 (still `version: 1`, additive)
```ts
services.signed?: { worldsContent: string; commsGatekeeper: string; storage: string; creatorsData: string; multiplayer: string }
signedFetch(url, init?: { method?; headers?; body?; metadata?: Record<string, unknown>; signal?: AbortSignal }): Promise<Response>
```
- `services.signed` is present only when `services.worldsContent` is exactly `https://worlds-content-server.decentraland.zone` or `.org` (trailing slash ignored): that environment's `https://comms-gatekeeper.decentraland.<tld>`, `https://storage.decentraland.<tld>`, `https://multiplayer-server.decentraland.<tld>`, and always `https://creators-data.decentraland.org/v2`. Absent for loopback or overridden Worlds servers. Its presence is the capability flag.
- `services.projects` urls: unchanged (fixed editor metadata, pathname + query signed, `init.metadata` ignored).
- `services.signed` urls (same under-the-base check as projects; userinfo, other ports and other hosts are refused): metadata = `JSON.stringify(init.metadata ?? {})`, pathname only signed. Refused with `not-allowed` when, after lowercasing the metadata JSON as the payload is signed, `signer === 'dcl:editor'` or `intent` starts with `dcl:editor:`.
- Methods: worldsContent GET/PUT/DELETE; commsGatekeeper and storage GET/POST/PUT/DELETE; creatorsData POST; multiplayer GET of `/logs` only. Anything else: `not-allowed`.
- `DELETE {worldsContent}/world/<name>/scenes/<coord>` (undeploy one scene) and `DELETE {worldsContent}/entities/<name>` (undeploy the whole world; case and a trailing slash ignored on both) ask the player in the page first (world, parcel or "All scenes", server, wallet) and reject `cancelled` when declined. Aborting `signal` while the dialog is open closes it and rejects with the abort reason; nothing is signed.
- Header allow-list: `accept`, `content-type`, `if-match`, `if-none-match`, `x-confirm-delete-all`. `body` (string, FormData, Blob) passes through untouched (no content-type added); `signal` is forwarded to fetch.
- No sign-in: `not-signed-in`, as before. A guest is a thirdweb account like an email sign-in, so the host signs for it like any other since dcl-one#5291; older hosts reject it with `not-signed-in`.

## Viewport activity (still `version: 1`, additive)

`setViewportActive?(active: boolean, backgroundFrames?: boolean): void` normally caps the engine at
5 FPS when another preview covers the editor viewport or the tab is hidden. Restoring
activity uses the current graphics setting. The editor restores activity when the preview
closes or pops out, and the host restores it on exit.

While an Assistant tool needs the engine, the editor passes `(true, true)`. If the tab is
hidden or becomes hidden, the host advances pending frames at up to 10 FPS, respecting
lower graphics settings. Visible tabs continue to use the configured frame rate.
Omitting the second argument disables this behavior. The last tool to finish or abort
restores the current preview setting. Older hosts can ignore the extra argument.

## v1.4: analytics (still `version: 1`, additive)

`track?(event: string, properties?: Record<string, unknown>): void` sends one event through the
explorer's Segment pipeline, which adds its common fields (`session_id`, `dcl_eth_address`, `realm`, …)
and holds events until the terms are accepted. The editor sends only `Creator Action`, with flat
properties (`packages/ui/src/analytics.ts`). Older hosts can omit it: the editor then sends the same
event as `engineConsole('/track <base64 of a UTF-8 JSON [{ event, properties, timestamp }]>')`.

## v1.5: features (still `version: 1`, additive)

`features?: { advanced?: boolean }` is what the entry url's `editor-features` turned on. It is a
comma list, read from the ENTRY url (the engine's url sync keeps it, so a reload has it too):

| `editor-features` | Host | Editor |
|---|---|---|
| `experimental` | A released page (`decentraland.zone`, `decentraland.org`) offers Create only with it; loopback always does | — |
| `advanced` | passes `features.advanced: true` | shows the Advanced button. Without it the web editor is entry mode only: a remembered pick and the reveals that switch to the whole editor (a prefab, an asset review, a rename, inspecting while playing) do nothing, and without an assistant it says so instead of opening the whole editor |

The flag hides the editor; it is not a boundary. Anything behind it must be safe for whoever types
it. A host without the field offers no advanced. Share
links carry `editor-features` from the page they were made on, so the link opens where it was made.

## Share links (no host change)

A link to copy a project another account shared is `?editor=copy-<token>` (the token is 32
characters, `[a-z2-7]`). It fits the host's project id check, so the host passes it as
`openProject` like any other; the editor recognises the shape (`packages/web/src/shell/share.ts`),
saves the shared project as a new one of the signed-in wallet and opens it. No project the store
makes has that shape: its ids end in a 4-character tail. The host keeps `?editor=` in the url, so
a reload opens the same link again: the editor then opens the copy it made from that token.

## The project-storage service (packages/service)
- Rejects any request whose metadata has `signer === 'decentraland-kernel-scene'` (or a sceneId), or whose `intent !== 'dcl:editor:projects'`; timestamp window 5 minutes; Origin allowlist.
- API (all under the base url, all signed, wallet = the auth chain's owner, lowercased):
  - `GET /projects` -> `{ projects: [{ id, name, version, updatedAt, bytes, deletedAt? }] }`
  - `GET /projects/:id/manifest` -> `{ id, name, version, updatedAt, files: { [path]: { hash, size } } }` (404 when none)
  - `POST /projects/:id/uploads` `{ files: [{ hash, size }] }` -> `{ uploads: [{ hash, url, method: 'PUT', headers }] }` only for blobs this wallet has not stored
  - PUT each blob to its url (the service or the bucket verifies the bytes match the hash)
  - `PUT /projects/:id/manifest` `{ name, files, baseVersion }` with `baseVersion: null` to create -> `{ version }`; 409/412 `{ version, updatedAt }` when baseVersion is stale; 422 when a referenced blob is missing for this wallet
  - `GET /projects/:id/files/:hash` -> the blob (only hashes in that wallet's manifests)
  - `DELETE /projects/:id` -> soft delete (kept 30 days); `POST /projects/:id/restore`
  - `GET|PUT|DELETE /projects/:id/share` -> the share flag; `GET /shared/:token` and `/shared/:token/files/:hash` read a shared project ([service README](../packages/service/README.md#api))
- `hash` is the Decentraland content hash a Worlds deployment uses (hashV1: `bafkrei…` up to 262,144 bytes, `bafybei…` above), so files are hashed once.
  - `/pool`, `/pool/lease`, `/pool/sign`, `/pool/published`, `/pool/scene`: shared worlds for a wallet without a NAME, off unless configured ([service README](../packages/service/README.md#shared-worlds))
- Order: content first, manifest last. Project ids match `/^[a-z0-9][a-z0-9-]{0,63}$/`.
