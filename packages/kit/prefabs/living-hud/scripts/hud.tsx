// A HUD made of things from the game's world instead of bars and boxes: a vessel that empties, a strip that something
// eats, marks that fill, a curtain that comes down in danger and a parcel that opens into the results.
//
//   setLivingHud({ health: { now, max }, time: { left, total }, goal: { got, of } })
//     what is true now, every frame during play; leave out the parts the game does not have, null hides it all
//   flyToken(position, slot)     something was collected there: it flies to its mark (`slot` counts from 0)
//   showLivingResult({ won, title, detail, score, unit, got, of, again, onAgain })   the end of a run
//   hideLivingResult()
import ReactEcs, { ReactEcsRenderer, UiEntity } from '@dcl/sdk/react-ecs'
import { engine, Transform, UiCanvasInformation } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { isMobile } from '@dcl/sdk/platform'
import { DclText } from '~runtime/dclText'
import { addHudItem } from '~runtime/hudLayout'
import { edgesAt, livingPicture, readFace, readLevel, type Face, type LivingPiece, type VesselLevel } from '~runtime/pure/livingArt'
import { PHONE_SCREEN_INSET } from '~runtime/pure/phoneControls'
import { lineRoom } from '~runtime/pure/textFit'
import { motionStill } from '~runtime/uiMotion'
import { sceneUiTheme } from '~runtime/uiTheme'

export interface LivingHudValues {
  health?: { now: number; max: number }
  time?: { left: number; total: number }
  goal?: { got: number; of: number }
}
export interface LivingResult {
  won: boolean
  title: string
  detail?: string
  score?: number
  /** The word after the score, such as "pts". */
  unit?: string
  got?: number
  of?: number
  again: string
  onAgain(): void
}
export interface LivingArt { drawing: string; text: string; accent: string; light: string; rim: string; liquid: string; level: string; face: string }

interface Color { r: number; g: number; b: number; a: number }
const CLEAR_LEVEL: VesselLevel = { top: 0.1, foot: 0.95, edges: [[0.1, 0.9], [0.1, 0.9]] }
const CLEAR_FACE: Face = { left: 0.18, top: 0.2, right: 0.82, foot: 0.8 }
const FOV = 60 * Math.PI / 180
const FLIGHT = 0.75
// a loss smaller than this is a slow drain (air, hunger), not a hit
const HIT = 0.04
const LOW = 0.4
// more marks than this do not fit in a row: one mark and "3/40" instead
const MOST_MARKS = 12
// on a phone: clear of the notch at the top, and the results also below the explorer's buttons
const PHONE_TOP = PHONE_SCREEN_INSET.top + 8
const PHONE_RESULT_DOWN = 48
// the results' moments, in seconds: the parcel lands, shakes, bursts open
const LANDED = 0.45
const OPENED = 1.35

interface State {
  prefab: string
  drawing: string
  level: VesselLevel
  face: Face
  colors: Record<'text' | 'accent' | 'light' | 'rim' | 'liquid', Color>
  hud: LivingHudValues | null
  result: LivingResult | null
  resultAt: number
  hitAt: number
  health: number
  shownHealth: number
  gotAt: number[]
  flights: Array<{ from: { x: number; y: number }; slot: number; at: number }>
  mounted: boolean
}
const KEY = '__dclLivingHud_v1'
const store = globalThis as unknown as Record<string, State | undefined>
const white: Color = { r: 1, g: 1, b: 1, a: 1 }
const s: State = store[KEY] ??= {
  prefab: '', drawing: '', level: CLEAR_LEVEL, face: CLEAR_FACE, colors: { text: white, accent: white, light: white, rim: white, liquid: white },
  hud: null, result: null, resultAt: 0, hitAt: -9, health: 1, shownHealth: 1, gotAt: [], flights: [], mounted: false
}

