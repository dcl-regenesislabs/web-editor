import { districtSurfaces, type DistrictSurfaces } from '@dcl-editor/contract'
import { modelBuildTimeout } from '../../../contract/src/model-budget'
import { startThreeWorker } from '../three/client'
import { designKeys } from '../three/design-inputs'
import { MODEL_BUDGET, HIGH_DETAIL_GLB_BYTES, modelByteLimit, modelLimits, type ModelDetail, type ModelStats, type ModelTimes, type ThreeReply, type ThreeRequest, type WorkSurface } from '../three/protocol'
import { isLibraryName, LIBRARY, type LibraryName } from '../three/materials'

// The script ran before the worker answered, so it can forge the answer: nothing in it is trusted
// beyond what is checked here, and the caller measures the model from the GLB itself.
function checked(reply: Extract<ThreeReply, { kind: 'built' }>, detail?: ModelDetail): { bytes: Uint8Array<ArrayBuffer>; clips: string[]; library: LibraryName[]; warnings: string[]; notes: string[]; times?: ModelTimes; atmosphere?: boolean; surfaces?: DistrictSurfaces } {
  const { glb, clips, library, warnings, notes } = reply
  const limit = modelByteLimit(detail)
  if (!(glb instanceof ArrayBuffer) || glb.byteLength === 0 || glb.byteLength > limit) throw new Error(`The model is missing or over ${detail === 'high' ? limit / 1_000_000 : limit / 1024 ** 2} MB.`)
  if (!Array.isArray(library) || library.length > LIBRARY.length) throw new Error('The model names too many shared materials.')
  const materials = [...new Set(library)].map((name) => {
    if (!isLibraryName(name)) throw new Error('The model names an unknown shared material.')
    return name
  })
  const names = Array.isArray(clips) ? clips.filter((c): c is string => typeof c === 'string').slice(0, 32).map((c) => c.slice(0, 64)) : []
  const changed = Array.isArray(warnings) ? warnings.filter((w): w is string => typeof w === 'string').slice(0, 8).map((w) => w.slice(0, 300)) : []
  const reported = Array.isArray(notes) ? notes.filter((n): n is string => typeof n === 'string').slice(0, 20).map((n) => n.slice(0, 600)) : []
  const times = reply.times
  const measured = times && [times.geometry, times.surfaces, times.glb].every(n => Number.isSafeInteger(n) && n >= 0 && n <= modelBuildTimeout(detail === 'high'))
    ? { times: { geometry: times.geometry, surfaces: times.surfaces, glb: times.glb } } : {}
  const surfaces = reply.surfaces === undefined ? undefined : districtSurfaces(reply.surfaces)
  return { ...measured, surfaces, bytes: new Uint8Array(glb), clips: names, library: materials, warnings: changed, notes: reported, atmosphere: reply.atmosphere === true }
}

export { MODEL_BUDGET } from '../three/protocol'

export function overBudget(stats: ModelStats, textureProblems: readonly string[] = [], detail?: ModelDetail): string[] {
  const limits = modelLimits(detail)
  return [
    ...(Object.keys(limits) as (keyof typeof limits)[])
      .filter((key) => stats[key] > limits[key])
      .map((key) => `${key} ${stats[key]} > ${limits[key]}`),
    ...textureProblems.map((problem) => detail === 'high' ? problem : `${problem}; use 64/128/256/512/1024`)
  ]
}

export function modelBudgetWarnings(stats: ModelStats): string[] {
  const over = (Object.keys(MODEL_BUDGET) as (keyof ModelStats)[])
    .filter((key) => stats[key] > MODEL_BUDGET[key]).map((key) => `${stats[key]} ${key} (guide ${MODEL_BUDGET[key]})`)
  return over.length === 0 ? [] : [`Above the usual per-model budget: ${over.join(', ')}. Check the whole scene from its gameplay camera on desktop and mobile before adding more detail.`]
}

type ModelOperation = Extract<ThreeRequest, { kind: 'build' | 'optimize' }>

export async function runModelWorker(request: ModelOperation, signal: AbortSignal): Promise<ThreeReply> {
  const timeout = modelBuildTimeout(request.detail === 'high')
  const worker = await startThreeWorker(request.kind, signal)
  let timer: ReturnType<typeof setTimeout> | undefined
  let abort = () => {}
  try {
    signal.throwIfAborted()
    return await new Promise<ThreeReply>((resolve, reject) => {
      timer = setTimeout(() => reject(new Error(`Model ${request.kind} timed out after ${timeout / 1000} s.`)), timeout)
      abort = () => reject(signal.reason)
      signal.addEventListener('abort', abort, { once: true })
      worker.onmessage = (event: MessageEvent<ThreeReply>) => resolve(event.data)
      worker.postMessage(request, request.kind === 'optimize' ? [request.bytes] : [])
    })
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', abort)
    worker.terminate()
  }
}

export async function buildCodeModel(code: string, name: string, signal: AbortSignal, surface?: WorkSurface, detail?: ModelDetail, sceneDesign?: Record<string, unknown>): Promise<ReturnType<typeof checked> & { designInputs?: string[] }> {
  const reply = await runModelWorker({ kind: 'build', code, name, surface, detail, sceneDesign }, signal)
  if (reply.kind !== 'built') throw new Error(`The model script failed: ${reply.kind === 'failed' ? String(reply.error).slice(0, 2000) : 'no model'}`)
  const model = checked(reply, detail)
  return sceneDesign ? { ...model, designInputs: designKeys(reply.designInputs) } : model
}

export async function optimizeCodeModel(bytes: Uint8Array, ratio: number, signal: AbortSignal, detail?: ModelDetail): Promise<Uint8Array<ArrayBuffer>> {
  signal.throwIfAborted()
  if (bytes.byteLength > HIGH_DETAIL_GLB_BYTES) throw new Error(`The model exceeds ${HIGH_DETAIL_GLB_BYTES / 1_000_000} MB.`)
  const reply = await runModelWorker({ kind: 'optimize', bytes: bytes.slice().buffer, ratio, detail }, signal)
  if (reply.kind !== 'optimized') throw new Error(reply.kind === 'failed' ? reply.error : 'No optimized model was returned.')
  if (!(reply.glb instanceof ArrayBuffer) || reply.glb.byteLength === 0 || reply.glb.byteLength > HIGH_DETAIL_GLB_BYTES) throw new Error('Invalid optimized model.')
  return new Uint8Array(reply.glb)
}
