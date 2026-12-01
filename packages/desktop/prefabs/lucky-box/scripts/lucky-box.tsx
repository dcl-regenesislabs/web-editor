import ReactEcs from '@dcl/sdk/react-ecs'
import { engine, InputAction, MeshCollider, MeshRenderer, pointerEventsSystem, Transform, type Entity } from '@dcl/sdk/ecs'
import { Quaternion } from '@dcl/sdk/math'
import { isServer } from '@dcl/sdk/network'
import { sceneUiTheme } from '~runtime/uiTheme'
import { UiNotice } from '~runtime/uiComponents'
import { addHudItem, HUD_COLUMN_WIDTH } from '~runtime/hudLayout'
import { CLOSED_BOX, findHinge, lidDegrees, messageLines, press, tick, type BoxState } from './pure/box'

const MAX_DISTANCE = 8

export class LuckyBox {
  private state: BoxState = CLOSED_BOX
  private hinge: Entity | null = null
  private closedRotation = Quaternion.Identity()
  private drawnDegrees = 0
  private removeHud: (() => void) | null = null
  private clickable: Entity[] = []

  constructor(
    public src: string,
    public entity: Entity,
    /** One of these lines shows on screen for 3 seconds each time the box opens. */
    public messages: string[] = ['Lucky you!', 'Try again later', 'Today is your day'],
    /** Seconds the box stays open before it closes; clicks before then do nothing. */
    public cooldown: number = 5
  ) {}

  start(): void {
    if (isServer()) { return }
    const children = this.childrenOf(this.entity)
    this.hinge = findHinge(children.map((child) => ({
      id: child,
      drawn: MeshRenderer.has(child) || MeshCollider.has(child),
      hasChildren: this.childrenOf(child).length > 0
    })))
    if (this.hinge !== null) {
      const { x, y, z, w } = Transform.get(this.hinge).rotation
      this.closedRotation = Quaternion.create(x, y, z, w)
    }
    this.clickable = [...children, ...(this.hinge === null ? [] : this.childrenOf(this.hinge))].filter((child) => MeshCollider.has(child))
    for (const part of this.clickable) {
      pointerEventsSystem.onPointerDown(
        { entity: part, opts: { button: InputAction.IA_POINTER, hoverText: 'Open', maxDistance: MAX_DISTANCE } },
        () => { this.state = press(this.state, messageLines(this.messages), this.cooldown, Math.random()) }
      )
    }
    this.removeHud = addHudItem('top', () => this.render())
  }

  update(dt: number): void {
    if (isServer()) { return }
    this.state = tick(this.state, dt)
    const degrees = lidDegrees(this.state.openness)
    if (this.hinge === null || degrees === this.drawnDegrees) return
    this.drawnDegrees = degrees
    const transform = Transform.getMutableOrNull(this.hinge)
    if (transform !== null) transform.rotation = Quaternion.multiply(this.closedRotation, Quaternion.fromEulerDegrees(-degrees, 0, 0))
  }

  detach(): void {
    this.removeHud?.()
    this.removeHud = null
    for (const part of this.clickable) pointerEventsSystem.removeOnPointerDown(part)
    this.clickable = []
    this.state = CLOSED_BOX
    const transform = this.hinge === null ? null : Transform.getMutableOrNull(this.hinge)
    if (transform !== null) transform.rotation = this.closedRotation
    this.drawnDegrees = 0
  }

  private childrenOf(parent: Entity): Entity[] {
    const out: Entity[] = []
    for (const [child, transform] of engine.getEntitiesWith(Transform)) if (transform.parent === parent) out.push(child)
    return out
  }

  private render(): ReactEcs.JSX.Element | null {
    if (this.state.text === '') return null
    return <UiNotice theme={sceneUiTheme()} text={this.state.text} uiTransform={{ width: HUD_COLUMN_WIDTH }} />
  }
}
