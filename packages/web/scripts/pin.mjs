// Prints the explorer's PINNED_EDITOR for a published version of the web editor, read back from
// the CDN the page will load it from and checked against what the release's own build produced:
//   node packages/web/scripts/pin.mjs <version> [host...] --integrity <sha384-...> --scene <entity>
// The release's web-package run shows both values in its summary.
// (--base <url> reads a staged copy instead, e.g. to check a build before publishing, and needs neither)
import { pinValues } from './pin-values.mjs'

const args = process.argv.slice(2)
function option(name) {
  const at = args.indexOf(name)
  return at === -1 ? undefined : args.splice(at, 2)[1]
}
const override = option('--base')
const expected = { integrity: option('--integrity'), scene: option('--scene') }
const [version, ...hosts] = args
if (version === undefined || (override === undefined && (expected.integrity === undefined || expected.scene === undefined))) {
  console.error('usage: node packages/web/scripts/pin.mjs <version> [host...] --integrity <sha384-...> --scene <entity>')
  console.error("Copy both values from the summary of the release's web-package run in GitHub Actions.")
  process.exit(1)
}
const base = override ?? `https://cdn.jsdelivr.net/npm/@dcl-regenesislabs/web-editor@${version}/`

async function fetchOk(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: ${res.status}`)
  return res
}

const editorJs = Buffer.from(await (await fetchOk(`${base}editor.js`)).arrayBuffer())
// jsDelivr answers 404 for the extensionless `scene/about` (the pinned page never reads it)
const about = await (await fetch(`${base}scene/about`).then((res) =>
  res.ok || override !== undefined ? res : fetchOk(`https://unpkg.com/@dcl-regenesislabs/web-editor@${version}/scene/about`)
)).json()
const found = pinValues(editorJs, about)
for (const [name, value] of Object.entries(expected)) {
  if (value !== undefined && value !== found[name]) {
    console.error(`${base} does not match the release's build: ${name} is ${found[name]}, expected ${value}`)
    process.exit(1)
  }
}

const pin = { base, editorJsIntegrity: found.integrity, editorSceneEntity: found.scene, hosts }
console.log(`export const PINNED_EDITOR = ${JSON.stringify(pin, null, 2)} as (EditorPin & { hosts: string[] }) | null`)
