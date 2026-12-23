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
| `src/input` | Turns devices into a `KeeperIntent` | `core`, `sim` types |
| `src/render` | Three.js views. Reads the sim, never writes to it | anything except `ui` and `app` |
| `src/audio`, `src/ui` | Synthesised sound, DOM interface | sim types and events |
| `src/services` | Persistence behind the async `SaveStore` interface | `config` types |
| `src/app` | Connects everything | everything |

The rule that matters most: **`sim` never imports Three.js or touches the browser.** That is why the tests can play whole sessions in milliseconds, and why the same code could run on a server.

## Simulation

- Fixed 120 Hz steps, drawn with interpolation, so behaviour is the same at any frame rate.
- Sessions are deterministic for a given seed and inputs.
- Shots are solved with the same flight code the ball uses, so a planned shot lands where it was aimed, including spin.
- `KeeperPose` is a set of joint positions. Collisions and the drawn character both use it, so what you see is what the ball hits.

## Where later features attach

| Future feature | Existing seam |
|---|---|
| Player creation | `PlayerProfile.look`, already used by `KeeperView` |
| Attributes and training | `PlayerProfile.attributes`, converted to ability only in `tuningFrom()` |
| Clubs and kits | `TeamProfile` |
| Match ratings and statistics | `MatchResult`, plain serialisable data emitted by `matchEnd` |
| Backend | Implement `SaveStore` against an API |
| Human strikers, penalties, free kicks | Anything that produces a `ShotPlan` can replace the cannon |
| Android | The build uses relative paths and safe-area insets, so Capacitor can wrap `dist/` |

Outfield play would need a new sim class beside `MatchSim`. `Ball`, the event bus, loop, input and profiles carry over; `Keeper` would need its intent supplied by AI.

## Tuning

Change `src/config/gameConfig.ts`, then run `npm test`. The balance tests play sessions at each level with a well-timed bot, a late one and a motionless one, and fail if timing stops mattering.
