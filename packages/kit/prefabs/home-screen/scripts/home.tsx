// The screen a game opens on: its background, its logo, two characters and a button that starts the game, all of them
// moving a little.
//
//   showHomeScreen({ title, line, play, onPlay })   covers the game; onPlay runs behind the closing fade
//   hideHomeScreen()     takes it away without starting
//   homeScreenOpen()     true until the game shows again
import ReactEcs, { ReactEcsRenderer, UiEntity } from '@dcl/sdk/react-ecs'
import { engine, UiCanvasInformation } from '@dcl/sdk/ecs'
import { isMobile } from '@dcl/sdk/platform'
import { DclText } from '~runtime/dclText'
import { addHudItem } from '~runtime/hudLayout'
import { lockTravel } from '~runtime/playerControls'
import { HOME_PIECES, coverOf, homePicture, titleLines, type HomePiece } from '~runtime/pure/homeArt'
import { isDrawing } from '~runtime/pure/livingArt'
import { lineRoom } from '~runtime/pure/textFit'
import { motionStill } from '~runtime/uiMotion'
import { sceneUiTheme } from '~runtime/uiTheme'

export interface HomeScreenView {
  /** The game's name: drawn as words when there is no drawn logo. */
  title: string
  /** One short line under the button: what the player has to do, or the best score. */
  line?: string
  /** The word on the button. */
  play: string
  /** Starts the game. It runs once, while the screen is black. */
  onPlay(): void
}
export interface HomeArt { drawing: string; text: string; rim: string; spark: string; drift: string }

interface Color { r: number; g: number; b: number; a: number }
// when the pressed screen is black and the game starts, and when the last of the black is gone
const BLACK = 0.85
const GONE = 1.35
const DROP = 0.42
// the game's script may run before the prefab's; past this there is no Home Screen in the scene to draw one
const UNPLACED = 2

interface State {
  prefab: string
  art: HomeArt
  view: HomeScreenView | null
  at: number
  pressedAt: number | null
  started: boolean
  release: (() => void) | null
  mounted: boolean
  ticking: boolean
}
const KEY = '__dclHomeScreen_v1'
const store = globalThis as unknown as Record<string, State | undefined>
const s: State = store[KEY] ??= {
  prefab: '', art: { drawing: '', text: '#FFFFFF', rim: '#000000', spark: '#FFFFFF', drift: 'up' }, view: null, at: 0, pressedAt: null, started: false, release: null, mounted: false, ticking: false
}

const now = (): number => Date.now() / 1000
const clamp = (v: number): number => Math.max(0, Math.min(1, v))
const mix = (a: number, b: number, t: number): number => a + (b - a) * t
const outBack = (t: number): number => { const p = clamp(t) - 1; return 1 + 2.7 * p * p * p + 1.7 * p * p }
const jolt = (since: number, speed: number, fade: number): number => since < 0 || since > 4 / fade ? 0 : Math.exp(-since * fade) * Math.sin(since * speed)

function colorOf(hex: string, a = 1): Color {
  const value = /^#[\da-f]{6}$/i.test(hex) ? hex : '#FFFFFF'
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(value.slice(at, at + 2), 16) / 255)
  return { r, g, b, a }
}

function screen(): { width: number; height: number } {
  const canvas = UiCanvasInformation.getOrNull(engine.RootEntity)
  if (canvas === null || canvas.width === 0 || canvas.height === 0) return isMobile() ? { width: 1600, height: 720 } : { width: 1920, height: 1080 }
  // the phone client draws a unit as a pixel of its canvas, whatever the virtual size
  if (isMobile()) return { width: canvas.width, height: canvas.height }
  const scale = Math.min(canvas.width / 1920, canvas.height / 1080)
  return { width: canvas.width / scale, height: canvas.height / scale }
}

/** How far the pressed screen has cleared: 0 while it is open, 1 when everything has flown out. */
function leaving(): number {
  const p = s.pressedAt === null ? 0 : clamp((now() - s.pressedAt - 0.15) / 0.55)
  return 1 - (1 - p) * (1 - p) * (1 - p)
}

