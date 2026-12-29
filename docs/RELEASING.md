# Releasing

Maintainer guide: CI builds and releases of the web editor and the project service.

---

## CI builds

### `validate.yml` — every PR and every push to `main`

PRs run the [shared checks](../REVIEW.md#shared-checks), including
`npm run validate` (lint, typecheck, unit tests, build) on Linux. Pushes to
`main` run validation only. Run the workflow by hand
(Actions → validate → Run workflow) to run the same gate on Windows as well.

### `web-package.yml` — publishing a release

Publishing a release in the GitHub UI publishes the web editor
(`@dcl-regenesislabs/web-editor`) as `X.Y.Z` on npm `latest`, which the
explorer on decentraland.zone loads. Every push to `main` also publishes a snapshot on the
`next` tag; to republish a release, run the workflow on its tag. A manual run on any other branch
is refused. The run's summary holds the values `packages/web/scripts/pin.mjs` checks the CDN's copy
against. decentraland.org follows neither tag: it runs the version
pinned in dcl-one (below).

### `deploy-service.yml` — publishing a release

Publishing a release also deploys the project service to its droplet: it copies
`package.json`, `package-lock.json`, `packages/contract` and `packages/service`
into `DEPLOY_DIR` (the droplet's `.env`, `compose.override.yaml` and data stay),
rebuilds the container with the tag as `SERVICE_VERSION`, and fails unless
the droplet's own `/health` (`127.0.0.1:8787`, past Cloudflare) answers with that tag. To redeploy a release, run it on
its tag. It needs the secrets `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`
and `DEPLOY_KNOWN_HOSTS` in the `production` environment, and the variable `DEPLOY_DIR`.

### Repository and npm settings

A repository admin and an owner of the npm package set these once. The workflows run without them,
but only these settings limit which refs may publish or deploy.

1. GitHub → Settings → Environments → `npm` (the first run creates it): under "Deployment branches
   and tags" choose "Selected branches and tags", and add the branch `main` and the tag `v*`.
   Required reviewers here would also hold every snapshot from `main`.
2. After a run in that environment has published: npmjs.com → `@dcl-regenesislabs/web-editor` →
   Settings → Trusted publisher: set the environment name to `npm`.
3. GitHub → Settings → Environments → `production`: allow only the tag `v*`, and add required
   reviewers if a release should wait for approval.
4. Store the four `DEPLOY_*` secrets in `production`, delete any copy under repository secrets, and
   replace the SSH key if it was ever stored there.
5. GitHub → Settings → Rules: limit who can create `v*` tags to the people who release.

---

## Release process

**Releasing is one action, in the GitHub UI only**: Releases → Draft a new
release → new tag `vX.Y.Z` on `main` → Publish. Publishing creates the tag,
which starts both workflows above.

**decentraland.org runs a pinned version** and shares the deployed service with zone. Move its pin
in the same release (`docs/WEB-EDITOR.md`, "How a change reaches players", step 3): until the
dcl-one PR lands, org runs the old bundle against the new service.
