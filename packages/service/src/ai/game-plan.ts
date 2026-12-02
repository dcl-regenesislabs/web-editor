import { Type } from '@earendil-works/pi-ai'

const sentence = Type.String({ minLength: 1, maxLength: 1000 })
// A brief and nothing else. A plan saved by an earlier service also carries checks and model lists: nothing reads them now.
export const GAME_PLAN_SCHEMA = Type.Object({ loop: sentence, controls: sentence, camera: sentence, style: sentence, feedback: sentence })

export const GAME_PLAN_DESCRIPTION = 'Record the design brief before building a new game or substantially redesigning one: ' +
  'one representative loop, the controls, the camera, the visual style and the feedback. For sustained manual work, name the worker motion and tool contact; ' +
  'for automatic processes, name the mechanism or material that moves. It is a brief only: it declares no checks and lists no models. ' +
  'Do not use it for a static scene or an isolated visual edit.'

export const GAME_PLAN_RECORDED = 'Brief recorded. Place the stand-ins, order every model the game needs in one build_models call, ' +
  'and write the whole game while they build.'

export const GAME_PLAN_RULE = `For a new game or substantial redesign, call plan_game before implementation. Infer its brief from the creator's
request: one representative loop, controls, camera, style and visible feedback. The brief is a design decision, not a test plan:
it declares no checks, and no model waits for it. Then build the whole requested game and validate it once, as VALIDATE, DON'T PLAY says.`