/** A picture by the middle of its place; `sx` and `sy` stretch it about that middle, or about its foot when it stands. */
function Art(props: { id: string; name: HomePiece; x: number; y: number; width: number; height: number; sx?: number; sy?: number; stands?: boolean; alpha?: number }) {
  const width = props.width * (props.sx ?? 1), height = props.height * (props.sy ?? 1)
  if (width < 1 || height < 1) return null
  const top = props.stands === true ? props.y + props.height / 2 - height : props.y - height / 2
  return <UiEntity uiTransform={{ elementId: props.id, positionType: 'absolute', position: { left: props.x - width / 2, top }, width, height, pointerFilter: 'none' }}
    uiBackground={{ texture: { src: homePicture(props.name, s.art.drawing, s.prefab) }, textureMode: 'stretch', color: { r: 1, g: 1, b: 1, a: props.alpha ?? 1 } }} />
}

function Title(props: { title: string; x: number; y: number; width: number; height: number; scale: number; alpha: number }) {
  const lines = titleLines(props.title.toUpperCase()), font = sceneUiTheme().art?.fonts.title
  const row = props.height / 2, size = Math.min(...lines.map((line) => row * 0.72 * Math.min(1, props.width / Math.max(1, lineRoom(line, row * 0.72, { font })))))
  return <UiEntity uiTransform={{ elementId: 'home-title', positionType: 'absolute', position: { left: props.x - props.width / 2, top: props.y - row * lines.length / 2 }, width: props.width, height: row * lines.length,
    flexDirection: 'column', opacity: props.alpha, pointerFilter: 'none' }}>
    {lines.map((line, i) => <UiEntity key={i} uiTransform={{ width: props.width, height: row, flexShrink: 0, pointerFilter: 'none' }}>
      <DclText id={`home-title-${i}`} value={line} size={size * Math.min(1, props.scale)} width={props.width} height={row} color={colorOf(s.art.text)} outline={colorOf(s.art.rim)} rim={0.09} font={font} />
    </UiEntity>)}
  </UiEntity>
}

/** The button's place in its window, which the shared layout centres on the screen. */
function buttonPlace(H: number): { box: { width: number; height: number }; line: number; width: number; height: number; middle: number } {
  const phone = isMobile(), height = H * (phone ? 0.19 : 0.15), width = height * HOME_PIECES.button.width / HOME_PIECES.button.height
  const line = H * (phone ? 0.075 : 0.05), box = { width: Math.max(900, width), height: H * 0.86 }
  return { box, line, width, height, middle: box.height - line - H * 0.02 - height / 2 }
}

