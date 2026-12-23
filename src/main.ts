import './ui/styles.css'
import { Game } from './app/game'
import { LocalSaveStore } from './services/saveStore'

const canvas = document.querySelector<HTMLCanvasElement>('#game')!
const ui = document.querySelector<HTMLElement>('#ui')!

async function boot(): Promise<void> {
  const store = new LocalSaveStore()
  const data = await store.load()
  try {
    const game = new Game(canvas, ui, store, data)
    // Handy in the console and for automated playtests. Stripped from production builds.
    if (import.meta.env.DEV) Object.assign(window, { game })
  } catch (err) {
    console.error(err)
    ui.innerHTML = '<p style="padding:24px">This game needs WebGL, which is switched off or unavailable in this browser.</p>'
  }
}
void boot()
