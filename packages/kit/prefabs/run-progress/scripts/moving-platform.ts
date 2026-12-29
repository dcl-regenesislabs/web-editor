import { Transform, type Entity } from '@dcl/sdk/ecs'
import { elapsedSeconds, platformAt } from '~runtime/sharedMotion'

export class MovingPlatform {
  private origin: { x: number; y: number; z: number } | null = null

  constructor(
    public src: string,
    public entity: Entity,
    public axis: 'x' | 'y' | 'z' = 'x',
    public distance: number = 2,
    public periodSeconds: number = 6
  ) {}

  start(): void {
    const transform = Transform.getOrNull(this.entity)
    if (transform !== null) this.origin = { ...transform.position }
  }

  update(): void {
    if (this.origin === null || !['x', 'y', 'z'].includes(this.axis)) return
    const transform = Transform.getMutableOrNull(this.entity)
    if (transform === null) return
    const path = {
      axis: this.axis,
      periodSeconds: Number.isFinite(this.periodSeconds) ? Math.max(2, this.periodSeconds) : 6,
      distance: Number.isFinite(this.distance) ? Math.max(0, Math.min(16, this.distance)) : 0
    }
    transform.position[this.axis] = platformAt(this.origin, path, elapsedSeconds(0)).position[this.axis]
  }
}