/** The scene behind the button: over the game's HUD, under its windows. */
export function HomeBackdrop() {
  const view = s.view
  if (view === null) return null
  const { width: W, height: H } = screen(), phone = isMobile(), t = now() - s.at, gone = leaving()
  const since = s.pressedAt === null ? 0 : now() - s.pressedAt
  const black = s.pressedAt === null ? 1 - clamp(t / 0.35) : since < BLACK ? clamp((since - 0.45) / (BLACK - 0.5)) : 1 - clamp((since - BLACK - 0.05) / (GONE - BLACK - 0.05))
  const cover = coverOf({ width: W, height: H }, 1.09 + 0.03 * Math.sin(t * 0.22) + 0.3 * gone, { x: 0.8 * Math.sin(t * 0.17), y: 0.8 * Math.cos(t * 0.13) })
  const [u0, u1] = cover.u, [v0, v1] = cover.v
  const heroHeight = H * (phone ? 0.86 : 0.74), heroWidth = heroHeight * HOME_PIECES.hero.width / HOME_PIECES.hero.height
  const friendSize = H * (phone ? 0.54 : 0.48)
  const heroX = mix(-heroWidth, W * (phone ? 0.17 : 0.145), outBack((t - 0.55) / 0.65)) - gone * W * 0.6
  const friendX = mix(W + friendSize, W * (phone ? 0.845 : 0.868), outBack((t - 0.75) / 0.65)) + gone * W * 0.6
  const breath = 0.012 * Math.sin(t * 1.9), hop = Math.abs(Math.sin(t * 2.3))
  const squash = jolt(t - DROP, 26, 6) * 0.13
  // it falls from close to the eye, lands with a squash and then swells slowly
  const grown = (t < DROP ? mix(2.3, 1, (t / DROP) * (t / DROP)) : 1) * (1 + 0.012 * Math.sin(t * 1.3)) * (1 + 0.5 * gone)
  const logoHeight = Math.min(H * 0.62, W * (phone ? 0.46 : 0.48) * HOME_PIECES.logo.height / HOME_PIECES.logo.width), logoWidth = logoHeight * HOME_PIECES.logo.width / HOME_PIECES.logo.height
  const logo = { x: W * (phone ? 0.52 : 0.5), y: H * (phone ? 0.36 : 0.37) + Math.sin(t * 0.9) * H * 0.008, width: logoWidth, height: logoHeight }
  const up = s.art.drift !== 'down', shown = since < BLACK
  const button = buttonPlace(H)
  return <UiEntity uiTransform={{ elementId: 'home-back', positionType: 'absolute', position: { left: 0, top: 0 }, width: '100%', height: '100%', overflow: 'hidden', pointerFilter: 'block' }}>
    {shown && <UiEntity uiTransform={{ elementId: 'home-view', positionType: 'absolute', position: { left: 0, top: 0 }, width: '100%', height: '100%', pointerFilter: 'none' }}
      uiBackground={{ texture: { src: homePicture('back', s.art.drawing, s.prefab) }, textureMode: 'stretch', uvs: [u0, v0, u0, v1, u1, v1, u1, v0] }} />}
    {shown && Array.from({ length: 22 }, (_, i) => {
      const life = (t * (0.05 + 0.05 * ((i * 0.37) % 1)) + i * 0.618) % 1, size = (6 + 18 * ((i * 0.53) % 1)) * H / 1080
      return <UiEntity key={i} uiTransform={{ elementId: `home-spark-${i}`, positionType: 'absolute', position: { left: ((i * 0.271) % 1 + Math.sin(t * 0.7 + i) * 0.012) * W, top: (up ? 1 - life : life) * H }, width: size, height: size, borderRadius: size / 2, pointerFilter: 'none' }}
        uiBackground={{ color: colorOf(s.art.spark, 0.55 * Math.sin(Math.PI * life)) }} />
    })}
    {shown && <Art id="home-hero" name="hero" stands x={heroX} y={H * 1.01 - heroHeight / 2 + Math.sin(t * 1.15) * H * 0.008} width={heroWidth} height={heroHeight} sx={1 - breath} sy={1 + breath} />}
    {shown && <Art id="home-friend" name="friend" stands x={friendX} y={H * 0.57 - hop * H * 0.022} width={friendSize} height={friendSize} sx={1.02 - 0.03 * hop} sy={0.98 + 0.03 * hop} />}
    {shown && (isDrawing(s.art.drawing) ? <Art id="home-logo" name="logo" {...logo} sx={grown * (1 + squash)} sy={grown * (1 - squash)} alpha={clamp(t / 0.15) * (1 - gone)} />
      : <Title title={view.title} {...logo} scale={grown} alpha={clamp(t / 0.15) * (1 - gone)} />)}
    {/* the phone client gives a press to the renderer added last, whatever its zIndex: this one takes the button's too */}
    {shown && t > 1.15 && <UiEntity uiTransform={{ elementId: 'home-press', positionType: 'absolute', position: { left: (W - button.width) / 2, top: (H - button.box.height) / 2 + button.middle - button.height / 2 }, width: button.width, height: button.height, pointerFilter: 'block' }} onMouseDown={press} />}
    {black > 0 && <UiEntity uiTransform={{ elementId: 'home-black', positionType: 'absolute', position: { left: 0, top: 0 }, width: '100%', height: '100%', pointerFilter: 'none' }} uiBackground={{ color: { r: 0.02, g: 0.02, b: 0.04, a: black } }} />}
  </UiEntity>
}

