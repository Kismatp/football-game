import type { DifficultyId } from '../config/gameConfig'
import { isNeutral, isSuccess } from '../sim/scoring'
import type { MatchResult, Mode, OutcomeKind, ShotRecord } from '../sim/types'
import { CONTROLS, levelBlurb, LEVELS, modeInfo, MODES, OUTCOMES } from './copy'

export interface UiActions {
  start(): void
  resume(): void
  pause(): void
  restart(): void
  menu(): void
  selectDifficulty(id: DifficultyId): void
  selectMode(mode: Mode): void
  toggleMute(): void
}
export type Screen = 'menu' | 'play' | 'pause' | 'results'

const icon = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`
const PAUSE = icon('M7 5h3.5v14H7zM13.5 5H17v14h-3.5z')
const SOUND = icon('M4 9v6h4l5 4V5L8 9zM15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12')
const MUTED = icon('M4 9v6h4l5 4V5L8 9zM16 9.5l5 5M21 9.5l-5 5')
const STAR = icon('M12 2.8l2.8 6 6.6.8-4.9 4.5 1.3 6.5L12 17.4l-5.8 3.2 1.3-6.5L2.6 9.6l6.6-.8z')

const toneOf = (o: OutcomeKind) => (isSuccess(o) ? 'good' : isNeutral(o) ? 'neutral' : 'bad')

/** DOM interface. Receives plain data and reports button presses; holds no game rules. */
export class GameUi {
  readonly stickZone: HTMLElement
  readonly stick: HTMLElement
  readonly swipeZone: HTMLElement
  private readonly $: <T extends HTMLElement = HTMLElement>(sel: string) => T
  private mode: Mode = 'keeper'
  private calloutTimer = 0
  private hintTimer = 0
  private toastTimer = 0

  constructor(private readonly root: HTMLElement, actions: UiActions) {
    root.innerHTML = `
      <div class="swipe-zone"></div>
      <div class="stick-zone"><div class="stick"></div></div>

      <header class="hud">
        <div class="hud-block"><span class="hud-label" data-unit></span><strong data-wins>0</strong></div>
        <ol class="pips" aria-label="Chances"></ol>
        <div class="hud-block hud-right"><span class="hud-label">Score</span><strong data-score>0</strong></div>
        <div class="clock" hidden><i></i></div>
      </header>
      <div class="hud-buttons">
        <button class="icon-btn" data-act="toggleMute" data-mute></button>
        <button class="icon-btn only-play" data-act="pause" aria-label="Pause">${PAUSE}</button>
      </div>
      <div class="streak" data-streak></div>
      <div class="callout" role="status" aria-live="polite"></div>
      <div class="toast" aria-live="polite"></div>
      <div class="mate" hidden>${icon('M9 5l7 7-7 7')}</div>
      <p class="hint"></p>

      <section class="screen menu" aria-label="Main menu">
        <div class="panel">
          <h1>Football<br>Legend</h1>
          <div class="modes" role="radiogroup" aria-label="Mode">
            ${MODES.map((m) => `<button role="radio" data-mode="${m.id}"><b>${m.name}</b><small>${m.blurb}</small></button>`).join('')}
          </div>
          <div class="levels" role="radiogroup" aria-label="Difficulty">
            ${LEVELS.map((d) => `<button role="radio" data-level="${d.id}">${d.label}</button>`).join('')}
          </div>
          <p class="level-note" data-note></p>
          <button class="primary" data-act="start">Start</button>
          <p class="best" data-best></p>
          <dl class="how"></dl>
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
    this.swipeZone = this.$('.swipe-zone')
    root.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('button')
      if (!btn) return
      if (btn.dataset.level) actions.selectDifficulty(btn.dataset.level as DifficultyId)
      else if (btn.dataset.mode) actions.selectMode(btn.dataset.mode as Mode)
      else if (btn.dataset.act) actions[btn.dataset.act as Exclude<keyof UiActions, 'selectDifficulty' | 'selectMode'>]()
    })
    this.arrowKeys('.levels', 'level', LEVELS.map((l) => l.id), (id) => actions.selectDifficulty(id))
    this.arrowKeys('.modes', 'mode', MODES.map((m) => m.id), (id) => actions.selectMode(id))
  }

  private arrowKeys<T extends string>(group: string, attr: string, ids: T[], pick: (id: T) => void): void {
    this.$(group).addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
      if (!step) return
      e.preventDefault()
      const now = ids.findIndex((id) => this.$(`[data-${attr}=${id}]`).getAttribute('aria-checked') === 'true')
      const next = ids[(now + step + ids.length) % ids.length]
      pick(next)
      this.$(`[data-${attr}=${next}]`).focus()
    })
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

  /** Reflect the chosen mode and level everywhere they appear. */
  setChoice(mode: Mode, level: DifficultyId, best?: number): void {
    this.mode = mode
    this.root.dataset.mode = mode
    const mark = (attr: string, value: string) => this.root.querySelectorAll<HTMLElement>(`button[data-${attr}]`).forEach((b) => {
      const on = b.dataset[attr] === value
      b.setAttribute('aria-checked', String(on))
      b.tabIndex = on ? 0 : -1
    })
    mark('mode', mode)
    mark('level', level)
    this.$('[data-note]').textContent = levelBlurb(mode, level)
    this.$('[data-unit]').textContent = modeInfo(mode).unit
    this.$('[data-best]').textContent = best ? `Your best: ${best.toLocaleString()}` : ''
    const { touch, keys } = CONTROLS[mode]
    const rows = (list: [string, string][], cls: string) => list.map(([k, does]) => `<div class="${cls}"><dt>${k}</dt><dd>${does}</dd></div>`).join('')
    this.$('.how').innerHTML = rows(touch, 'for-touch') + rows(keys, 'for-keys')
  }

  startMatch(shots: number): void {
    this.$('.pips').innerHTML = '<li></li>'.repeat(shots)
    this.$('[data-wins]').textContent = '0'
    this.$('[data-score]').textContent = '0'
    this.$('[data-streak]').textContent = ''
    this.$('.toast').classList.remove('on')
    this.setClock(null)
    if (this.mode === 'keeper') this.callout('Get set', '', 'neutral', 1300)
    else this.$('.callout').classList.remove('on')
  }

  markShot(index: number): void {
    this.root.querySelectorAll('.pips li').forEach((li, i) => li.classList.toggle('now', i === index))
  }

  /** Name the situation as it is set up, with advice the first time. */
  chance(label: string, advice: string): void {
    this.hint(advice || ' ', advice ? 5500 : 1500)
    const b = document.createElement('b')
    b.textContent = label
    this.$('.hint').prepend(b, ' ')
  }

  /** Remaining time from 1 to 0, or null to hide the bar. */
  setClock(left: number | null): void {
    const c = this.$('.clock')
    c.hidden = left === null
    if (left === null) return
    c.classList.toggle('low', left < 0.3)
    ;(c.firstElementChild as HTMLElement).style.transform = `scaleX(${left})`
  }

  /** Arrow at the screen edge towards a team-mate who is out of view. */
  pointTo(at: { x: number; y: number } | null): void {
    const m = this.$('.mate')
    const w = window.innerWidth
    m.hidden = !at || (at.x > 12 && at.x < w - 12)
    if (m.hidden || !at) return
    const y = Math.min(window.innerHeight * 0.7, Math.max(window.innerHeight * 0.32, at.y))
    m.style.transform = at.x < 0 ? `translate(6px, ${y}px) scaleX(-1)` : `translate(${w - 46}px, ${y}px)`
  }

  hint(text: string, ms = 0): void {
    const h = this.$('.hint')
    if (text) h.textContent = text // keep the old words while it fades out
    h.classList.toggle('on', !!text)
    clearTimeout(this.hintTimer)
    if (ms) this.hintTimer = window.setTimeout(() => h.classList.remove('on'), ms)
  }

  toast(text: string): void {
    const t = this.$('.toast')
    t.textContent = text
    t.classList.remove('on')
    void t.offsetWidth
    t.classList.add('on')
    clearTimeout(this.toastTimer)
    this.toastTimer = window.setTimeout(() => t.classList.remove('on'), 900)
  }

  outcome(record: ShotRecord, wins: number, streak: number, score: number): void {
    const tone = toneOf(record.outcome)
    const pip = this.root.querySelectorAll('.pips li')[record.index]
    pip?.classList.remove('now')
    pip?.classList.add(tone)
    this.$('[data-wins]').textContent = String(wins)
    this.$('[data-score]').textContent = score.toLocaleString()
    this.$('[data-streak]').textContent = streak >= 2 ? `${streak} in a row` : ''
    const speed = record.speed ? `${Math.round(record.speed * 3.6)} km/h` : ''
    const points = record.points ? `+${record.points}` : ''
    this.callout(OUTCOMES[record.outcome], [points, speed].filter(Boolean).join(' · '), tone, 1500)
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

  results(r: MatchResult, isBest: boolean): void {
    const keeper = r.mode === 'keeper'
    this.$('[data-verdict]').textContent = (keeper
      ? ['Rough day', 'Getting there', 'Strong session', 'Unbeatable']
      : ['Off the pace', 'Getting there', 'Sharp', 'Lethal'])[r.stars]
    this.$('[data-final]').textContent = r.score.toLocaleString()
    this.$('[data-newbest]').hidden = !isBest
    this.root.querySelectorAll('.stars svg').forEach((s, i) => s.classList.toggle('on', i < r.stars))
    const fastest = Math.max(0, ...r.shots.map((s) => s.speed))
    const rows: [string, string][] = [
      [modeInfo(r.mode).unit, `${r.successes} of ${r.faced}`],
      ['Best streak', String(r.bestStreak)],
      ['Fastest shot', fastest ? `${Math.round(fastest * 3.6)} km/h` : 'None'],
    ]
    this.$('.stats').innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')
    // Each side sees the goal its own way round, so the attacker's map is mirrored.
    const flip = keeper ? 1 : -1
    const dots = r.shots.filter((s) => s.target).map((s) => {
      const x = Math.max(-388, Math.min(388, s.target!.x * 100 * flip))
      const y = Math.max(-268, -s.target!.y * 100)
      return `<circle class="${toneOf(s.outcome)}" cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="17"/>`
    }).join('')
    const [good, bad] = keeper ? ['Saved', 'Conceded'] : ['Scored', 'Missed']
    this.$('.goalmap').innerHTML = `
      <svg viewBox="-405 -285 810 300" role="img" aria-label="Shot map: ${r.successes} ${good.toLowerCase()} of ${r.faced}">
        <path class="net" d="${Array.from({ length: 11 }, (_, i) => `M${-366 + (i + 1) * 61} 0V-244`).join('')}M-366 -61H366M-366 -122H366M-366 -183H366"/>
        <path class="frame" d="M-372 5V-250H372V5"/>${dots}
      </svg>
      <p class="key"><i class="good"></i>${good}<i class="bad"></i>${bad}</p>`
  }
}