const now = (): number => Date.now() / 1000
const clamp = (v: number): number => Math.max(0, Math.min(1, v))
const mix = (a: number, b: number, t: number): number => a + (b - a) * t
const outBack = (t: number): number => { const p = clamp(t) - 1; return 1 + 2.7 * p * p * p + 1.7 * p * p }
// a jolt that dies out: 1 at the start, swinging through zero
const jolt = (since: number, speed: number, fade: number): number => since < 0 || since > 4 / fade ? 0 : Math.exp(-since * fade) * Math.cos(since * speed)

function colorOf(hex: string): Color {
  const value = /^#[\da-f]{6}$/i.test(hex) ? hex : '#FFFFFF'
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(value.slice(at, at + 2), 16) / 255)
  return { r, g, b, a: 1 }
}

function screen(): { width: number; height: number } {
  const canvas = UiCanvasInformation.getOrNull(engine.RootEntity)
  if (canvas === null || canvas.width === 0 || canvas.height === 0) return isMobile() ? { width: 1600, height: 720 } : { width: 1920, height: 1080 }
  // the phone client draws a unit as a pixel of its canvas, whatever the virtual size
  if (isMobile()) return { width: canvas.width, height: canvas.height }
  const scale = Math.min(canvas.width / 1920, canvas.height / 1080)
  return { width: canvas.width / scale, height: canvas.height / scale }
}

// a phone's row sits a little right of the centre, between the explorer's buttons and the right column
const middle = (): number => screen().width * (isMobile() ? 0.53 : 0.5)

type Place = { key?: string | number; k?: number; id: string; left: number; top: number; width: number; height: number }

/** A picture; `k` scales it and its place, `u` and `v` are the parts of it shown. */
function Art(props: Place & { name: LivingPiece; u?: [number, number]; v?: [number, number]; alpha?: number }) {
  const [u0, u1] = props.u ?? [0, 1]
  const [v0, v1] = props.v ?? [0, 1]
  const k = props.k ?? 1
  if (props.width < 1 || props.height < 1) return null
  return <UiEntity uiTransform={{ elementId: props.id, positionType: 'absolute', position: { left: props.left * k, top: props.top * k }, width: props.width * k, height: props.height * k, pointerFilter: 'none' }}
    uiBackground={{ texture: { src: livingPicture(props.name, s.drawing, s.prefab) }, textureMode: 'stretch', uvs: [u0, v0, u0, v1, u1, v1, u1, v0], color: { ...white, a: props.alpha ?? 1 } }} />
}

function Dot(props: { key?: string | number; k?: number; id: string; x: number; y: number; size: number; color: Color }) {
  const k = props.k ?? 1, size = props.size * k
  if (size < 1) return null
  return <UiEntity uiTransform={{ elementId: props.id, positionType: 'absolute', position: { left: props.x * k - size / 2, top: props.y * k - size / 2 }, width: size, height: size, borderRadius: size / 2, pointerFilter: 'none' }}
    uiBackground={{ color: props.color }} />
}

/** Words with a rim, or `plain`: the body font, no rim. */
function Words(props: Place & { value: string; size: number; color?: Color; rim?: Color; plain?: boolean; align?: 'middle-left' }) {
  const k = props.k ?? 1, width = props.width * k, height = props.height * k, fonts = sceneUiTheme().art?.fonts
  const font = props.plain === true ? fonts?.body : fonts?.title, asked = props.size * k
  // a line too long for its place is set smaller, down to half, before DclText would cut it
  const size = asked * Math.max(0.5, Math.min(1, width * 0.98 / Math.max(1, lineRoom(props.value, asked, { font }))))
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { left: props.left * k, top: props.top * k }, width, height, pointerFilter: 'none' }}>
    <DclText id={props.id} value={props.value} size={size} width={width} height={height} color={props.color ?? s.colors.light} align={props.align}
      outline={props.plain === true ? undefined : props.rim ?? s.colors.rim} rim={0.09} font={font} />
  </UiEntity>
}

function Group(props: { key?: string | number; id: string; children?: ReactEcs.JSX.ReactNode }) {
  return <UiEntity uiTransform={{ elementId: props.id, positionType: 'absolute', position: { left: 0, top: 0 }, width: 1, height: 1, pointerFilter: 'none' }}>{props.children}</UiEntity>
}

