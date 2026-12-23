# Football Legend

A first-person goalkeeper game for the browser. This is the gameplay prototype; there is no career mode yet.

Play it: https://kismatp.github.io/football-game/

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # simulation and balance tests
npm run build    # production build in dist/
```

## Controls

| | Lean | Dive |
|---|---|---|
| Touch or mouse | Drag inside the ring | Push past the ring, or flick |
| Keyboard | WASD or arrow keys | Hold a direction and press Space |

Space with no direction jumps. Esc or P pauses, R restarts.

See [docs/REFERENCE_ANALYSIS.md](docs/REFERENCE_ANALYSIS.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Deployment

Every push to `main` runs the tests, builds the game and publishes it to GitHub Pages.
