import { DIFFICULTIES, type DifficultyId } from '../config/gameConfig'
import { isSave } from '../sim/scoring'
import type { MatchResult, ShotRecord } from '../sim/types'

export interface UiActions {
  start(): void
  resume(): void
  pause(): void
  restart(): void
  menu(): void
  selectDifficulty(id: DifficultyId): void
  toggleMute(): void
}
export type Screen = 'menu' | 'play' | 'pause' | 'results'

const LEVELS = Object.values(DIFFICULTIES)
const icon = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`
const PAUSE = icon('M7 5h3.5v14H7zM13.5 5H17v14h-3.5z')
const SOUND = icon('M4 9v6h4l5 4V5L8 9zM15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12')
const MUTED = icon('M4 9v6h4l5 4V5L8 9zM16 9.5l5 5M21 9.5l-5 5')
const STAR = icon('M12 2.8l2.8 6 6.6.8-4.9 4.5 1.3 6.5L12 17.4l-5.8 3.2 1.3-6.5L2.6 9.6l6.6-.8z')

const TEXT = {
  save: 'Save!', catch: 'Held!', goal: 'Goal', woodwork: 'Off the woodwork', wide: 'Wide',
} as const

/** DOM interface. Receives plain data and reports button presses; holds no game rules. */
export class GameUi {
  readonly stickZone: HTMLElement
  readonly stick: HTMLElement
  private readonly $: <T extends HTMLElement = HTMLElement>(sel: string) => T
  private calloutTimer = 0

  constructor(private readonly root: HTMLElement, private readonly actions: UiActions) {
    root.innerHTML = `
      <div class="stick-zone"><div class="stick"></div></div>

      <header class="hud">
        <div class="hud-block"><span class="hud-label">Saves</span><strong data-saves>0</strong></div>
        <ol class="pips" aria-label="Shots"></ol>
        <div class="hud-block hud-right"><span class="hud-label">Score</span><strong data-score>0</strong></div>
      </header>
      <div class="hud-buttons">
        <button class="icon-btn" data-act="toggleMute" data-mute></button>
        <button class="icon-btn only-play" data-act="pause" aria-label="Pause">${PAUSE}</button>
      </div>
      <div class="streak" data-streak></div>
      <div class="callout" role="status" aria-live="polite"></div>
      <p class="hint"></p>

      <section class="screen menu" aria-label="Main menu">
        <div class="panel">
          <h1>Football<br>Legend</h1>
          <p class="lede">Ten shots. One keeper. Read the cannon and dive.</p>
          <div class="levels" role="radiogroup" aria-label="Difficulty">
            ${LEVELS.map((d) => `<button role="radio" data-level="${d.id}"><b>${d.label}</b><small>${d.blurb}</small></button>`).join('')}
          </div>
          <button class="primary" data-act="start">Start session</button>
          <p class="best" data-best></p>
          <dl class="how">
            <div class="for-touch"><dt>Drag</dt><dd>lean and set your feet</dd></div>
            <div class="for-touch"><dt>Push past the ring</dt><dd>dive that way</dd></div>
            <div class="for-keys"><dt><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></dt><dd>lean and set your feet</dd></div>
            <div class="for-keys"><dt><kbd>Space</kbd></dt><dd>dive that way, or drag the mouse</dd></div>
          </dl>
        </div>
      </section>

      <section class="screen pause" aria-label="Paused">
        <div class="panel panel-small">
          <h2>Paused</h2>
          <button class="primary" data-act="resume">Resume</button>
          <button class="secondary" data-act="restart">Restart session</button>
          <button class="secondary" data-act="menu">Main menu</button>
        </div>
      </section>

      <section class="screen results" aria-label="Results">
        <div class="panel">
          <div class="stars">${STAR.repeat(3)}</div>
          <h2 data-verdict></h2>
          <p class="big"><strong data-final></strong><span data-newbest>New best</span></p>
          <div class="goalmap"></div>
          <dl class="stats"></dl>
          <button class="primary" data-act="restart">Play again</button>
          <button class="secondary" data-act="menu">Main menu</button>
        </div>
      </section>`
    this.$ = (sel) => root.querySelector(sel)!
    this.stickZone = this.$('.stick-zone')
    this.stick = this.$('.stick')
    root.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('button')
      if (!btn) return
      if (btn.dataset.level) actions.selectDifficulty(btn.dataset.level as DifficultyId)
      else if (btn.dataset.act) actions[btn.dataset.act as Exclude<keyof UiActions, 'selectDifficulty'>]()
    })
    this.$('.levels').addEventListener('keydown', (e) => this.arrowThroughLevels(e))
  }

  private arrowThroughLevels(e: KeyboardEvent): void {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    const now = LEVELS.findIndex((d) => this.$(`[data-level=${d.id}]`).getAttribute('aria-checked') === 'true')
    const next = LEVELS[(now + step + LEVELS.length) % LEVELS.length].id
    this.actions.selectDifficulty(next)
    this.$(`[data-level=${next}]`).focus()
  }

  show(screen: Screen): void {
    const first = !this.root.dataset.screen
    this.root.dataset.screen = screen
    if (first) return
    const focus = { menu: '.menu .primary', pause: '.pause .primary', results: '.results .primary', play: null }[screen]
    if (focus) this.$(focus).focus({ preventScroll: true })
    else (document.activeElement as HTMLElement | null)?.blur()
  }

  setMuted(muted: boolean): void {
    const b = this.$('[data-mute]')
    b.innerHTML = muted ? MUTED : SOUND
    b.setAttribute('aria-label', muted ? 'Turn sound on' : 'Turn sound off')
  }

  setDifficulty(id: DifficultyId, best?: number): void {
    this.root.querySelectorAll<HTMLElement>('[data-level]').forEach((b) => {
      const on = b.dataset.level === id
      b.setAttribute('aria-checked', String(on))
      b.tabIndex = on ? 0 : -1
    })
    this.$('[data-best]').textContent = best ? `Your best: ${best.toLocaleString()}` : ''
  }

  startMatch(shots: number): void {
    this.$('.pips').innerHTML = '<li></li>'.repeat(shots)
    this.$('[data-saves]').textContent = '0'
    this.$('[data-score]').textContent = '0'
    this.$('[data-streak]').textContent = ''
    this.hideCallout()
    this.callout('Get set', '', 'neutral', 1300)
  }

  markShot(index: number): void {
    this.root.querySelectorAll('.pips li').forEach((li, i) => li.classList.toggle('now', i === index))
  }

  hint(text: string): void {
    const h = this.$('.hint')
    if (text) h.textContent = text // keep the old words while it fades out
    h.classList.toggle('on', !!text)
  }

  outcome(record: ShotRecord, saves: number, streak: number, score: number): void {
    const good = isSave(record.outcome)
    const tone = good ? 'good' : record.outcome === 'goal' ? 'bad' : 'neutral'
    const pip = this.root.querySelectorAll('.pips li')[record.index]
    pip?.classList.remove('now')
    pip?.classList.add(tone)
    this.$('[data-saves]').textContent = String(saves)
    this.$('[data-score]').textContent = score.toLocaleString()
    this.$('[data-streak]').textContent = streak >= 2 ? `${streak} in a row` : ''
    const speed = `${Math.round(record.speed * 3.6)} km/h`
    this.callout(TEXT[record.outcome], good ? `+${record.points} · ${speed}` : speed, tone, 1500)
  }

  private callout(title: string, detail: string, tone: string, ms: number): void {
    const c = this.$('.callout')
    c.innerHTML = `<b></b><span></span>`
    c.firstElementChild!.textContent = title
    c.lastElementChild!.textContent = detail
    c.className = `callout ${tone}`
    void c.offsetWidth // restart the entrance animation
    c.classList.add('on')
    clearTimeout(this.calloutTimer)
    this.calloutTimer = window.setTimeout(() => c.classList.remove('on'), ms)
  }

  hideCallout(): void { this.$('.callout').classList.remove('on') }

  results(r: MatchResult, isBest: boolean): void {
    this.$('[data-verdict]').textContent = ['Rough day', 'Getting there', 'Strong session', 'Unbeatable'][r.stars]
    this.$('[data-final]').textContent = r.score.toLocaleString()
    this.$('[data-newbest]').hidden = !isBest
    this.root.querySelectorAll('.stars svg').forEach((s, i) => s.classList.toggle('on', i < r.stars))
    const rows: [string, string][] = [
      ['Saves', `${r.saves} of ${r.saves + r.goals}`],
      ['Best streak', String(r.bestStreak)],
      ['Fastest shot', `${Math.round(Math.max(...r.shots.map((s) => s.speed)) * 3.6)} km/h`],
    ]
    this.$('.stats').innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')
    // Where every shot was heading, seen from the keeper's side.
    const dots = r.shots.map((s) => {
      const tone = isSave(s.outcome) ? 'good' : s.outcome === 'goal' ? 'bad' : 'neutral'
      return `<circle class="${tone}" cx="${(s.target.x * 100).toFixed(0)}" cy="${(-s.target.y * 100).toFixed(0)}" r="17"/>`
    }).join('')
    this.$('.goalmap').innerHTML = `
      <svg viewBox="-390 -270 780 285" role="img" aria-label="Shot map: ${r.saves} saved, ${r.goals} conceded">
        <path class="net" d="${Array.from({ length: 11 }, (_, i) => `M${-366 + (i + 1) * 61} 0V-244`).join('')}M-366 -61H366M-366 -122H366M-366 -183H366"/>
        <path class="frame" d="M-372 5V-250H372V5"/>${dots}
      </svg>
      <p class="key"><i class="good"></i>Saved<i class="bad"></i>Conceded</p>`
  }
}
