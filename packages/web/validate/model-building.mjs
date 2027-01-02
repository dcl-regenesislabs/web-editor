// node packages/web/validate/model-building.mjs [--optimize | --script model.js] [--cdp http://localhost:9222] [--out /tmp/model-building]
// Exercises the actual sandbox, exporter and preview worker; writes inspectable GLBs and contact sheets.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'

const { values } = parseArgs({ options: { cdp: { type: 'string' }, out: { type: 'string', default: '/tmp/model-building' }, optimize: { type: 'boolean' }, script: { type: 'string' } } })
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const out = path.resolve(values.out)
await fs.mkdir(values.optimize ? out : path.join(out, 'models/materials'), { recursive: true })
if (values.script && (values.optimize || path.extname(values.script) !== '.js')) throw new Error('--script expects one model .js file and runs separately from --optimize.')
const scripts = values.script ? { [path.basename(values.script, '.js')]: await fs.readFile(values.script, 'utf8') } : {
  tree: 'root.add(addons.tree({height:5,width:3.4,seed:7}));',
  rock: "root.add(new THREE.Mesh(addons.rock({size:[1.8,1.1,1.4],seed:12}),addons.material('rock')));",
  planter: "root.add(new THREE.Mesh(addons.lathe([[0,0],[0.23,0],[0.25,0.025],[0.27,0.08],[0.36,0.49],[0.38,0.51],[0.38,0.55],[0.36,0.57],[0.32,0.57],[0.30,0.53],[0.22,0.09],[0,0.09]]),new THREE.MeshStandardMaterial({color:'#ad694b',roughness:0.72,metalness:0})));",
  handle: "root.add(new THREE.Mesh(addons.tube({points:[[-0.4,0,0],[-0.55,0.65,0],[0,1,0],[0.55,0.65,0],[0.4,0,0]],radii:[0.07,0.055,0.05,0.055,0.07],segments:32}),addons.material('wood')));",
  finish: "for(const [i,finish] of [false,true].entries()){const m=new THREE.Mesh(new THREE.SphereGeometry(0.45,64,40),addons.material('rusty-metal',{finish}));m.position.set(i-0.5,0.45,0);root.add(m);}",
  metal: "root.add(new THREE.Mesh(new addons.RoundedBoxGeometry(1,0.65,0.2,3,0.02),new THREE.MeshStandardMaterial({color:'#b8bcc1',metalness:1,roughness:0.22})));",
  texture: "const c=addons.canvas(1024,1024),g=c.getContext('2d');g.fillStyle='#dbcfb4';g.fillRect(0,0,1024,1024);g.fillStyle='#26382c';for(let x=0;x<1024;x+=8)g.fillRect(x,0,2,1024);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;root.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({map:t,roughness:0.7})));"
}
const optimizer = values.optimize ? (await build({
  entryPoints: [path.join(repo, 'packages/ui/src/three/optimizer.ts')], bundle: true, minify: true, write: false, format: 'iife', target: 'es2022'
})).outputFiles[0].contents : null
const optimizerAsset = 'three/optimizer.js'
const integrity = optimizer ? { [optimizerAsset]: 'sha384-' + createHash('sha384').update(optimizer).digest('base64') } : {}
const bundled = await build({
  stdin: { contents: `
    import {setThreeWorker,startThreeWorker} from './packages/ui/src/three/client.ts';
    import {buildCodeModel,optimizeCodeModel,overBudget} from './packages/ui/src/ai/code-model.ts';
    import {inspectModel} from './packages/ui/src/model-info.ts';
    import {threeWorkerSource} from './packages/web/src/workers.ts';
    const optimizerSource = threeWorkerSource(location.href, 'three/optimizer.js');
    setThreeWorker(use => use === 'optimize' ? optimizerSource() : fetch('/worker.js').then(r=>r.text()));
    window.checkOptimization = async code => {
      const signal = new AbortController().signal;
      const buildStart = performance.now();
      const {bytes} = await buildCodeModel(code,'Pendulum',signal);
      const buildMs = Math.round(performance.now() - buildStart);
      function describe(bytes) {
        const view = new DataView(bytes.buffer, bytes.byteOffset);
        const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+view.getUint32(12,true))));
        const {triangles, materials, sharedImages, clipDetails} = inspectModel(bytes);
        const indexed = json.meshes.every(mesh => mesh.primitives.every(primitive => Number.isInteger(primitive.indices)));
        return {triangles, bytes:bytes.byteLength, materials, sharedImages, clipDetails, indexed};
      }
      const source = describe(bytes);
      const panel = "let sheet = new THREE.PlaneGeometry(8,6,720,540);";
      const place = "addons.craft(root,clips).mesh(root,'#344b6a',sheet)";
      const high = await buildCodeModel(panel + place,'Panel',signal,undefined,'high');
      // Separate vertices per corner exceed 50 MB until the exporter packs them.
      const expand = "sheet=sheet.toNonIndexed();const ix=new Uint32Array(sheet.attributes.position.count);" +
        "for(let i=0;i<ix.length;i++)ix[i]=i;sheet.setIndex(new THREE.BufferAttribute(ix,1));";
      const standard = await buildCodeModel(panel + expand + place,'Panel',signal);
      const panels = [standard, high].map(model => describe(model.bytes));
      const target = Math.ceil(source.triangles / 3);
      const runs = [];
      for (const cache of ['first', 'cached']) {
        const start = performance.now();
        const reduced = await optimizeCodeModel(bytes, target / source.triangles, signal);
        const optimizeMs = Math.round(performance.now() - start);
        const hash = new Uint8Array(await crypto.subtle.digest('SHA-256',reduced));
        runs.push({cache,optimizeMs,sha256:Array.from(hash,b=>b.toString(16).padStart(2,'0')).join(''),...describe(reduced)});
      }
      return {source,buildMs,target,runs,panels};
    };
    window.run = async (name, code) => {
      const start = performance.now();
      const built = await buildCodeModel(code,name,new AbortController().signal);
      const modelBuildMs = performance.now()-start;
      const info = inspectModel(built.bytes);
      const stats = {triangles:info.triangles,materials:info.materials.length,textures:info.textures-info.sharedImages.length,largestTexture:info.largestImage};
      const over = overBudget(stats,info.textureProblems);
      if (over.length) throw new Error(over.join(', '));
      const files = Object.fromEntries(await Promise.all(info.sharedImages.map(async uri => [uri,await fetch('/'+uri).then(r=>r.arrayBuffer())])));
      const worker = await startThreeWorker('view');
      let reply;
      const previewStart = performance.now();
      try {
        reply = await new Promise((resolve,reject)=>{
          const timer = setTimeout(()=>reject(new Error('Preview timed out')),15000);
          worker.onmessage = ({data})=>{clearTimeout(timer);data.kind==='previewed'?resolve(data):reject(new Error(data.error||data.kind));};
          worker.postMessage({kind:'preview',bytes:built.bytes.buffer,files});
        });
      } finally { worker.terminate(); }
      const image = document.createElement('img');
      image.src='data:image/jpeg;base64,'+reply.preview.image;
      image.alt=name;
      document.body.append(image);
      let glb=''; for (const byte of built.bytes) glb+=String.fromCharCode(byte);
      return {name,stats,clipDetails:info.clipDetails,modelBuildMs,previewMs:performance.now()-previewStart,kb:built.bytes.length/1024,scriptCharacters:code.length,sharedImages:info.sharedImages,warnings:built.warnings,preview:reply.preview,glb:btoa(glb)};
    };`, resolveDir: repo, loader: 'ts' },
  bundle: true, write: false, format: 'iife', target: 'es2022', define: { __EDITOR_FILE_INTEGRITY__: JSON.stringify(integrity) }
})
const worker = await build({ entryPoints: [path.join(repo, 'packages/ui/src/three/worker.ts')], bundle: true, write: false, format: 'iife', target: 'es2022' })
let optimizerFetches = 0
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost')
    if (url.pathname === '/') return res.setHeader('Content-Type', 'text/html').end('<!doctype html><body style="background:#eee"><script src="/main.js"></script>')
    if (url.pathname === '/main.js') return res.setHeader('Content-Type', 'text/javascript').end(bundled.outputFiles[0].contents)
    if (url.pathname === '/worker.js') return res.setHeader('Content-Type', 'text/javascript').end(worker.outputFiles[0].contents)
    if (optimizer && url.pathname === '/' + optimizerAsset) {
      optimizerFetches++
      return res.setHeader('Content-Type', 'text/javascript').end(optimizer)
    }
    if (/^\/materials\/T_[A-Za-z]+_(?:[DN]\.jpg|RM\.png)$/.test(url.pathname)) {
      const file = path.basename(url.pathname)
      return res.setHeader('Content-Type', file.endsWith('.png') ? 'image/png' : 'image/jpeg').end(await fs.readFile(path.join(repo, 'packages/ui/src/three/materials', file)))
    }
    res.writeHead(404).end()
  } catch (error) { res.writeHead(500).end(String(error)) }
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const browser = values.cdp ? await chromium.connectOverCDP(values.cdp) : await chromium.launch({ executablePath: process.env.HARNESS_BROWSER, headless: true, args: ['--mute-audio'] })
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } })
page.on('pageerror', (error) => console.error(error.message))
const results = []
try {
  await page.goto(`http://127.0.0.1:${server.address().port}`)
  await page.waitForFunction(() => typeof window.run === 'function')
  if (values.optimize) {
    const code = `
      const bob = new THREE.Mesh(addons.keepUVs(new THREE.SphereGeometry(0.65,96,64)), addons.material('rusty-metal',{finish:true}));
      bob.name = 'PendulumBob'; bob.position.y = -1.5;
      const pivot = new THREE.Group(); pivot.name = 'Pivot'; pivot.add(bob); root.add(pivot);
      clips.push(new THREE.AnimationClip('Swing',2,[addons.swing(pivot,{seconds:2,degrees:25})]));
    `
    const result = await page.evaluate(code => window.checkOptimization(code), code)
    assert.equal(optimizerFetches, 1)
    const [standard, high] = result.panels
    assert.equal(high.triangles, 720 * 540 * 2)
    assert.ok(high.bytes > 20 * 1024 ** 2)
    assert.equal(standard.triangles, high.triangles)
    assert.ok(standard.bytes < 50_000_000)
    assert.equal(result.source.triangles, 96 * 63 * 2)
    assert.ok(result.source.indexed && result.source.materials.length > 0)
    assert.ok(result.source.sharedImages.includes('materials/T_RustyMetal_RM.png'))
    const [clip] = result.source.clipDetails
    assert.equal(clip.name, 'Swing')
    assert.equal(clip.tracks, 1)
    assert.equal(clip.durationSeconds, 2)
    assert.ok(clip.keyframes > 2)
    for (const run of result.runs) {
      assert.ok(run.indexed && run.triangles > 0 && run.triangles < result.source.triangles)
      assert.deepEqual(run.materials, result.source.materials)
      assert.deepEqual(run.sharedImages, result.source.sharedImages)
      assert.deepEqual(run.clipDetails, result.source.clipDetails)
    }
    assert.equal(result.runs[0].sha256, result.runs[1].sha256)
    const report = JSON.stringify({ ...result, optimizerFetches }, null, 2)
    await fs.writeFile(path.join(out, 'optimizer.json'), report)
    console.log(report)
  } else {
    for (const [name, code] of Object.entries(scripts)) {
      const { glb, preview, ...result } = await page.evaluate(([name, code]) => window.run(name, code), [name, code])
      assert.equal(preview.mimeType, 'image/jpeg')
      assert.equal(preview.width, 1536)
      if (result.clipDetails.some(clip => clip.durationSeconds > 0 && clip.tracks > 0)) assert.ok(preview.height > 384)
      else assert.equal(preview.height, 384)
      assert.ok(preview.image.length > 1000)
      if (name === 'finish') {
        assert.ok(result.stats.triangles > 8000)
        assert.ok(result.sharedImages.includes('materials/T_RustyMetal_RM.png'))
      }
      if (name === 'texture') assert.equal(result.stats.largestTexture, 1024)
      await fs.writeFile(path.join(out, `${name}.jpg`), Buffer.from(preview.image, 'base64'))
      await fs.writeFile(path.join(out, 'models', `${name}.glb`), Buffer.from(glb, 'base64'))
      await fs.writeFile(path.join(out, `${name}.js`), code)
      for (const uri of result.sharedImages) await fs.copyFile(path.join(repo, 'packages/ui/src/three', uri), path.join(out, 'models', uri))
      results.push(result)
      console.log(`PASS ${name}: ${result.stats.triangles} triangles, ${Math.round(result.kb)} KB, build ${Math.round(result.modelBuildMs)} ms, preview ${Math.round(result.previewMs)} ms, ${code.length} script characters`)
    }
    await page.screenshot({ path: path.join(out, 'models.png'), fullPage: true })
    await fs.writeFile(path.join(out, 'report.json'), JSON.stringify(results, null, 2))
  }
} finally {
  await page.close()
  await browser.close()
  server.close()
}
