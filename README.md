# Football Legend

A 3D football game for the browser with three modes. There is no career mode yet.

- **Goalkeeper:** read ten shots from the cannon and dive.
- **Striker:** ten chances, mixing penalties, free kicks over a wall, breakaways and cut-backs.
- **Attack:** eight moves. Dribble past defenders, pass to a team-mate and finish.

Play it: https://football-game.kismatpoudel.com.np/

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # simulation, input and balance tests
npm run build    # production build in dist/
```

## Controls

| | Touch | Mouse and keyboard |
|---|---|---|
| **Goalkeeper** | Drag to lean, push past the ring to dive | WASD to lean, Space to dive that way |
| **Striker** | Swipe to shoot | Drag to shoot, or hold Space, steer with WASD and let go |
| **Attack** | Left thumb runs, tap the right side to pass, swipe there to shoot | WASD runs, Shift sprints, tap Space to pass, hold Space or drag to shoot |

A swipe or drag shoots where it ends. Faster is harder, and a curved one bends the ball. In Attack, a red ring means a defender is about to lunge.

Arrow keys work in place of WASD. Esc or P pauses, R restarts.

See [docs/REFERENCE_ANALYSIS.md](docs/REFERENCE_ANALYSIS.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Deployment

Every push to `main` runs the tests, builds the game and publishes it to GitHub Pages.
