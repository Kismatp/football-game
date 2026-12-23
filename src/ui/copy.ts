import { ATTACK_LEVELS } from '../config/attackConfig'
import { DIFFICULTIES, type DifficultyId } from '../config/gameConfig'
import type { Mode, OutcomeKind } from '../sim/types'

/** Every word a player reads, in one place. */
export const MODES: { id: Mode; name: string; blurb: string; unit: string }[] = [
  { id: 'keeper', name: 'Goalkeeper', blurb: 'Read ten shots and dive', unit: 'Saves' },
  { id: 'striker', name: 'Striker', blurb: 'Ten chances to score', unit: 'Goals' },
  { id: 'attack', name: 'Attack', blurb: 'Dribble, pass and finish', unit: 'Goals' },
]
export const modeInfo = (mode: Mode) => MODES.find((m) => m.id === mode)!

export const LEVELS = Object.values(DIFFICULTIES)
export const levelBlurb = (mode: Mode, id: DifficultyId): string =>
  mode === 'keeper' ? DIFFICULTIES[id].blurb : ATTACK_LEVELS[id].blurb[mode]

export const OUTCOMES: Record<OutcomeKind, string> = {
  save: 'Save!', catch: 'Held!', goal: 'Goal', woodwork: 'Off the woodwork', wide: 'Wide',
  scored: 'Goal!', saved: 'Saved', blocked: 'Blocked', post: 'Off the woodwork', off: 'Off target',
  tackled: 'Tackled', intercepted: 'Intercepted', timeout: 'Too slow',
}

type Row = [keys: string, does: string]
const kbd = (...keys: string[]) => keys.map((k) => `<kbd>${k}</kbd>`).join('')
const WASD = kbd('W', 'A', 'S', 'D')

export const CONTROLS: Record<Mode, { touch: Row[]; keys: Row[] }> = {
  keeper: {
    touch: [['Drag', 'lean and set your feet'], ['Push past the ring', 'dive that way']],
    keys: [[WASD, 'lean and set your feet'], [kbd('Space'), 'dive that way, or drag the mouse']],
  },
  striker: {
    touch: [['Swipe', 'ends where you aim, faster is harder'], ['Curved swipe', 'bends the ball']],
    keys: [['Drag the mouse', 'ends where you aim, curve it to bend'], [`${kbd('Space')} hold`, `charge, steer with ${WASD}, let go`]],
  },
  attack: {
    touch: [['Left thumb', 'run, past the ring to sprint'], ['Tap right side', 'pass'], ['Swipe right side', 'shoot']],
    keys: [[WASD, `run, ${kbd('Shift')} sprints`], [kbd('Space'), 'tap to pass, hold to shoot'], ['Drag the mouse', 'shoot']],
  },
}

/** Shown the first time each situation comes up in a session. */
export const HINTS: Record<string, { touch: string; keys: string }> = {
  keeper: { touch: 'Watch the barrel. Push past the ring to dive.', keys: 'Watch the barrel. Hold a direction and press Space to dive.' },
  penalty: { touch: 'Swipe from the ball to where you want it.', keys: 'Drag from the ball to where you want it.' },
  freekick: { touch: 'Curve your swipe to bend it round the wall.', keys: 'Curve your drag to bend it round the wall. Space bends it for you.' },
  breakaway: { touch: 'Shoot before the keeper closes you down.', keys: 'Shoot before the keeper closes you down.' },
  cutback: { touch: 'Swipe early to hit it first time.', keys: 'Drag early to hit it first time.' },
  pair: { touch: 'Left thumb runs. Tap the right side to pass, swipe to shoot.', keys: 'WASD to run, Space to pass, drag to shoot.' },
  solo: { touch: 'Red ring means he is about to lunge. Cut away.', keys: 'Red ring means he is about to lunge. Cut away.' },
  overload: { touch: 'Draw them in, then pass.', keys: 'Draw them in, then pass.' },
}
export const isTouch = (): boolean => !matchMedia('(hover: hover) and (pointer: fine)').matches
export const hintFor = (kind: string): string => HINTS[kind]?.[isTouch() ? 'touch' : 'keys'] ?? ''
