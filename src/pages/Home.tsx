/**
 * Home.tsx — the page that hosts the game canvas and all DOM chrome.
 *
 * React owns the DOM shell (canvas + HUD + overlays + floating labels); the render loop
 * lives under src/game/ and never re-renders React — the game talks to this shell only
 * through discrete GameUI events (state changes, HUD updates, floating texts).
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { startGame, stopGame } from '@/game/boot'
import type { FloatKind, GameControls, GameState } from '@/game/types'

interface Hud {
  score: number
  combo: number
  hearts: number
  best: number
}

interface FloatItem {
  id: number
  x: number
  y: number
  text: string
  kind: FloatKind
}

const HEART = (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
    <path
      d="M12 21s-7.5-4.9-10-9.2C.4 8.9 1.8 5 5.4 5c2 0 3.4 1.1 4.1 2.3L12 9l2.5-1.7C15.2 6.1 16.6 5 18.6 5c3.6 0 5 3.9 3.4 6.8C19.5 16.1 12 21 12 21z"
      fill="currentColor"
    />
  </svg>
)

const ICONS = {
  pause: (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <rect x="6" y="5" width="4" height="14" rx="1.5" fill="currentColor" />
      <rect x="14" y="5" width="4" height="14" rx="1.5" fill="currentColor" />
    </svg>
  ),
  play: (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path d="M8 5.5v13a1 1 0 0 0 1.5.9l11-6.5a1 1 0 0 0 0-1.7l-11-6.5A1 1 0 0 0 8 5.5z" fill="currentColor" />
    </svg>
  ),
  soundOn: (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" />
      <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
    </svg>
  ),
  soundOff: (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" />
      <path d="M16 9l6 6M22 9l-6 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  ),
}

export default function Home() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const controlsRef = useRef<GameControls | null>(null)
  const floatId = useRef(0)

  const [hud, setHud] = useState<Hud>({ score: 0, combo: 1, hearts: 3, best: 0 })
  const [state, setState] = useState<GameState>('title')
  const [info, setInfo] = useState({ score: 0, best: 0, isNewBest: false })
  const [muted, setMuted] = useState(false)
  const [floats, setFloats] = useState<FloatItem[]>([])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ui = {
      onHud: (h: Hud) => setHud(h),
      onState: (s: GameState, i: { score: number; best: number; isNewBest: boolean }) => {
        setState(s)
        setInfo(i)
      },
      onFloat: (x: number, y: number, text: string, kind: FloatKind) => {
        const id = ++floatId.current
        setFloats((f) => [...f.slice(-11), { id, x, y, text, kind }])
        window.setTimeout(() => setFloats((f) => f.filter((it) => it.id !== id)), 1100)
      },
      onMute: (m: boolean) => setMuted(m),
    }
    controlsRef.current = startGame(canvas, ui)
    return () => {
      stopGame()
      controlsRef.current = null
    }
  }, [])

  const ctl = useCallback(() => controlsRef.current, [])

  return (
    <div id="game-root">
      <canvas id="game-canvas" ref={canvasRef} />

      <div id="ui-overlay">
        {/* floating score labels */}
        <div className="float-layer" aria-hidden="true">
          {floats.map((f) => (
            <span key={f.id} className={`float-label float-${f.kind}`} style={{ left: f.x, top: f.y }}>
              {f.text}
            </span>
          ))}
        </div>

        {/* HUD — only during play/pause */}
        {(state === 'playing' || state === 'paused') && (
          <div className="hud">
            <div className="hud-left">
              <div className="hud-score" aria-label={`Score ${hud.score}`}>{hud.score}</div>
              <div className="hud-combo" aria-hidden={hud.combo <= 1}>
                {hud.combo > 1 ? `x${hud.combo}` : ''}
              </div>
            </div>
            <div className="hud-right">
              <div className="hud-hearts" aria-label={`${hud.hearts} hearts left`}>
                {[0, 1, 2].map((i) => (
                  <span key={i} className={i < hud.hearts ? 'heart full' : 'heart empty'}>{HEART}</span>
                ))}
              </div>
              <button
                className="icon-btn"
                onClick={() => ctl()?.pause()}
                aria-label="Pause"
              >
                {ICONS.pause}
              </button>
              <button
                className="icon-btn"
                onClick={() => setMuted(ctl()?.toggleMute() ?? false)}
                aria-label={muted ? 'Unmute' : 'Mute'}
              >
                {muted ? ICONS.soundOff : ICONS.soundOn}
              </button>
            </div>
          </div>
        )}

        {/* title overlay */}
        {state === 'title' && (
          <div className="overlay">
            <div className="panel title-panel">
              <h1 className="game-title">Sweet Catch</h1>
              <p className="game-subtitle">a tiny game for the sweetest girl</p>
              <button className="btn btn-primary" onClick={() => ctl()?.start()}>
                {ICONS.play} Start catching
              </button>
              <p className="how-to">
                Steer the bunny with <kbd>A</kbd>/<kbd>D</kbd>, arrow keys, or drag — catch the falling
                sweets. Hearts are your misses: three oopsies and it's nap time.
              </p>
              {hud.best > 0 && <p className="best-line">Best score: {hud.best}</p>}
            </div>
          </div>
        )}

        {/* pause overlay */}
        {state === 'paused' && (
          <div className="overlay">
            <div className="panel">
              <h2 className="panel-title">Paused</h2>
              <button className="btn btn-primary" onClick={() => ctl()?.resume()}>Resume</button>
              <button className="btn" onClick={() => ctl()?.restart()}>Restart</button>
              <button className="btn btn-quiet" onClick={() => ctl()?.quitToTitle()}>Back to title</button>
            </div>
          </div>
        )}

        {/* game over overlay */}
        {state === 'gameover' && (
          <div className="overlay">
            <div className="panel">
              <h2 className="panel-title">Sweet dreams…</h2>
              <p className="final-score">{info.score}</p>
              {info.isNewBest && <p className="new-best">New best score!</p>}
              {!info.isNewBest && <p className="best-line">Best: {info.best}</p>}
              <button className="btn btn-primary" onClick={() => ctl()?.restart()}>
                {ICONS.play} Play again
              </button>
              <button className="btn btn-quiet" onClick={() => ctl()?.quitToTitle()}>Back to title</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
