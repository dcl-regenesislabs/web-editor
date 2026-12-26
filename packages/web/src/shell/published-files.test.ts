import { expect, it } from 'vitest'
import { encodeGlb } from '@ui/three/encode-glb'
import { unpack } from '@ui/three/glb-parts'
import { buildDeployment } from '../publish/entity'
import { publishedSize } from './deploy-size'
import { contentKey } from './published-paths'
import { MAX_FILES, publishedFiles } from './published-files'

const text = (s: string) => new TextEncoder().encode(s)
const paint = new Uint8Array(4096)
paint.set([137, 80, 78, 71, 13, 10, 26, 10])
paint.set([0, 0, 0, 32, 0, 0, 0, 32], 16)

async function project() {
  const files = new Map([['.dclignore', text('models/src/')]])
  async function add(name: string, value: number, accessor = 0) {
    const bin = new Uint8Array([value, 10, 20, 30, ...paint])
    const model = encodeGlb({
      asset: { version: '2.0' }, meshes: [], buffers: [{ byteLength: bin.length }],
      bufferViews: [{ buffer: 0, byteLength: 4 }, { buffer: 0, byteOffset: 4, byteLength: paint.length }],
      accessors: [{ bufferView: accessor }], textures: [{ source: 0, sampler: 0 }],
      images: [{ name: 'Grain', mimeType: 'image/png', bufferView: 1 }, { uri: 'materials/oak.jpg' }]
    }, bin)
    const digest = await contentKey(model)
    const path = 'models/' + name + '-' + (value === 2 ? 'badbabe1-optimized-' + digest : digest.slice(0, 8)) + '.glb'
    files.set(path, model)
    files.set('models/src/' + name + '.js', text('root'))
    return path
  }
  const first = await add('pier', 1), second = await add('oars', 2)
  return { files, first, second, add }
}

it('publishes a repeated finish once, retaining the original geometry, image slots and editable models', async () => {
  const { files, first, second } = await project()
  const original = files.get(first)!.slice()
  const result = await publishedFiles(files)
  const uri = 'materials/' + await contentKey(paint) + '.png'
  expect(result.get('models/' + uri)).toEqual(paint)
  expect(result.size).toBe(3)
  for (const path of [first, second]) {
    const model = unpack(result.get(path)!)
    expect(model.parts[0]).toEqual(unpack(files.get(path)!).parts[0])
    expect(model.json.images).toEqual([{ name: 'Grain', mimeType: 'image/png', uri }, { uri: 'materials/oak.jpg' }])
    expect(model.json.textures).toEqual([{ source: 0, sampler: 0 }])
  }
  expect(files.get(first)).toEqual(original)
  const bytes = [...result.values()].reduce((sum, blob) => sum + blob.length, 0)
  expect(bytes).toBeLessThan(paint.length * 2)
  const report = await publishedSize(files)
  expect(report).toMatchObject({ bytes, files: 3 })
  for (const [path, data] of result) {
    expect(report.sizes.get(path)).toBe(data.byteLength)
    expect(report.contents.get(path)).toBe(await contentKey(data))
  }

  const world = 'sample.dcl.eth'
  files.set('bin/index.js', text('main()'))
  files.set('scene.json', text(JSON.stringify({
    main: 'bin/index.js', scene: { parcels: ['0,0'], base: '0,0' }, worldConfiguration: { name: world }
  })))
  const deployment = await buildDeployment({ files, outputs: new Map(), world, sdkVersion: '7', timestamp: 0 })
  expect(await publishedSize(files)).toMatchObject({ bytes: deployment.bytes, files: deployment.fileCount })
  for (const { file, hash } of deployment.entity.content) {
    expect(deployment.files.get(hash)).toEqual(result.get(file) ?? files.get(file))
  }
})

it('keeps a single finish embedded when other candidates are ignored, imported, replaced or share geometry', async () => {
  const { files, first, second, add } = await project()
  files.set('.dclignore', text(second))
  files.set('models/copy-00000000.glb', files.get(second)!)
  files.set('models/src/copy.js', text('root'))
  await add('rope', 3)
  files.delete('models/src/rope.js')
  await add('unsafe', 4, 1)
  const result = await publishedFiles(files)
  expect(result.has(second)).toBe(false)
  expect(result.get(first)).toBe(files.get(first))
  for (const [path, bytes] of result) expect(bytes).toBe(files.get(path))
})

it('does not turn an otherwise valid deployment into one over the file limit', async () => {
  const { files, first } = await project()
  const filler = new Uint8Array([0])
  for (let i = 2; i < MAX_FILES; i++) files.set('assets/' + i, filler)
  const result = await publishedFiles(files)
  expect(result.size).toBe(MAX_FILES)
  expect(result.get(first)).toBe(files.get(first))
})

it('leaves images in place if sharing would overwrite a project file or bypass ignore rules', async () => {
  const { files, first } = await project()
  files.set('.dclignore', text('models/materials/'))
  expect((await publishedFiles(files)).get(first)).toBe(files.get(first))
  files.delete('.dclignore')
  files.set('models/Materials/' + await contentKey(paint) + '.png', text('user file'))
  expect((await publishedFiles(files)).get(first)).toBe(files.get(first))
})
