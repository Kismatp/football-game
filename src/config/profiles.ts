import type { PlayerProfile, TeamProfile } from '../sim/types'

/** Prototype defaults. A future player/club database supplies these instead. */
export const DEFAULT_PLAYER: PlayerProfile = {
  id: 'keeper-01',
  name: 'Academy Keeper',
  shirtNumber: 1,
  attributes: { diving: 60, reach: 60, handling: 60, footwork: 60 },
  look: { skin: '#e3a67c', hair: '#e8bd4a', gloves: '#19c7a3' },
}

export const DEFAULT_TEAM: TeamProfile = {
  id: 'academy',
  name: 'Football Academy',
  kit: { shirt: '#ff7a1a', trim: '#10243a', shorts: '#10243a', socks: '#ff7a1a' },
}