/** The thing that eats the strip. Both faces stay drawn, one of them clear: a picture swapped on one box is blank while it loads. */
function Eater(props: Place & { open: boolean; v?: [number, number] }) {
  const { open, id, ...place } = props
  return <Group id={id}>
    <Art {...place} id={`${id}-open`} name="eater_open" alpha={open ? 1 : 0} />
    <Art {...place} id={`${id}-closed`} name="eater_closed" alpha={open ? 0 : 1} />
  </Group>
}

// ---- health: a vessel that empties ----
function Vessel(props: { left: number; top: number; width: number }) {
  const t = now(), width = props.width, height = width * 380 / 320, since = t - s.hitAt, share = clamp(s.shownHealth)
  const low = share < 0.3
  const shake = 16 * jolt(since, 46, 6) + (low ? 2 * Math.sin(t * 24) : 0)
  const grow = 1 + 0.12 * Math.max(0, jolt(since, 9, 5)) + (low ? 0.03 * Math.sin(t * 7) : 0)
  const w = width * grow, h = height * grow, left = props.left + shake - (w - width) / 2, top = props.top - (h - height) / 2
  const wave = share > 0.02 && share < 0.98 ? 0.02 * jolt(since, 13, 1.6) + 0.004 * Math.sin(t * 2.2) : 0
  const y = Math.min(s.level.foot, mix(s.level.foot, s.level.top, share) + wave)
  // a full vessel is its whole picture, top and all
  const from = share > 0.985 ? 0 : y
  const [near, far] = edgesAt(s.level, y)
  const thick = h * 0.05 * (1 + 0.9 * Math.abs(jolt(since, 17, 1.8)) + 0.08 * Math.sin(t * 3))
  return <Group id="living-vessel">
    <Art id="living-vessel-empty" name="vessel_empty" left={left} top={top} width={w} height={h} />
    {share > 0 && <Art id="living-vessel-full" name="vessel_full" left={left} top={top + from * h} width={w} height={(1 - from) * h} v={[0, 1 - from]} />}
    {share > 0.03 && from > 0 && <UiEntity uiTransform={{ elementId: 'living-vessel-top', positionType: 'absolute', position: { left: left + near * w, top: top + y * h - thick / 2 }, width: (far - near) * w, height: thick, borderRadius: thick / 2, pointerFilter: 'none' }}
      uiBackground={{ color: s.colors.liquid }} />}
    {since < 0.7 && [0, 1, 2, 3, 4].map((i) => <Dot key={i} id={`living-drop-${i}`} x={left + w / 2 + (i - 2) * since * 190} y={top + h * 0.16 - since * (330 + (i % 2) * 110) + since * since * 900} size={w * 0.085 * (1 - since / 0.7)} color={s.colors.liquid} />)}
  </Group>
}

// ---- time: a strip that something eats ----
function Strip(props: { centre: number; top: number; long: number; left: number; total: number }) {
  const { long, left: seconds, total } = props, t = now(), side = long * 0.25, thick = long * 0.086, phone = isMobile()
  const share = total > 0 ? clamp(seconds / total) : 0, warn = seconds <= 10 && seconds > 0
  const beat = ((seconds % 1) + 1) % 1, open = beat > 0.45
  const left = props.centre - (long + side * 0.7) / 2, body = long * share, end = left + body
  const lunge = open ? 0 : -side * 0.06, bounce = Math.abs(Math.sin(Math.PI * beat)) * side * 0.05, mad = warn ? 4 * Math.sin(t * 40) : 0
  const y = props.top + side * 0.52, crumbs = 1 - beat
  const shown = Math.max(0, Math.ceil(seconds)), text = `${Math.floor(shown / 60)}:${String(shown % 60).padStart(2, '0')}`
  return <Group id="living-clock">
    <Art id="living-strip" name="strip" left={left} top={y - thick / 2} width={body} height={thick} u={[0, body / long]} />
    <Eater id="living-eater" open={open} left={end - side * (open ? 0.2 : 0.06) + lunge + mad} top={props.top - bounce} width={side} height={side} />
    {crumbs < 0.55 && share > 0 && [0, 1, 2, 3].map((i) => <Dot key={i} id={`living-crumb-${i}`} x={end + (i - 2.4) * 68 * crumbs} y={y + thick * 0.3 - 40 * crumbs + (260 + i * 30) * crumbs * crumbs} size={11 - i} color={i % 2 === 0 ? s.colors.accent : s.colors.light} />)}
    <Words id="living-time" value={text} size={(phone ? 44 : 58) * (warn ? 1.1 + 0.2 * beat : 1)} left={left - (phone ? 128 : 176)} top={y - 38} width={phone ? 120 : 170} height={76}
      color={warn ? { r: 1, g: 0.35, b: 0.4, a: 1 } : undefined} />
  </Group>
}

