/** Fixed-step simulation, variable-rate rendering. `timeScale` drives hit-stop and slow motion. */
export class GameLoop {
  timeScale = 1
  private acc = 0
  private last = 0
  private raf = 0

  constructor(
    private readonly step: number,
    private readonly onStep: (dt: number) => void,
    /** dt is real seconds; alpha is the interpolation factor between the last two steps. */
    private readonly onFrame: (dt: number, alpha: number) => void,
  ) {}

  start(): void {
    this.last = performance.now()
    const tick = (now: number) => {
      this.raf = requestAnimationFrame(tick)
      // Clamp so a background tab or a hitch never fast-forwards the match.
      const dt = Math.min((now - this.last) / 1000, 0.1)
      this.last = now
      this.acc += dt * this.timeScale
      while (this.acc >= this.step) {
        this.onStep(this.step)
        this.acc -= this.step
      }
      this.onFrame(dt, this.acc / this.step)
    }
    this.raf = requestAnimationFrame(tick)
  }

  stop(): void { cancelAnimationFrame(this.raf) }
}
