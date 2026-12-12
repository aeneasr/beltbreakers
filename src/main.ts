import './base.css'
import { GameAudio } from './audio'
import { Career } from './economy'
import { FlightControls } from './input'
import { loadPreferences, PREFERENCES_KEY, savePreferences } from './preferences'
import { GameRenderer } from './render'
import { Session } from './session'
import { TutorialFlight } from './tutorial/flight'
import type { GameFrame, MatchState, Mode, Profile } from './types'
import { Hud } from './ui/hud'
import { Menu } from './ui/menu'

function showError(message: string, error: unknown) {
  console.error(error)
  const panel = document.createElement('main')
  panel.className = 'flight-error'
  panel.setAttribute('role', 'alert')
  panel.textContent = message
  const retry = document.createElement('button')
  retry.textContent = 'Reload'
  retry.onclick = () => location.reload()
  panel.append(retry)
  document.body.replaceChildren(panel)
}

function start() {
  const params = new URLSearchParams(location.search)
  const shot = params.get('hud') === '0' || params.has('cam')
  const canvas = document.querySelector<HTMLCanvasElement>('#flight')!
  const hudRoot = document.getElementById('hud')!
  const menuRoot = document.getElementById('menu')!
  const status = document.getElementById('flight-status')!
  const career = new Career()
  const renderer = new GameRenderer(canvas, shot ? 0 : career.equipped)
  const audio = new GameAudio()
  const preferences = loadPreferences()
  const { settings } = preferences
  const hud = new Hud(hudRoot)
  const controls = new FlightControls(canvas, settings, pause, () => {
    settings.cockpit = !settings.cockpit
    savePreferences(preferences)
  })
  const menu = new Menu(menuRoot, {
    name: preferences.name, settings, career,
    get firstFlight() { return !preferences.tutorialSeen },
    onTutorial(profile) { void launch(profile) },
    onTutorialExit: leave,
    onTutorialSeen() {
      preferences.tutorialSeen = true
      savePreferences(preferences)
    },
    onRestartStep: restartStep,
    onName(name) {
      preferences.name = name
      savePreferences(preferences)
    },
    onSettings(next) {
      Object.assign(settings, next)
      savePreferences(preferences)
      redrawPause()
    },
    onLaunch(mode, profile, code = '') { void launch(profile, { mode, code }) },
    onStart() {
      if (!session || session.mode !== 'host' || !session.waiting || restoring) return
      session.start()
      beginRound(session)
    },
    onReady(ready) {
      if (results) session?.setReady(ready)
    },
    onResume: resume,
    onLeave: cancelOrExit,
    onRematch() {
      if (!session || session.mode === 'join' || !results) return
      session.rematch()
      beginRound(session)
    },
    sound: action => audio.ui(action),
  })

  let attempt: { controller: AbortController; cancel(): void } | null = null
  let session: Session | null = null
  let tutorial: TutorialFlight | null = null
  let roundSeed: number | null = null
  let activeShip = -1
  let paused = false
  let pausedFrame: GameFrame | null = null
  let results = false
  let lastFrame = performance.now()
  let animation = 0
  let closed = false
  let worldReady = false
  let restoring = false

  const cleanup = new AbortController()
  const { signal } = cleanup
  const capture = window as Window & { __sunderAudio?: () => MediaStream | null }
  if (import.meta.env.DEV && params.get('capture') === '1') {
    capture.__sunderAudio = () => audio.capture()
  }
  const unlock = () => audio.unlock()
  window.addEventListener('keydown', unlock, { signal, capture: true })
  window.addEventListener('pointerdown', unlock, { signal, capture: true })
  window.addEventListener('focus', () => career.refresh(), { signal })
  window.addEventListener('storage', event => {
    // A second tab can finish practice while this one is still at the menu.
    if (event.key === PREFERENCES_KEY && !preferences.tutorialSeen) {
      preferences.tutorialSeen = loadPreferences().tutorialSeen
    }
  }, { signal })
  window.addEventListener('resize', redrawPause, { signal })
  document.addEventListener('visibilitychange', redrawPause, { signal })
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault()
    restoring = true
    pause()
    status.classList.add('restoring')
    status.querySelector('span')!.textContent = 'Restoring graphics. Reload if this continues.'
    status.hidden = false
  }, { signal })
  canvas.addEventListener('webglcontextrestored', () => {
    // Three reinitializes WebGL before this listener. Stay paused so the pilot
    // can choose when to resume after the first frame uploads the textures.
    restoring = false
    status.hidden = true
    redrawPause()
  }, { signal })

  status.hidden = true
  if (shot) {
    hudRoot.hidden = menuRoot.hidden = true
  } else if (params.has('room')) {
    const code = params.get('room')!.trim().toUpperCase()
    if (/^[A-Z0-9]{6}$/.test(code)) menu.multiplayer(code)
    else menu.multiplayer('', 'Check the room code in your invitation.')
  } else {
    menu.home()
  }

  function cancelOrExit() {
    if (attempt && !session) return attempt.cancel()
    leave()
    menu.home()
  }

  async function launch(profile: Profile, match?: { mode: Mode; code: string }) {
    if (attempt || shot) return
    const controller = new AbortController()
    const fail = (reason?: string) => {
      if (attempt?.controller !== controller) return
      if (!match) return menu.cancelTutorial(reason)
      leave()
      if (match.mode === 'solo') menu.home(reason)
      else menu.multiplayer(match.code, reason)
    }
    attempt = { controller, cancel: () => fail() }
    if (restoring) return fail('Wait for graphics to return and try again.')

    let loading = true
    try {
      menu.pending(worldReady ? 'Preparing your ship' : 'Loading the asteroid field')
      // Fetch the cockpit and distant hulls while the field is still loading.
      await renderer.load(profile.ship)
      if (controller.signal.aborted) return
      activeShip = profile.ship
      loading = false
      if (!match) {
        tutorial = new TutorialFlight(profile)
        beginRound(tutorial)
        return
      }
      const { mode, code } = match
      if (mode === 'host') menu.pending('Creating room')
      if (mode === 'join') menu.pending('Connecting to host')
      const round = await Session.open(mode, profile, code, fail, controller.signal, pay, mode === 'host')
      if (controller.signal.aborted) {
        round.close()
        return
      }
      session = round
      if (round.waiting) menu.waiting(round.state, round.localId, round.mode, round.code)
      else beginRound(round)
    } catch (error) {
      if (loading) fail('Flight assets could not load. Check your connection and try again.')
      else fail(error instanceof Error ? error.message : 'Could not start the match.')
    }
  }

  function beginRound(round: Session | TutorialFlight) {
    roundSeed = round.state.seed
    renderer.resetFlight()
    // Rejoining a running room can reuse its seed with a new seat and wallet.
    hud.resetFlight()
    results = paused = false
    lastFrame = performance.now()
    if (document.hidden || restoring) pause()
    else resume()
  }

  function refit(round: Session, seed: number, profile: Profile) {
    // A purchase can finish after the Hangar closes. Keep the saved purchase,
    // but never send it to a new room or a disconnected pilot.
    if (session !== round) return false
    // A failed send can close the guest's connection during refit().
    if (!round.refit(profile, seed) || session !== round) return false
    if (profile.ship !== round.pilot.ship) {
      // Prepare the spare cockpit without replacing the one in use.
      // A missed preload is retried when the new ship actually launches.
      void renderer.preload(profile.ship).catch(() => undefined)
    }
    return true
  }

  function pause() {
    if (roundSeed === null || paused || results) return
    paused = true
    controls.stop()
    hud.hide()
    if (tutorial) menu.pauseTutorial()
    else if (session) {
      const round = session
      const seed = round.state.seed
      menu.pause(round.mode, round.code, {
        pilot: round.pilot,
        nextProfile: round.nextProfile,
        state: round.state,
        onLoadout(profile) {
          if (refit(round, seed, profile) && results) menu.nextFlight(round.nextShip)
        },
      })
    }
  }

  function redrawPause() {
    pausedFrame = null
  }

  function resume() {
    const flight = tutorial ?? session
    if (!flight || roundSeed === null || results || restoring) return
    if (tutorial || session?.mode === 'solo') lastFrame = performance.now()
    pausedFrame = null
    paused = false
    menu.hide()
    controls.resume(flight.pilot, tutorial ? tutorialAction : undefined)
  }

  function tutorialAction(action: 'skip' | 'reset') {
    if (!tutorial || paused || results) return
    if (action === 'skip') menu.skipTutorial()
    else restartStep()
  }

  function restartStep() {
    if (!tutorial || results || restoring) return
    tutorial.resetObjective()
    renderer.resetFlight()
    if (paused) resume()
    else controls.reset(tutorial.pilot)
  }

  function pay(state: MatchState, localId: number) {
    // Only the authoritative total includes assists and the final win bonus.
    // Practice has a separate flight and never enters this settlement path.
    career.settle(state.seed, localId, state.pilots[localId].earned)
  }

  function leave() {
    const connection = attempt?.controller
    attempt = null
    tutorial = null
    if (session) {
      pay(session.state, session.localId)
      session.close()
      session = null
      career.endFlight()
      career.refresh()
      if (params.has('room')) {
        const url = new URL(location.href)
        url.searchParams.delete('room')
        history.replaceState(null, '', url)
      }
    }
    connection?.abort()
    controls.stop()
    hud.hide()
    pausedFrame = null
    roundSeed = null
    paused = results = false
  }

  function tick(draw: boolean) {
    const round = session
    const lesson = tutorial
    const flight = lesson ?? round
    // A guest can receive the start or rematch between animation frames.
    // Reset the clock and heading before reading the first flight input.
    if (round && !round.waiting && round.state.seed !== roundSeed) beginRound(round)
    const now = performance.now()
    const elapsed = (now - lastFrame) / 1000
    lastFrame = now
    const dt = Math.min(elapsed, 0.1)
    if (!flight || round?.waiting) {
      if (!draw) return
      if (round) menu.waitingUpdate(round.state, round.code)
      const demo = !restoring && renderer.menu(menu.previewShip, dt, settings, menu.inHangar, menu.cockpitPreview)
      if (demo) audio.play(demo)
      else audio.menu(dt, settings)
      return
    }

    // Keep music and volume controls live without redrawing a frozen solo
    // scene. Resize, graphics changes and context recovery invalidate it.
    const visible = draw && !document.hidden && !restoring
    if (menu.inHangar) pausedFrame = null
    if (pausedFrame) {
      if (visible && round) menu.flightUpdate(round.pilot, round.nextProfile, round.code, round.state)
      audio.play(pausedFrame)
      return
    }

    const input = controls.sample(flight.pilot, dt)
    const revision = lesson?.revision
    const seconds = round && round.mode !== 'solo' ? elapsed : Math.min(elapsed, 0.25)
    const events = flight.advance(seconds, input, paused)
    if (lesson) {
      if (lesson.revision !== revision) {
        controls.reset(lesson.pilot)
        renderer.resetFlight()
      }
      if (lesson.done && !results) {
        results = paused = true
        controls.stop()
        hud.hide()
        menu.tutorialComplete()
      }
    } else if (round) {
      if (session !== round) return
      pay(round.state, round.localId)
      if (!results && round.state.left <= 0) {
        results = true
        paused = false
        controls.stop()
        hud.hide()
        const result = round.state
        menu.results(result, round.localId, round.mode, round.nextShip, profile => {
          refit(round, result.seed, profile)
        }, events.at(-1))
      }
    }
    // A peer can receive a cut or bounty while the menu is open or the
    // tab is hidden. Keep the receipt and audio counters in sync without
    // drawing the scene. Save the result cue for the first visible frame.
    if (!visible && results) return

    // Follow the ship assigned by the host. A queued ship can miss the
    // current relaunch, or a peer can relaunch while still shopping.
    const ship = flight.pilot.ship
    if (ship !== activeShip) {
      activeShip = ship
      renderer.resetFlight()
      void renderer.load(ship).then(redrawPause, error => {
        console.warn('Ship view unavailable. Continuing in chase view.', error)
      })
    }
    const waitingForCabin = settings.cockpit && !renderer.hasCockpit(ship)
    const frozen = paused && (!round || round.mode === 'solo')
    const frame: GameFrame = {
      state: visible && round ? round.view() : flight.state, localId: flight.localId,
      events, dt: frozen ? 0 : dt, settings: waitingForCabin ? { ...settings, cockpit: false } : settings,
      paused: paused || !visible, tutorial: lesson?.progress,
    }
    audio.play(frame)
    if (visible) {
      if (paused && round) menu.flightUpdate(round.pilot, round.nextProfile, round.code, round.state)
      if (results && round?.mode === 'host') menu.guests(round.guestCount, round.readyCount)
      if (menu.inHangar) renderer.menu(menu.previewShip, dt, settings, true, menu.cockpitPreview)
      else {
        if (frozen) pausedFrame = frame
        renderer.play(frame)
      }
    }
    if (!results) hud.play(frame, renderer.camera, controls.scores, round?.code)
  }

  function loop() {
    tick(true)
    animation = requestAnimationFrame(loop)
  }

  // Most browsers stop animation callbacks in a background tab. A host must
  // keep its peers playing even while the local pilot is in the pause menu.
  const background = window.setInterval(() => {
    if (document.hidden && session && session.mode !== 'solo') tick(false)
  }, 200)

  function dispose() {
    if (closed) return
    closed = true
    cleanup.abort()
    cancelAnimationFrame(animation)
    clearInterval(background)
    leave()
    controls.dispose()
    menu.dispose()
    hud.dispose()
    audio.dispose()
    renderer.dispose()
    delete capture.__sunderAudio
  }

  window.addEventListener('pagehide', event => {
    if (!event.persisted) dispose()
    else if (attempt) cancelOrExit()
  }, { signal })
  import.meta.hot?.dispose(dispose)
  renderer.ready.then(() => {
    worldReady = true
    if (attempt && !session && !tutorial) menu.pending('Preparing your ship')
  }, error => {
    if (closed) return
    dispose()
    showError('The flight assets could not load. Check your connection and reload the page.', error)
  })
  animation = requestAnimationFrame(loop)
}

try {
  start()
} catch (error) {
  showError('Beltbreakers could not start. Enable WebGL 2 and hardware acceleration, then reload the page.', error)
}
