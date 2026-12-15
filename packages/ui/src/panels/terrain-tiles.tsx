import { uiPlaceTerrain } from '../actions/terrain'
import { TERRAIN_THEME_NAMES, type TerrainThemeName } from '../three/terrain-themes'
import { TERRAIN_THUMBNAILS } from './terrain-thumbnails'

export function TerrainGroupTile(props: { onOpen: () => void }): JSX.Element {
  return (
    <button
      className="eui-asset eui-prefab-group"
      data-tip="Ground for the whole scene: hills, a coast, dunes or snow — click to pick a theme"
      onClick={props.onOpen}
    >
      <img src={TERRAIN_THUMBNAILS.meadow} loading="lazy" draggable={false} />
      <span className="name">Terrain</span>
      <span className="pack">{TERRAIN_THEME_NAMES.length} themes ▸</span>
    </button>
  )
}

export function TerrainThemeTiles(props: { busy: boolean }): JSX.Element {
  return (
    <>
      {TERRAIN_THEME_NAMES.map((theme) => (
        <TerrainThemeTile key={theme} theme={theme} busy={props.busy} />
      ))}
    </>
  )
}

function TerrainThemeTile(props: { theme: TerrainThemeName; busy: boolean }): JSX.Element {
  const label = props.theme[0].toUpperCase() + props.theme.slice(1)
  return (
    <button
      className="eui-asset"
      disabled={props.busy}
      data-tip={`${label} terrain over every parcel of the scene, with its own trees and rocks. It is a model script in models/src you can edit and build again`}
      onClick={() => void uiPlaceTerrain(props.theme)}
    >
      <img src={TERRAIN_THUMBNAILS[props.theme]} loading="lazy" draggable={false} />
      <span className="name">{label}</span>
      <span className="pack">Terrain</span>
    </button>
  )
}
