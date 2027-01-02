export const LIBRARY = [
  'stone-blocks', 'red-brick', 'old-brick', 'cobblestone', 'rock', 'mossy-rock',
  'planks', 'wood', 'white-oak', 'bark', 'roof-tiles',
  'concrete', 'marble', 'floor-tiles',
  'metal', 'rusty-metal', 'metal-plate',
  'grass', 'sand', 'gravel', 'snow', 'ice'
] as const
export type LibraryName = (typeof LIBRARY)[number]

export const FINISHES = {
  enamel: [0.28, 0.04],
  brass: [0.29, 0.74],
  steel: [0.36, 0.78],
  rubber: [0.78, 0.03],
  pearl: [0.23, 0.17],
  scales: [0.31, 0.22],
  fabric: [0.88, 0],
  silk: [0.43, 0.12],
  leather: [0.66, 0.02],
  glow: [0.28, 0.04],
  glass: [0.16, 0.12],
  wood: [0.56, 0.01],
  stone: [0.84, 0],
  patina: [0.55, 0.57],
  matte: [0.59, 0.02]
} as const
export type Finish = keyof typeof FINISHES

export type SceneFinish =
  | { kind: Finish; color: string; accent?: string }
  | { scan: LibraryName; color?: string }
