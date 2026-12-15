import { engine, Entity, GlobalLight, SkyboxTime } from '@dcl/sdk/ecs'
import { Color3, Vector3 } from '@dcl/sdk/math'
import { isServer } from '@dcl/sdk/network'

type Mood = { hour: number; ambient: string; brightness: number }

// The ambient colour tints everything the sun does not reach, so it carries most of a mood
const MOODS: Record<string, Mood> = {
  day: { hour: 12, ambient: '#ffffff', brightness: 1 },
  morning: { hour: 8.5, ambient: '#dfe8ff', brightness: 0.95 },
  golden: { hour: 17, ambient: '#ffd9a8', brightness: 1.1 },
  dusk: { hour: 19, ambient: '#c890a8', brightness: 0.85 },
  night: { hour: 23, ambient: '#6a7cc0', brightness: 0.7 },
  snow: { hour: 10, ambient: '#d8e8ff', brightness: 1.15 },
  desert: { hour: 13, ambient: '#ffe6c0', brightness: 1.2 },
  spooky: { hour: 20, ambient: '#7f9a88', brightness: 0.6 },
  alien: { hour: 18.5, ambient: '#c89cff', brightness: 1 }
}

const HEX = /^#?([0-9a-f]{6})$/i

function color(value: string, fallback: string): Color3 {
  const m = HEX.exec(value.trim()) ?? HEX.exec(fallback)
  const n = m === null ? 0xffffff : parseInt(m[1], 16)
  return Color3.create(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}

function isSet(value: number): boolean {
  return Number.isFinite(value) && value >= 0
}

export class Sky {
  constructor(
    public src: string,
    public entity: Entity,
    /** The mood: day, morning, golden, dusk, night, snow, desert, spooky or alien */ public mood: string = 'golden',
    /** Hour of the day, 0 to 24, to move the sun; -1 keeps the mood's hour */ public hour: number = -1,
    /** Colour of the light in the shadows, as #rrggbb; empty keeps the mood's */ public ambient: string = '',
    /** How bright the shadows are, 0.2 to 2; -1 keeps the mood's */ public brightness: number = -1,
    /** Compass bearing the sunlight comes from, 0 to 360 (0 = from +z); -1 lets the hour place the sun */ public sunFrom: number = -1
  ) {}

  start(): void {
    if (isServer()) return
    const name = this.mood.trim().toLowerCase()
    const mood = Object.prototype.hasOwnProperty.call(MOODS, name) ? MOODS[name] : MOODS.golden
    const hour = isSet(this.hour) ? Math.min(24, this.hour) : mood.hour
    SkyboxTime.createOrReplace(engine.RootEntity, { fixedTime: Math.round((hour % 24) * 3600) })
    const brightness = isSet(this.brightness) ? Math.max(0.2, Math.min(2, this.brightness)) : mood.brightness
    GlobalLight.createOrReplace(engine.RootEntity, {
      ambientColor: color(this.ambient, mood.ambient),
      ambientBrightness: brightness,
      ...(isSet(this.sunFrom) ? { direction: this.sunDirection(hour) } : {})
    })
  }

  // the light shines away from its bearing and down at the angle the hour gives the sun
  private sunDirection(hour: number): Vector3 {
    const bearing = (this.sunFrom % 360) * Math.PI / 180
    const height = Math.max(10, 60 * Math.sin(Math.PI * Math.max(0, Math.min(1, (hour - 6) / 12)))) * Math.PI / 180
    return Vector3.normalize(Vector3.create(-Math.sin(bearing) * Math.cos(height), -Math.sin(height), -Math.cos(bearing) * Math.cos(height)))
  }
}
