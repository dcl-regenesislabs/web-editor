import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { adapt, browserSkills } from './browser-skills.mjs'

const revision = '030dabd8004f00d55fdff069d96f118192bda8e4'
const expectedDigest = '02c408e32ce9da40cac32e29ad0ad8ed8cd3a33a3f7799ff88e3731a7670f6ac'
const repository = 'https://github.com/decentraland/sdk-skills'
const destination = new URL('../skills/', import.meta.url)
const archive = process.argv[2] ? await readFile(process.argv[2]) : await download()
const archiveSha256 = createHash('sha256').update(archive).digest('hex')
if (archiveSha256 !== expectedDigest) throw new Error('Unexpected SDK archive. Review the revision and browser selections first.')

async function download() {
  const response = await fetch(`https://codeload.github.com/decentraland/sdk-skills/tar.gz/${revision}`, {
    signal: AbortSignal.timeout(90_000)
  })
  if (!response.ok) throw new Error(`SDK skills download failed: ${response.status}`)
  return Buffer.from(await response.arrayBuffer())
}

const work = await mkdtemp(join(tmpdir(), 'editor-sdk-skills-'))
try {
  await writeFile(join(work, 'repo.tar.gz'), archive)
  await mkdir(join(work, 'repo'))
  execFileSync('tar', ['-xzf', join(work, 'repo.tar.gz'), '-C', join(work, 'repo'), '--strip-components', '1'])
  const { files, catalog } = await browserSkills(path => readFile(join(work, 'repo', path), 'utf8'))
  adapt(files)
  const bundle = { repository, revision, archiveSha256, catalog, files }
  await mkdir(destination, { recursive: true })
  await writeFile(new URL('sdk-skills.json', destination), `${JSON.stringify(bundle, null, 2)}\n`)
  await writeFile(new URL('LICENSE', destination), await readFile(join(work, 'repo', 'LICENSE')))
  console.log(`Bundled ${catalog.length} skills and ${Object.keys(files).length} documents at ${revision}`)
} finally {
  await rm(work, { recursive: true, force: true })
}