const SAMPLE: HomeScreenView = { title: 'Game', line: 'Collect them all before the time runs out', play: 'Play', onPlay: () => undefined }
/** The button and its line: a window of the shared layout, which hides the phone's touch controls while it is open. */
export function HomeButton() {
  // the editor's mobile check measures it whether it is open or not
  const still = motionStill(), view = s.view ?? (still ? SAMPLE : null)
  if (view === null) return null
  const phone = isMobile(), { height: H } = screen(), t = still ? 9 : now() - s.at, gone = still ? 0 : leaving()
  const since = s.pressedAt === null || still ? -1 : now() - s.pressedAt
  const { box, line, width, height, middle } = buttonPlace(H)
  const beat = still ? 0 : jolt(t % 2.6, 18, 5) * 0.05
  const size = outBack((t - 1.15) / 0.45) * (1 + beat - 0.14 * Math.max(0, jolt(since, 16, 7))) * (1 - gone)
  const font = sceneUiTheme().art?.fonts
  const words = { width: width * 0.66 * size, height: height * 0.62 * size }
  return <UiEntity uiTransform={{ elementId: 'home-window', width: box.width, height: box.height, flexShrink: 0, pointerFilter: 'none' }}>
    {size > 0.02 && <UiEntity uiTransform={{ elementId: 'home-play', positionType: 'absolute', position: { left: (box.width - width * size) / 2, top: middle - height * size / 2 }, width: width * size, height: height * size,
      alignItems: 'center', justifyContent: 'center', pointerFilter: 'block' }}
      uiBackground={{ texture: { src: homePicture('button', s.art.drawing, s.prefab) }, textureMode: 'stretch' }} onMouseDown={press}>
      <DclText id="home-play-text" value={view.play} size={height * 0.36 * size} {...words} color={colorOf(s.art.text)} outline={colorOf(s.art.rim)} rim={0.09} font={font?.title} />
    </UiEntity>}
    {view.line !== undefined && view.line !== '' && t > 1.5 && gone === 0 && <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, top: box.height - line }, width: box.width, height: line, opacity: clamp((t - 1.5) / 0.4), pointerFilter: 'none' }}>
      <DclText id="home-line" value={view.line} size={H * (phone ? 0.042 : 0.028)} width={box.width} height={line} color={colorOf(s.art.text)} outline={colorOf(s.art.rim)} rim={0.09} font={font?.body} />
    </UiEntity>}
  </UiEntity>
}

function press(): void {
  if (s.view !== null && s.pressedAt === null) s.pressedAt = now()
}

function close(): void {
  s.view = null
  s.pressedAt = null
  s.release?.()
  s.release = null
}

/** Only a screen that is drawn holds the player: nothing else would let go. */
function hold(): void {
  if (s.mounted && s.view !== null && !s.started) s.release ??= lockTravel({ disableJump: true })
}

function startTicking(): void {
  if (s.ticking) return
  s.ticking = true
  engine.addSystem(tick)
}

function tick(): void {
  if (s.view === null) return
  if (!s.mounted) {
    if (now() - s.at < UNPLACED) return
    const { onPlay } = s.view
    close()
    console.error('showHomeScreen: there is no Home Screen prefab in the scene, so the game starts without it. Place one.')
    onPlay()
    return
  }
  if (s.pressedAt === null) return
  const since = now() - s.pressedAt
  if (!s.started && since >= BLACK) {
    s.started = true
    s.release?.()
    s.release = null
    s.view.onPlay()
  }
  // onPlay may have opened or hidden the screen itself
  if (s.started && since >= GONE) close()
}

/** Covers the game with its home screen; the player stands still until the button is pressed. With no Home Screen in the scene the game just starts. */
export function showHomeScreen(view: HomeScreenView): void {
  if (s.view === null || s.pressedAt !== null) s.at = now()
  s.view = view
  s.pressedAt = null
  s.started = false
  hold()
  startTicking()
}

/** Takes the screen away at once, without starting the game. */
export function hideHomeScreen(): void { close() }

/** True from showHomeScreen until the game shows again. */
export function homeScreenOpen(): boolean { return s.view !== null }

/** The prefab's script calls this; a game's own scripts do not. */
export function mountHomeScreen(prefab: string, art: HomeArt): void {
  s.prefab = prefab
  s.art = art
  if (s.mounted) return
  s.mounted = true
  if (s.view !== null) s.at = now()
  hold()
  // over every HUD and under the shared layout's windows (10), where the button is
  ReactEcsRenderer.addUiRenderer(engine.addEntity(), HomeBackdrop, { virtualWidth: 1920, virtualHeight: 1080, screenInset: 'none', zIndex: 9 })
  addHudItem('modal', () => <HomeButton />, { open: () => s.view !== null, centred: true })
  startTicking()
}