// ---- the goal: marks that fill ----
interface Row { left: number; top: number; size: number; step: number }
function rowOf(of: number): Row {
  const phone = isMobile(), marks = of > MOST_MARKS ? 1 : of, timed = s.hud?.time !== undefined
  const step = phone ? Math.min(62, 480 / marks) : Math.min(104, 832 / marks)
  const wide = of > MOST_MARKS ? step * 2.6 : step * marks
  return { left: middle() - wide / 2, top: timed ? phone ? PHONE_TOP + 124 : 218 : phone ? PHONE_TOP + 24 : 64, size: step * 0.92, step }
}
const slotOf = (row: Row, slot: number, of: number): number => row.left + row.step * ((of > MOST_MARKS ? 0 : slot) + 0.5)

function Marks(props: { got: number; of: number }) {
  const { got, of } = props, t = now(), row = rowOf(of), high = row.size * 0.75, many = of > MOST_MARKS
  const flying = new Set(s.flights.map((flight) => flight.slot))
  return <Group id="living-marks">
    {Array.from({ length: many ? 1 : of }, (_, i) => {
      const last = many ? Math.max(0, got - 1) : i
      const full = many ? got > s.flights.length : i < got && !flying.has(i), since = t - (s.gotAt[last] ?? -9)
      const size = full ? 1 + 0.55 * Math.max(0, jolt(since, 14, 5)) : 0.92
      const x = row.left + row.step * (i + 0.5), y = row.top + 4 * Math.sin(t * 2 + i * 0.8)
      const box = { left: x - row.size * size / 2, top: y - high * size / 2, width: row.size * size, height: high * size }
      return <Group key={i} id={`living-mark-${i}`}>
        <Art {...box} id={`living-mark-${i}-empty`} name="token_empty" alpha={full ? 0 : 0.85} />
        <Art {...box} id={`living-mark-${i}-full`} name="token" alpha={full ? 1 : 0} />
        {full && since < 0.5 && [0, 1, 2, 3, 4, 5].map((j) => <Dot key={j} id={`living-spark-${i}-${j}`} x={x + Math.cos(j * 1.05) * 182 * since} y={y + Math.sin(j * 1.05) * 182 * since} size={13 * (1 - since * 2)} color={j % 2 === 0 ? s.colors.light : s.colors.accent} />)}
      </Group>
    })}
    {many && <Words id="living-count" value={`${got}/${of}`} size={row.size * 0.5} left={row.left + row.step * 1.1} top={row.top - row.size * 0.4} width={row.step * 1.8} height={row.size * 0.8} align="middle-left" />}
  </Group>
}

function Flights(props: { of: number }) {
  const t = now(), row = rowOf(props.of)
  return <Group id="living-flights">
    {s.flights.map((flight) => [0.12, 0.06, 0].map((late, ghost) => {
      const p = clamp((t - flight.at) / FLIGHT - late), eased = p * p * (3 - 2 * p)
      const x = mix(flight.from.x, slotOf(row, flight.slot, props.of), eased), y = mix(flight.from.y, row.top, eased) - Math.sin(Math.PI * eased) * 90
      const size = mix(230, row.size, eased) * (1 + 0.35 * Math.sin(Math.PI * p)) * (1 - late * 2), flat = size * 0.75 * (0.75 + 0.25 * Math.cos(p * 18))
      return <Art key={`${flight.slot}-${ghost}`} id={`living-flight-${flight.slot}-${ghost}`} name="token" left={x - size / 2} top={y - flat / 2} width={size} height={flat} alpha={ghost === 2 ? 1 : 0.25 + ghost * 0.15} />
    }))}
  </Group>
}

