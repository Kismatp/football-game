/**
 * All tunable numbers live here. Units: metres, seconds, radians.
 *
 * Axes: the goal line is z = 0. The pitch runs towards -z, the net is at +z.
 * +x is the goalkeeper's right.
 */
export const FIXED_STEP = 1 / 120

export const FIELD = {
  goalWidth: 7.32,
  goalHeight: 2.44,
  goalDepth: 1.9,
  postRadius: 0.06,
  width: 60,
  length: 78,
} as const

export const BALL = {
  /** Slightly larger than a real ball (0.11) so it reads on a phone screen. */
  radius: 0.13,
  gravity: 9.81,
  drag: 0.011,
  magnus: 0.0045,
  bounce: 0.58,
  bounceFriction: 0.82,
  rollFriction: 1.1,
  postBounce: 0.62,
  net: { stiffness: 260, damping: 42, friction: 3.2 },
} as const

export const CANNON = {
  position: { x: 0, y: 0, z: -22 },
  muzzleHeight: 0.95,
} as const

export const KEEPER = {
  standZ: -1.2,
  maxShuffle: 1.6,
  crouch: 0.16,
  windup: 0.05,
  torso: 0.5,
  neck: 0.26,
  arm: 0.68,
  leg: 0.86,
  handRadius: 0.17,
} as const

export const CAMERA = {
  fov: 58,
  /** Horizontal field of view never drops below this, so portrait phones still see the goalmouth. */
  minHorizontalFov: 62,
  offset: { x: 0, y: 0.46, z: 0.98 },
  followRate: 9,
  turnRate: { ready: 5, flight: 9, outcome: 7 },
  diveRoll: 0.2,
} as const

export const MATCH = {
  shots: 10,
  intro: 1.5,
  outcome: 2.1,
  shotTimeout: 4,
} as const

export type ShotType = 'driven' | 'low' | 'top' | 'curler' | 'woodwork'
export type DifficultyId = 'rookie' | 'pro' | 'legend'

export interface Difficulty {
  id: DifficultyId
  label: string
  blurb: string
  /** Ball speed for the first and last shot of a session (m/s). */
  speed: [number, number]
  /** How far from centre shots land, 0..1 of the half-goal, for the first and last shot. */
  spread: [number, number]
  mix: Record<ShotType, number>
  /** How long the cannon holds its aim before firing. Less time means a later read. */
  aimHold: number
  /** How far the gloves will correct towards the ball (m). */
  assist: number
  /** Show where the ball will arrive. */
  landingMarker: boolean
}

export const DIFFICULTIES: Record<DifficultyId, Difficulty> = {
  rookie: {
    id: 'rookie', label: 'Rookie', blurb: 'Slower shots, landing marker on',
    speed: [18.5, 21.5], spread: [0.45, 0.85],
    mix: { driven: 5, low: 3, top: 2, curler: 0, woodwork: 0.3 },
    aimHold: 0.7, assist: 0.5, landingMarker: true,
  },
  pro: {
    id: 'pro', label: 'Pro', blurb: 'Quick shots, no marker',
    speed: [22, 26], spread: [0.6, 0.92],
    mix: { driven: 4, low: 3, top: 3, curler: 2, woodwork: 0.4 },
    aimHold: 0.45, assist: 0.38, landingMarker: false,
  },
  legend: {
    id: 'legend', label: 'Legend', blurb: 'Full power, late swerve, corners',
    speed: [26, 31], spread: [0.72, 0.95],
    mix: { driven: 3, low: 3, top: 3, curler: 4, woodwork: 0.5 },
    aimHold: 0.25, assist: 0.3, landingMarker: false,
  },
}

export const SCORING = {
  save: 100,
  goal: 100,
  placementBonus: 80,
  beatBonus: 40,
  passBonus: 25,
  catchBonus: 50,
  /** Awarded in proportion to how close to the corner the shot was heading. */
  cornerBonus: 100,
  /** Each consecutive save adds this much to the multiplier, up to the cap. */
  streakStep: 0.25,
  streakCap: 2.5,
} as const
