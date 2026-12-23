# Architecture

```
 input ──intent──▶ sim ──events──▶ render, audio, ui
                    ▲                      │
                    └──── app/game.ts ─────┘  wiring and screen flow
```

| Folder | Responsibility | May import |
|---|---|---|
| `src/config` | Every tunable number, default player and team, colours | types only |
| `src/core` | Vector maths, seeded random, event bus, fixed-step loop | nothing |
| `src/sim` | All rules: ball physics, shots, keeper, match flow, scoring | `core`, `config` |
| `src/input` | Turns devices into a `KeeperIntent` or `AttackIntent` | `core`, `sim` types |
| `src/render` | Three.js views. Reads the sim, never writes to it | anything except `ui` and `app` |
| `src/audio`, `src/ui` | Synthesised sound, DOM interface | sim types and events |
| `src/services` | Persistence behind the async `SaveStore` interface | `config` types |
| `src/app` | Connects everything | everything |

The rule that matters most: **`sim` never imports Three.js or touches the browser.** That is why the tests can play whole sessions in milliseconds, and why the same code could run on a server.

## Modes

Every mode is a `Session`: it has a phase, a ball, records and an event bus. The app, interface, sound and scoring only know about sessions.

| Mode | Rules | View |
|---|---|---|
| Goalkeeper | `MatchSim` | `KeeperModeView` |
| Striker, Attack | `AttackSim`, with situations from `chances.ts` | `AttackModeView` |

In `AttackSim` the computer keeper is the same `Keeper` class the player controls, driven by `KeeperBrain`. It reacts late, misreads some shots and is sometimes fooled by bend. Defenders are `Outfielder`s that always wind up before they lunge, so every tackle can be dodged.

Goal line is z = 0 and the pitch runs towards -z. Attackers face +z, so screen right is world -x in attacking modes.

## Simulation

- Fixed 120 Hz steps, drawn with interpolation, so behaviour is the same at any frame rate.
- Sessions are deterministic for a given seed and inputs.
- Shots are solved with the same flight code the ball uses, so a planned shot lands where it was aimed, including spin.
- `KeeperPose` is a set of joint positions. Collisions and the drawn character both use it, so what you see is what the ball hits.

## Where later features attach

| Future feature | Existing seam |
|---|---|
| Player creation | `PlayerProfile.look`, already used by `PlayerView` |
| Attributes and training | `PlayerProfile.attributes`, converted to ability only in `tuningFrom()` |
| Clubs and kits | `TeamProfile` |
| Match ratings and statistics | `MatchResult`, plain serialisable data emitted by `matchEnd` |
| Backend | Implement `SaveStore` against an API |
| Human strikers in goalkeeper mode | Anything that produces a `ShotPlan` can replace the cannon |
| New attacking situations | Add a case to `buildChance()` and to `ORDER` in `chances.ts` |
| Match moments | A `Session` that strings together chances from both simulations |
| Android | The build uses relative paths and safe-area insets, so Capacitor can wrap `dist/` |

## Tuning

Change `src/config/gameConfig.ts` (goalkeeper) or `src/config/attackConfig.ts` (striker and attack), then run `npm test`. The balance tests play sessions at each level with a well-timed bot, a late one and a motionless one, and fail if timing stops mattering. The attack tests do the same for aiming, dodging and passing.
