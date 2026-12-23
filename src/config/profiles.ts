import type { PlayerProfile, TeamProfile } from '../sim/types'

/** Prototype defaults. A future player/club database supplies these instead. */
export const DEFAULT_PLAYER: PlayerProfile = {
  id: 'player-01',
  name: 'Academy Player',
  shirtNumber: 1,
  attributes: { diving: 60, reach: 60, handling: 60, footwork: 60 },
  outfield: { pace: 60, shooting: 60, dribbling: 60, passing: 60 },
  look: { skin: '#e3a67c', hair: '#e8bd4a', gloves: '#19c7a3' },
}

/** The same person, wearing nine. */
export const DEFAULT_STRIKER: PlayerProfile = { ...DEFAULT_PLAYER, shirtNumber: 9 }

const others = (number: number, skin: string, hair: string): PlayerProfile => ({
  ...DEFAULT_PLAYER, id: `other-${number}`, name: `Number ${number}`, shirtNumber: number, look: { skin, hair, gloves: '#ffffff' },
})
export const TEAMMATES = [others(10, '#8a5a3c', '#1d1a1a'), others(7, '#d9a077', '#5a3420')]
export const OPPONENTS = [
  others(4, '#c98d63', '#2a1c14'), others(5, '#f0c19c', '#a8622d'), others(3, '#6f452c', '#15110f'), others(6, '#e0ab83', '#6b6b6b'),
]
export const RIVAL_KEEPER: PlayerProfile = { ...others(1, '#d9a077', '#2a1c14'), look: { skin: '#d9a077', hair: '#2a1c14', gloves: '#ffc83d' } }

const ACADEMY_ORANGE = { shirt: '#ff7a1a', trim: '#10243a', shorts: '#10243a', socks: '#ff7a1a' }

export const DEFAULT_TEAM: TeamProfile = {
  id: 'academy',
  name: 'Football Academy',
  kit: ACADEMY_ORANGE,
  keeperKit: ACADEMY_ORANGE,
}

export const DEFAULT_OPPONENTS: TeamProfile = {
  id: 'rivals',
  name: 'City Rivals',
  kit: { shirt: '#2f6bd8', trim: '#ffffff', shorts: '#f2f4f7', socks: '#2f6bd8' },
  keeperKit: { shirt: '#7b3fc4', trim: '#1d1033', shorts: '#1d1033', socks: '#7b3fc4' },
}