// ---- danger: a curtain down the screen ----
export function LivingCurtain() {
  if (s.hud?.health === undefined || s.result !== null) return null
  const t = now(), { width } = screen(), hit = 0.45 * Math.max(0, 1 - (t - s.hitAt) / 0.9), low = s.shownHealth < LOW ? mix(0.9, 0.35, s.shownHealth / LOW) : 0
  const share = Math.max(hit, low)
  if (share <= 0) return null
  const high = width * 0.24
  return <Art id="living-curtain" name="curtain" left={0} top={-high + high * share + 5 * Math.sin(t * 1.7)} width={width} height={high} />
}

export function LivingScreen() {
  const hud = s.hud, phone = isMobile()
  if (hud === null || s.result !== null) return null
  const goal = hud.goal !== undefined && hud.goal.of > 0 ? hud.goal : undefined
  return <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%', pointerFilter: 'none' }}>
    {hud.health !== undefined && <Vessel left={phone ? 195 : 44} top={phone ? 190 : 36} width={phone ? 150 : 210} />}
    {hud.time !== undefined && <Strip centre={middle()} top={phone ? PHONE_TOP : 14} long={phone ? 380 : 620} left={hud.time.left} total={hud.time.total} />}
    {goal !== undefined && <Marks got={goal.got} of={goal.of} />}
    {goal !== undefined && <Flights of={goal.of} />}
  </UiEntity>
}

