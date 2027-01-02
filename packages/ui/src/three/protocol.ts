import type { ModelPreview, DistrictSurfaces } from '@dcl-editor/contract'
import { HIGH_DETAIL_GLB_BYTES, HIGH_DETAIL_LIMITS, MODEL_GLB_BYTES, MODEL_LIMITS } from '../../../contract/src/model-budget'

export { MODEL_BUDGET, MODEL_LIMITS, HIGH_DETAIL_GLB_BYTES } from '../../../contract/src/model-budget'

export type ModelDetail = 'high' | 'compact' | 'repeat'
export const modelLimits = (detail?: ModelDetail) => detail === 'high' ? HIGH_DETAIL_LIMITS : MODEL_LIMITS
export const modelVertexLimit = (detail?: ModelDetail) => detail === 'high' ? 4_000_000 : 1_000_000
export const modelByteLimit = (detail?: ModelDetail) => detail === 'high' ? HIGH_DETAIL_GLB_BYTES : MODEL_GLB_BYTES
export const HIGH_DETAIL_PIXELS = 32 * 1024 * 1024

export interface WorkSurface {
  itemHeight: number
  workClip?: string
}

export interface ModelStats {
  triangles: number
  materials: number
  textures: number
  largestTexture: number
}

export const AVATAR_FPS = 30
export const MAX_AVATAR_FRAMES = 300

export interface RigNode {
  name: string
  children?: number[]
  translation?: number[]
  rotation?: number[]
  scale?: number[]
}

export type FixedHands = Partial<Record<'left' | 'right', { kind: 'grip' | 'wrist'; at: number[] }>>

export type ThreeRequest =
  // name: the model's, which its unnamed parts are named after
  | { kind: 'build'; code: string; name: string; surface?: WorkSurface; detail?: ModelDetail; avatar?: RigNode[]; loop?: boolean; sceneDesign?: Record<string, unknown> }
  | { kind: 'optimize'; bytes: ArrayBuffer; ratio: number; detail?: ModelDetail }
  | { kind: 'preview'; bytes: ArrayBuffer; files: Record<string, ArrayBuffer> }
  // the preview: a canvas the worker draws on, and the model's bytes
  // files: what the model points at, by the uri it uses (a built model's shared materials)
  | { kind: 'view'; canvas: OffscreenCanvas; bytes: ArrayBuffer; files?: Record<string, ArrayBuffer>; width: number; height: number; dpr: number }
  | { kind: 'clip'; name: string }
  | { kind: 'orbit'; dx: number; dy: number }
  | { kind: 'zoom'; delta: number }
  | { kind: 'resize'; width: number; height: number }

export interface ModelTimes { geometry: number; surfaces: number; glb: number }

export type ThreeReply =
  // the worker holds the port: transfers sent before this can be lost on the way
  | { kind: 'ready' }
  // library: the shared materials this model points at, whose files the page writes beside it
  // warnings: what the worker changed so the model meets Decentraland's rules; notes: what the script reported
  | { kind: 'built'; glb: ArrayBuffer; clips: string[]; library: string[]; warnings: string[]; notes?: string[]; times?: ModelTimes; atmosphere?: boolean; surfaces?: DistrictSurfaces; designInputs?: string[] }
  | { kind: 'posed'; samples: Float32Array<ArrayBuffer>; fixedHands?: FixedHands }
  | { kind: 'optimized'; glb: ArrayBuffer }
  | { kind: 'shown' }
  | { kind: 'previewed'; preview: ModelPreview }
  | { kind: 'failed'; error: string }
