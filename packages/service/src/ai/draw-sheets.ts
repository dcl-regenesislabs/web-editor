import type { PictureData } from './images.ts'
import type { WalletImages } from './thumbnail.ts'
import { TELL } from './ui-style.ts'

/** Drawings one sheet may spend: each one after the first is told what the checks found wrong. */
const TRIES = 2

/** Draws every sheet at once, each until `check` finds nothing wrong with it. Answers with how many drawings it took,
 *  and why there is no result when a sheet never passed. */
export async function drawSheets<Sheet extends string>(sheets: readonly Sheet[], promptOf: (sheet: Sheet, problems: string[]) => string,
  check: (sheet: Sheet, picture: PictureData) => Promise<string[]>, images: Pick<WalletImages, 'refusal' | 'generate'>, signal?: AbortSignal): Promise<{ drawings: number; failed?: string }> {
  // they are drawn at the same time, so the day has to have room for all of them before the first
  const short = await images.refusal(sheets.length)
  if (short !== null) return { drawings: 0, failed: `${short} ${TELL}` }
  let drawings = 0
  const draw = async (sheet: Sheet): Promise<string | undefined> => {
    let problems: string[] = []
    for (let attempt = 1; attempt <= TRIES; attempt++) {
      const refused = attempt > 1 ? await images.refusal() : null
      if (refused !== null) return `${refused} ${TELL}`
      let picture: PictureData
      drawings++
      try {
        picture = await images.generate({ prompt: promptOf(sheet, problems), references: [], format: 'png' }, signal)
      } catch (error) {
        if (signal?.aborted === true) throw error
        return `${error instanceof Error ? error.message : String(error)} ${TELL}`
      }
      problems = await check(sheet, picture)
      if (problems.length === 0) return undefined
    }
    return `No drawing passed the checks: ${problems.join(' ')}`
  }
  const failed = (await Promise.all(sheets.map(draw))).find((why) => why !== undefined)
  return { drawings, ...(failed === undefined ? {} : { failed }) }
}
