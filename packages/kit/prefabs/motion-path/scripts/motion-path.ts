import { Entity, Transform } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { isServer } from '@dcl/sdk/network'

const SEGMENTS = 128
const STEP = (2 * Math.PI) / SEGMENTS

export class MotionPath {
  private center = Vector3.Zero()
  private orientation = Quaternion.Identity()
  private distances: number[] = []
  private travel = 0

  constructor(
    public src: string,
    public entity: Entity,
    public pattern: 'orbit' | 'eight' = 'orbit',
    /** Full side-to-side span in metres. */
    public width: number = 4,
    /** Full front-to-back span in metres. */
    public depth: number = 3,
    /** Height above and below the center. Leave zero for level ground. */
    public lift: number = 0,
    /** Travel speed in metres per second. */
    public speed: number = 1,
    /** Starting fraction of a lap from 0 to 1. */
    public phase: number = 0,
    /** Turn a model facing local -Z along the path. */
    public faceTravel: boolean = true
  ) {}

  private point(t: number) {
    const x = Math.sin(t) * this.width * 0.5
    const z = (this.pattern === 'eight' ? Math.sin(2 * t) : Math.cos(t)) * this.depth * 0.5
    return Vector3.create(x, this.lift * Math.sin(2 * t), z)
  }

  start(): void {
    if (isServer() || this.distances.length) return
    if (
      ![this.width, this.depth, this.lift, this.speed, this.phase].every(Number.isFinite) ||
      this.width <= 0 ||
      this.depth <= 0 ||
      this.speed < 0
    )
      return
    const pose = Transform.get(this.entity)
    this.center = Vector3.clone(pose.position)
    this.orientation = Quaternion.create(pose.rotation.x, pose.rotation.y, pose.rotation.z, pose.rotation.w)
    const distances = [0]
    let last = this.point(0)
    for (let i = 1; i <= SEGMENTS; i++) {
      const next = this.point(i * STEP)
      distances.push(distances[i - 1] + Vector3.distance(last, next))
      last = next
    }
    const length = distances[SEGMENTS]
    if (!Number.isFinite(length) || length < 0.001) return
    this.distances = distances
    this.travel = (((this.phase % 1) + 1) % 1) * length
    this.update(0)
  }

  update(dt: number): void {
    if (!this.distances.length || !Number.isFinite(dt) || dt < 0) return
    const length = this.distances[SEGMENTS]
    this.travel = (this.travel + ((dt * this.speed) % length)) % length
    let lo = 0,
      hi = SEGMENTS
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (this.distances[mid] > this.travel) hi = mid
      else lo = mid
    }
    const fraction = (this.travel - this.distances[lo]) / (this.distances[hi] - this.distances[lo])
    const t = (lo + fraction) * STEP
    const pose = Transform.getMutable(this.entity)
    pose.position = Vector3.add(this.center, Vector3.rotate(this.point(t), this.orientation))
    if (this.faceTravel) {
      const reverse = Vector3.subtract(this.point(t - 0.001), this.point(t + 0.001))
      pose.rotation = Quaternion.multiply(this.orientation, Quaternion.lookRotation(reverse))
    }
  }
}
