// Keeps the Gold Mine example (packages/kit/templates/mining/) on the kit it was made from.
//
// The folder is an editor export, so it carries copies: each placed prefab's folder under custom/,
// the runtime modules those prefabs pull in under src/scripts/runtime/, the action icons and the
// asset-packs stub. In a creator's project the editor refreshes such copies itself; in this repo
// nothing would, and the example would quietly show last month's prefabs. So every copy is derived
// here from its master, the way the editor writes it, and mining-template.test.ts fails while the
// folder differs from that.
//
// What stays the folder's own: scene.json, the composite (where the entities and their params
// are), src/index.ts, src/scripts/spawnables.ts (the editor regenerates it on the next save), the
// terrain and its materials, and its README.
//
// Usage:
//   node scripts/sync-mining-template.mjs           write the changes
//   node scripts/sync-mining-template.mjs --check   print what would change, exit 1
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import posix from 'node:path/posix'
import { fileURLToPath } from 'node:url'
import { importSpecifiers, resolveSpecifier, runtimeImportsOf, transitiveModules } from './sync-runtime-modules.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const kit = path.join(root, 'packages/kit')
export const TEMPLATE = path.join(kit, 'templates/mining')
const RUNTIME_DIR = 'src/scripts/runtime'
const ORIGIN_HASHES = '.origin-hashes.json'
const SCRIPT = /\.tsx?$/

function listFiles(dir, base = dir, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const name of fs.readdirSync(dir).sort()) {
    const p = path.join(dir, name)
    if (fs.statSync(p).isDirectory()) listFiles(p, base, out)
    else out.push(path.relative(base, p).split(path.sep).join('/'))
  }
  return out
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

// `~runtime/x` → the project's shared copy, relative to the file, as the editor rewrites it on placement
export function resolveRuntimeAlias(text, fileRel) {
  const up = posix.relative(posix.dirname(fileRel), RUNTIME_DIR)
  return text.replace(/(['"])~runtime\//g, (_, quote) => `${quote}${up}/`)
}

function kitPrefabsById() {
  const byId = new Map()
  for (const folder of fs.readdirSync(path.join(kit, 'prefabs'))) {
    const data = path.join(kit, 'prefabs', folder, 'data.json')
    if (fs.existsSync(data)) byId.set(JSON.parse(fs.readFileSync(data, 'utf8')).id, folder)
  }
  return byId
}

// { template-relative path → bytes } for every file this script owns
export function plan() {
  const files = new Map()
  const byId = kitPrefabsById()
  const runtimeEntries = []

  for (const folder of fs.readdirSync(path.join(TEMPLATE, 'custom')).sort()) {
    const data = path.join(TEMPLATE, 'custom', folder, 'data.json')
    const master = fs.existsSync(data) ? byId.get(JSON.parse(fs.readFileSync(data, 'utf8')).id) : undefined
    if (master === undefined) throw new Error(`custom/${folder} is no built-in prefab: this script cannot keep it current`)
    const masterDir = path.join(kit, 'prefabs', master)
    const hashes = {}
    for (const rel of listFiles(masterDir)) {
      const dest = `custom/${folder}/${rel}`
      let bytes = fs.readFileSync(path.join(masterDir, rel))
      if (SCRIPT.test(rel)) {
        const text = bytes.toString('utf8')
        for (const dep of runtimeImportsOf(text)) if (!runtimeEntries.includes(dep)) runtimeEntries.push(dep)
        bytes = Buffer.from(resolveRuntimeAlias(text, dest))
      }
      files.set(dest, bytes)
      hashes[rel] = sha256(bytes)
    }
    files.set(`custom/${folder}/${ORIGIN_HASHES}`, Buffer.from(JSON.stringify(hashes, null, 2)))
  }

  // the folder's own scripts (the spawn registry) reach the runtime through ./runtime/
  for (const rel of listFiles(path.join(TEMPLATE, 'src/scripts'))) {
    if (rel.startsWith('runtime/') || !SCRIPT.test(rel)) continue
    const text = fs.readFileSync(path.join(TEMPLATE, 'src/scripts', rel), 'utf8')
    for (const spec of importSpecifiers(text)) {
      if (!spec.startsWith('./runtime/')) continue
      const dep = resolveSpecifier(rel, spec).slice('runtime/'.length)
      if (!runtimeEntries.includes(dep)) runtimeEntries.push(dep)
    }
  }
  const readMaster = (rel) => {
    const p = path.join(kit, 'runtime-modules', rel)
    return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null
  }
  for (const rel of transitiveModules(runtimeEntries, readMaster)) {
    files.set(`${RUNTIME_DIR}/${rel}`, fs.readFileSync(path.join(kit, 'runtime-modules', rel)))
  }

  // only the icons the export carries: the editor vendors the set it needs
  for (const rel of listFiles(path.join(TEMPLATE, 'assets/images/action-icons'))) {
    files.set(`assets/images/action-icons/${rel}`, fs.readFileSync(path.join(kit, 'runtime-assets/action-icons', rel)))
  }
  const stub = path.join(kit, 'templates/blank/vendor/asset-packs-stub')
  for (const rel of listFiles(stub)) files.set(`vendor/asset-packs-stub/${rel}`, fs.readFileSync(path.join(stub, rel)))
  return files
}

// what differs between the plan and the folder: written, changed and stale (owned paths no master makes)
export function differences(files = plan()) {
  const owned = (rel) => rel.startsWith('custom/') || rel.startsWith(`${RUNTIME_DIR}/`) || rel.startsWith('assets/images/action-icons/') || rel.startsWith('vendor/asset-packs-stub/')
  const out = []
  for (const [rel, bytes] of files) {
    const p = path.join(TEMPLATE, rel)
    if (!fs.existsSync(p)) out.push({ rel, change: 'missing' })
    else if (!fs.readFileSync(p).equals(bytes)) out.push({ rel, change: 'differs' })
  }
  for (const rel of listFiles(TEMPLATE)) if (owned(rel) && !files.has(rel)) out.push({ rel, change: 'stale' })
  return out
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = plan()
  const diff = differences(files)
  if (process.argv.includes('--check')) {
    for (const { rel, change } of diff) console.log(`${change}: ${rel}`)
    if (diff.length > 0) {
      console.log('sync-mining-template: the Gold Mine copies are behind the kit; run node scripts/sync-mining-template.mjs')
      process.exit(1)
    }
    console.log('sync-mining-template: the Gold Mine copies match the kit')
  } else {
    for (const { rel, change } of diff) {
      const p = path.join(TEMPLATE, rel)
      if (change === 'stale') fs.rmSync(p)
      else {
        fs.mkdirSync(path.dirname(p), { recursive: true })
        fs.writeFileSync(p, files.get(rel))
      }
      console.log(`${change === 'stale' ? 'removed' : 'wrote'} ${rel}`)
    }
    console.log(`sync-mining-template: ${diff.length} file(s) brought in line`)
  }
}
