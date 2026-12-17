# Releasing

Maintainer guide: CI builds and releases of the web editor and the project service.

---

## CI builds

### `validate.yml` — every PR and every push to `main`

`npm run validate` (lint, typecheck, unit tests, build) on Linux. Run it by hand
(Actions → validate → Run workflow) to run the same gate on Windows as well.

### `web-package.yml` — publishing a release

Publishing a release in the GitHub UI publishes the web editor
(`@dcl-regenesislabs/web-editor`) as `X.Y.Z` on npm `latest`, which the
explorer on decentraland.zone loads. It builds with `DCL_SCENE_KIT=1`, to match the deployed
service's flags (`GET /health` lists them); turning the service's Scene Kit off means building
without it too. Every push to `main` also publishes a snapshot on the `next` tag; to republish a
release, run the workflow on its tag. decentraland.org follows neither tag: it runs the version
pinned in dcl-one (below).

### `deploy-service.yml` — publishing a release

Publishing a release also deploys the project service to its droplet: it copies
`package.json`, `package-lock.json`, `packages/contract` and `packages/service`
into `DEPLOY_DIR` (the droplet's `.env`, `compose.override.yaml` and data stay),
rebuilds the container with the tag as `SERVICE_VERSION`, and fails unless
the droplet's own `/health` (`127.0.0.1:8787`, past Cloudflare) answers with that tag. To redeploy a release, run it on
its tag. It needs the secrets `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`
and `DEPLOY_KNOWN_HOSTS`, and the variable `DEPLOY_DIR`.

---

## Release process

**Releasing is one action, in the GitHub UI only**: Releases → Draft a new
release → new tag `vX.Y.Z` on `main` → Publish. Publishing creates the tag,
which starts both workflows above.

**decentraland.org runs a pinned version** and shares the deployed service with zone. Move its pin
in the same release (`docs/WEB-EDITOR.md`, "How a change reaches players", step 3): until the
dcl-one PR lands, org runs the old bundle against the new service. That matters most when a
release changes the service's flags: a service with `DCL_SCENE_KIT=1` drives a bundle built without
its prefab catalog.