// ---- the end: a parcel that opens ----
const RESULT = { width: 1240, height: 860 }
const SAMPLE: LivingResult = { won: true, title: 'You did it!', detail: 'Best 1200', score: 1200, unit: 'pts', got: 6, of: 8, again: 'Play again', onAgain: () => undefined }
export function LivingResults() {
  // the editor's mobile check measures the window without a run having ended
  const still = motionStill(), result = s.result ?? (still ? SAMPLE : null)
  if (result === null) return null
  const t = still ? 60 : now() - s.resultAt, k = isMobile() ? 0.78 : 1, cx = RESULT.width / 2, cy = 390 + (isMobile() ? PHONE_RESULT_DOWN : 0)
  const box = { elementId: 'living-result', width: RESULT.width * k, height: RESULT.height * k, flexShrink: 0, pointerFilter: 'none' } as const
  if (t < OPENED) {
    const land = outBack(t / LANDED), rage = clamp((t - LANDED) / (OPENED - LANDED)), high = 580 * land * (1 + 0.16 * rage * rage), wide = high * 380 / 570
    return <UiEntity uiTransform={box}>
      <Art k={k} id="living-result-parcel" name="parcel" left={cx - wide / 2 + rage * 22 * Math.sin(t * 52)} top={cy - high / 2 - (1 - clamp(t / LANDED)) * 700 + rage * 9 * Math.cos(t * 61)} width={wide} height={high} />
    </UiEntity>
  }
  const open = t - OPENED, unfold = outBack(open / 0.4), wide = 1180 * mix(0.35, 1, unfold), high = 599 * mix(0.55, 1, unfold), top = cy - high / 2
  const goal = result.of ?? 0, many = goal > MOST_MARKS, of = many ? 0 : goal, got = result.got ?? 0
  const counted = Math.round((result.score ?? 0) * clamp((open - 0.5) / 0.8)), inside = open > 0.28
  const side = 200, peek = outBack((open - 0.7) / 0.35), press = still ? 1 : 1 + 0.03 * Math.sin(open * 5)
  // the words, one line under the other, as large as the parcel's face lets them be; the button hangs over its foot
  const room = { left: cx - 590 + 1180 * s.face.left, top: cy - 299 + 599 * s.face.top, width: 1180 * (s.face.right - s.face.left), foot: Math.min(cy - 299 + 599 * s.face.foot, cy + 200) }
  const lines = { title: 92, detail: result.detail === undefined ? 0 : 46, marks: goal === 0 ? 0 : 84, score: result.score === undefined ? 0 : 80 }
  const all = lines.title + lines.detail + lines.marks + lines.score, fit = Math.min(1.15, (room.foot - room.top) / all)
  const middleX = room.left + room.width / 2, wideText = room.width * 0.94, first = (room.top + room.foot - all * fit) / 2
  const at = { title: first, detail: first + lines.title * fit, marks: first + (lines.title + lines.detail) * fit, score: first + (lines.title + lines.detail + lines.marks) * fit }
  const step = Math.min(92 * fit, wideText / Math.max(1, of))
  return <UiEntity uiTransform={box}>
    {open > 0.7 && peek > 0 && <Eater k={k} id="living-result-eater" open={result.won || Math.floor(open * 3) % 2 === 1} left={cx + 170} top={top + 72 - side * peek} width={side} height={side * clamp(peek)} v={[1 - clamp(peek), 1]} />}
    <Art k={k} id="living-result-panel" name="panel" left={cx - wide / 2} top={top} width={wide} height={high} />
    {open < 0.9 && Array.from({ length: 18 }, (_, i) => {
      const angle = i * 0.349, far = 1150 * (1 - Math.exp(-open * 5)) * (0.7 + (i % 4) * 0.14), size = (i % 3 === 0 ? 110 : 26) * (1 - open / 0.9)
      const x = cx + Math.cos(angle) * far, y = cy + Math.sin(angle) * far * 0.6 + open * open * 380
      return i % 3 === 0 ? <Art k={k} key={i} id={`living-burst-${i}`} name="token" left={x - size / 2} top={y - size * 0.375} width={size} height={size * 0.75} />
        : <Dot k={k} key={i} id={`living-burst-${i}`} x={x} y={y} size={size} color={i % 2 === 0 ? s.colors.accent : s.colors.light} />
    })}
    {inside && <Words k={k} id="living-result-title" value={result.title} size={70 * fit * outBack((open - 0.28) / 0.3)} left={middleX - wideText / 2} top={at.title} width={wideText} height={lines.title * fit} color={s.colors.accent} rim={s.colors.light} />}
    {inside && result.detail !== undefined && <Words k={k} id="living-result-detail" value={result.detail} size={32 * fit} left={middleX - wideText / 2} top={at.detail} width={wideText} height={lines.detail * fit} color={s.colors.text} plain />}
    {inside && Array.from({ length: of }, (_, i) => {
      const since = open - 0.55 - i * 0.09, full = i < got && since > 0, size = step * 0.92 * (full ? 1 + 0.5 * Math.max(0, jolt(since, 14, 6)) : 0.92)
      return <Art k={k} key={i} id={`living-result-mark-${i}-${full ? 'full' : 'empty'}`} name={full ? 'token' : 'token_empty'} left={middleX + (i + 0.5 - of / 2) * step - size / 2} top={at.marks + lines.marks * fit / 2 - size * 0.375} width={size} height={size * 0.75} />
    })}
    {inside && many && <Art k={k} id="living-result-mark" name={got > 0 ? 'token' : 'token_empty'} left={middleX - 118 * fit} top={at.marks + 6 * fit} width={96 * fit} height={72 * fit} />}
    {inside && many && <Words k={k} id="living-result-count" value={`${got}/${goal}`} size={52 * fit} left={middleX - 10 * fit} top={at.marks} width={200 * fit} height={lines.marks * fit} align="middle-left" />}
    {inside && result.score !== undefined && <Words k={k} id="living-result-score" value={`${counted}${result.unit === undefined ? '' : ` ${result.unit}`}`} size={62 * fit} left={middleX - wideText / 2} top={at.score} width={wideText} height={lines.score * fit} />}
    {open > 0.5 && <UiEntity uiTransform={{ elementId: 'living-result-again', positionType: 'absolute', position: { left: (cx - 250 * press) * k, top: (top + high - 92) * k }, width: 500 * press * k, height: 117 * press * k, alignItems: 'center', justifyContent: 'center', pointerFilter: 'block' }}
      uiBackground={{ texture: { src: livingPicture('button', s.drawing, s.prefab) }, textureMode: 'stretch' }} onMouseDown={() => { hideLivingResult(); result.onAgain() }}>
      <DclText id="living-result-again-text" value={result.again} size={38 * k} width={290 * k} height={70 * k} color={s.colors.light} outline={s.colors.rim} font={sceneUiTheme().art?.fonts.title} />
    </UiEntity>}
  </UiEntity>
}

