import { SkyboxTime, engine, type Entity } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'

export class ComparisonLighting {
  constructor(public src: string, public entity: Entity, public fixedTime: number = 43200) {}

  start(): void {
    if (!isServer()) SkyboxTime.createOrReplace(engine.RootEntity, { fixedTime: this.fixedTime })
  }
}
