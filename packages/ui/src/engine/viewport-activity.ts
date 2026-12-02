import { getHost } from './hosted'

let covered = false
let users = 0
function update(): void { getHost()?.setViewportActive?.(!covered || users > 0) }

export function setViewportCovered(value: boolean): void {
  covered = value
  update()
}

export async function withActiveViewport<T>(run: () => Promise<T>): Promise<T> {
  users++
  try {
    update()
    return await run()
  } finally {
    users--
    update()
  }
}
