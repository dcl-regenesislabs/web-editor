import { bank, supplies, awning, spire } from './landmarks.js'
import { flora, lamps, pennants } from './scenery.js'
import { gallery, telescope, owl } from './clockwork.js'
import { chest, lid, token, lighthouse, ship, crypt, grave, revenant } from './relics.js'

export const generators = {
  bank,
  supplies,
  awning,
  spire,
  flora,
  lamps,
  pennants,
  gallery,
  telescope,
  owl,
  chest,
  lid,
  token,
  lighthouse,
  ship,
  crypt,
  grave,
  revenant,
  warden: (d, p) => revenant(d, p, true)
}
export const seconds = { revenant: 1.33, warden: 1.78, telescope: 12, gallery: 24, owl: 7, token: 3, lighthouse: 4 }