// ---- what the game calls ----

/** What is true now, every frame during play. Parts left out are not drawn; null hides the HUD (a menu, a countdown). */
export function setLivingHud(hud: LivingHudValues | null): void {
  const got = hud?.goal?.got ?? 0
  if (hud !== null && got < (s.hud?.goal?.got ?? 0)) { s.gotAt = []; s.flights = [] }
  if (hud?.health !== undefined) {
    const health = hud.health.max > 0 ? clamp(hud.health.now / hud.health.max) : 0
    if (s.hud?.health !== undefined && s.health - health >= HIT) s.hitAt = now()
    s.health = health
  }
  s.hud = hud
}

/** Something was collected at this place in the world: it flies to its mark. Call it as the count goes up; `slot` is its number, from 0. */
export function flyToken(at: Vector3, slot: number): void {
  const { width, height } = screen(), camera = Transform.getOrNull(engine.CameraEntity)
  let from = { x: width / 2, y: height * 0.62 }
  if (camera !== null) {
    const seen = Vector3.rotate(Vector3.subtract(at, camera.position), Quaternion.create(-camera.rotation.x, -camera.rotation.y, -camera.rotation.z, camera.rotation.w))
    if (seen.z > 0.5) {
      const unit = height / 2 / Math.tan(FOV / 2)
      from = { x: Math.max(60, Math.min(width - 60, width / 2 + seen.x / seen.z * unit)), y: Math.max(60, Math.min(height - 60, height / 2 - seen.y / seen.z * unit)) }
    }
  }
  s.flights.push({ from, slot, at: now() })
}

/** The end of a run: the parcel drops in, shakes and opens into the results. Its button closes them and calls onAgain. */
export function showLivingResult(result: LivingResult): void {
  s.result = result
  s.resultAt = now()
}

export function hideLivingResult(): void { s.result = null }

/** A flight that arrived fills its mark, whether or not anything is drawn. */
function land(): void {
  const t = now()
  for (const flight of s.flights) if (t - flight.at >= FLIGHT) s.gotAt[flight.slot] = t
  if (s.flights.some((flight) => t - flight.at >= FLIGHT)) s.flights = s.flights.filter((flight) => t - flight.at < FLIGHT)
}

/** The prefab's script calls this; a game's own scripts do not. */
export function mountLivingHud(prefab: string, art: LivingArt): void {
  s.prefab = prefab
  s.drawing = art.drawing
  s.level = readLevel(art.level) ?? CLEAR_LEVEL
  s.face = readFace(art.face) ?? CLEAR_FACE
  s.colors = { text: colorOf(art.text), accent: colorOf(art.accent), light: colorOf(art.light), rim: colorOf(art.rim), liquid: colorOf(art.liquid) }
  if (s.mounted) return
  s.mounted = true
  const canvas = { virtualWidth: 1920, virtualHeight: 1080, screenInset: 'none' } as const
  // behind every other HUD: it must never cover a score
  ReactEcsRenderer.addUiRenderer(engine.addEntity(), LivingCurtain, { ...canvas, zIndex: -1 })
  ReactEcsRenderer.addUiRenderer(engine.addEntity(), LivingScreen, canvas)
  addHudItem('modal', () => <LivingResults />, { open: () => s.result !== null, centred: true })
  engine.addSystem((dt) => {
    land()
    s.shownHealth += (s.health - s.shownHealth) * Math.min(1, dt * 5)
  })
}
