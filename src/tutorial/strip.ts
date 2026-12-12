import { compactCash } from '../economy'
import { ASSIST_REWARD, CASH_LIMIT, RANGE, RARE_MULTIPLIER } from '../fleet'
import type { Pilot, TutorialProgress } from '../types'
import { label } from '../ui/hud-scope'
import { practiceCash, rivalMined } from './flight'
import './strip.css'

export const tutorialStrip = `
  <div class="lesson" data-hud="tutorial" hidden>
    <div class="lesson-brief">
      <div class="lesson-header">
        <span><span>First flight </span><b data-hud="step"></b>/5</span>
        <span><span data-hud="lesson"></span><span class="lesson-rare"> · Rare ${RARE_MULTIPLIER}×</span></span>
        <span>Practice <b data-hud="practiceCash"></b></span>
      </div>
      <div role="status">
        <div class="lesson-task"><span data-hud="task"></span><i class="bonus-mark" data-hud="taskMark" role="img" aria-label="the gold chevrons" hidden></i></div>
        <div class="lesson-action" data-hud="action"></div>
      </div>
    </div>
    <div class="lesson-tools">
      <button type="button" aria-label="Recenter ship" aria-describedby="practice-only" data-flight="reset">
        <kbd>T</kbd><span>Recenter<small id="practice-only">Practice only</small></span>
      </button>
      <button type="button" aria-label="Skip tutorial" data-flight="skip"><kbd>K</kbd>Skip tutorial</button>
    </div>
  </div>`

const step = { mine: 1, chip: 2, duel: 3, return: 4, hot: 5, done: 5 }
const topic = {
  mine: `Big asteroid · ${compactCash(practiceCash.big)}`,
  chip: `Chip · ${compactCash(practiceCash.chip)}`,
  duel: `Rival mined ${rivalMined} rocks`,
  return: 'After a loss',
  hot: 'Hot 2×',
  done: 'Flight complete',
}

/** A new stage starts with the result of the previous shot. */
export function teach(ui: Record<string, HTMLElement>, progress: TutorialProgress, pilot: Pilot, cash: number, outside: boolean, turn: boolean, touch: boolean) {
  const { stage, target, distance } = progress
  const feedback = target === -1
  const number = step[stage] - Number(feedback && stage !== 'done')
  const locked = !feedback && pilot.target === target
  const far = distance > RANGE
  const duel = stage === 'duel'
  const wrong = !duel && pilot.fire === 2
  let task: string
  let action: string
  let lesson = topic[stage]
  let control = ''
  if (feedback) {
    const paid = compactCash(progress.lastCash)
    if (stage === 'chip') {
      lesson = 'Last hit'
      task = `Big asteroid split · +${paid}`
      action = 'The last hit pays you and your team.'
    } else if (duel) {
      lesson = 'Last hit'
      task = `Chip mined · +${paid}`
      action = `Other pilots who cut it get ${compactCash(ASSIST_REWARD)}.`
    } else if (stage === 'return') {
      lesson = 'Rival keeps cash'
      task = `Bounty · +${paid}`
      action = 'Mining raises your bounty each life.'
    } else {
      task = `Blue ore in hot zone · 6× · +${paid}`
      action = `The first team to ${compactCash(CASH_LIMIT)} wins.`
    }
  } else if (far) {
    if (stage === 'return' && outside) task = 'Fly back from the No Man Zone'
    else if (stage === 'return' && !pilot.fire) task = `Get within ${RANGE} m of the asteroid`
    else task = `Out of range · Get within ${RANGE} m`
    if (turn && stage === 'return' && outside) {
      action = touch ? 'Drag to follow the blue arrow.' : 'Mouse or arrows · Follow the blue arrow.'
    } else if (turn) action = touch ? 'Drag toward the marker.' : 'Use the mouse or arrow keys to turn.'
    else {
      control = 'boost'
      action = touch ? 'Hold <kbd>Boost</kbd> to fly. Release to brake.'
        : 'Hold <kbd>W</kbd> or <span class="lesson-boost">boost with </span><kbd>Shift</kbd>. Release to brake.'
    }
  } else if (!locked) {
    if (duel) task = 'Aim at the rival ship'
    else if (wrong) task = 'Pulses cannot mine'
    else task = stage === 'chip' ? 'Aim at either chip' : 'Aim at the asteroid'
    action = touch ? 'Drag to aim.' : 'Use the mouse or arrow keys to aim.'
    if ((stage === 'chip' || duel) && progress.elapsed >= 9) {
      action = touch ? 'Drag to aim or tap Recenter.' : 'Use the mouse or arrows. <kbd>T</kbd> recenters.'
    }
  } else if (duel) {
    lesson = `Bounty · ${compactCash(practiceCash.bounty)}`
    control = 'pulse'
    if (pilot.fire === 2) {
      task = 'Track the rival ship'
      action = touch ? 'Keep firing. Drag as it moves.' : 'Keep firing. Turn as it moves.'
    } else {
      task = pilot.fire === 1 ? 'Pulses hit ships harder' : 'Destroy the rival ship'
      action = touch ? 'Hold <kbd>Pulse</kbd> and follow the ship.' : 'Hold <kbd>Right click</kbd> or <kbd>R</kbd> to fire pulses.'
    }
  } else {
    control = 'cutter'
    if (wrong) {
      task = 'Pulses cannot mine'
      action = touch ? 'Release <kbd>Pulse</kbd>. Hold <kbd>Mine</kbd>.' : 'Stop firing pulses. Hold <kbd>F</kbd> to mine.'
    } else if (stage === 'mine') {
      task = 'Break the asteroid to mine it'
      action = touch ? 'Hold <kbd>Mine</kbd> until it breaks.' : 'Hold <kbd>Left click</kbd> or <kbd>F</kbd> to cut.'
    } else if (stage === 'chip') {
      task = 'Mine one of the chips'
      action = touch ? 'Hold <kbd>Mine</kbd> again.' : 'Hold <kbd>Left click</kbd> or <kbd>F</kbd> again.'
    } else {
      task = 'Mine the blue rock under'
      const hold = touch ? '<kbd>Mine</kbd>' : '<span class="lesson-mouse"><kbd>Left click</kbd> or </span><kbd>F</kbd>'
      action = `Hold ${hold}. The hot zone moves in matches.`
    }
  }

  const panel = ui.tutorial
  if (panel.dataset.stage !== stage) panel.dataset.stage = stage
  if (panel.dataset.control !== control) panel.dataset.control = control
  panel.classList.toggle('is-result', feedback)
  panel.style.setProperty('--step', String(number))
  label(ui.step, number)
  label(ui.practiceCash, compactCash(cash))
  label(ui.lesson, lesson)
  label(ui.task, task)
  ui.taskMark.hidden = stage !== 'hot' || !locked || wrong
  // Only the control hints above contain markup.
  if (ui.action.innerHTML !== action) ui.action.innerHTML = action
}
