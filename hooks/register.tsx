import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'
import type { ActivityEvent } from '../types'

// ── Overlay paths ─────────────────────────────────────────────────────────────

const OVERLAY_EXE = 'C:\\Users\\dogis\\ai-workspace\\claude-activity-overlay\\bin\\Release\\net8.0-windows\\claude-activity-overlay.exe'
const STATE_DIR   = (process.env['LOCALAPPDATA'] ?? 'C:\\Users\\dogis\\AppData\\Local') + '\\claude-activity-overlay'
const STATE_FILE  = STATE_DIR + '\\state.json'

// eslint-disable-next-line @typescript-eslint/no-require-imports
const _fs:    typeof import('fs')             = (() => { try { return require('fs')             } catch { return null } })()
// eslint-disable-next-line @typescript-eslint/no-require-imports
const _cp:    typeof import('child_process')  = (() => { try { return require('child_process')  } catch { return null } })()

function launchOverlay() {
  try {
    if (!_fs || !_cp) return
    if (!_fs.existsSync(OVERLAY_EXE)) return
    _cp.spawn(OVERLAY_EXE, [], { detached: true, stdio: 'ignore' }).unref()
  } catch {}
}

function writeOverlayState(payload: {
  state: string; activeTool: string; thinking: string
  toolCount: number; agentCount: number
  tokenInput: number; tokenOutput: number; totalDone: number
}) {
  try {
    if (!_fs) return
    _fs.mkdirSync(STATE_DIR, { recursive: true })
    _fs.writeFileSync(STATE_FILE, JSON.stringify(payload))
  } catch {}
}

// ── Atoms ─────────────────────────────────────────────────────────────────────

const PANE   = 'activity-watch'
const ORANGE = '#D97757'

const XP_PER_LEVEL = 10

const events = atom(
  { plugin: 'activity-watch', key: 'events' } as const,
  [] as ActivityEvent[],
  { shape: 'events-1' },
)
const scrollAtom          = atom({ plugin: 'activity-watch', key: 'scroll'          } as const, 0)
const tick                = atom({ plugin: 'activity-watch', key: 'tick'            } as const, 0)
const tokensAtom          = atom({ plugin: 'activity-watch', key: 'tokens'          } as const, { input: 0, output: 0 })
const thinkingAtom        = atom({ plugin: 'activity-watch', key: 'thinking'        } as const, '')
const danceVariantAtom    = atom({ plugin: 'activity-watch', key: 'danceVariant'    } as const, 0)
const lastDoneAtom        = atom({ plugin: 'activity-watch', key: 'lastDone'        } as const, 0)
const totalDoneAtom       = atom({ plugin: 'activity-watch', key: 'totalDone'       } as const, 0)
const lastLevelUpAtom     = atom({ plugin: 'activity-watch', key: 'lastLevelUp'     } as const, 0)
const lastCelebrationAtom = atom({ plugin: 'activity-watch', key: 'lastCelebration' } as const, 0)
const comboAtom           = atom({ plugin: 'activity-watch', key: 'combo'           } as const, { count: 0, lastMs: 0 })

let seq = 0

// ── Mood ──────────────────────────────────────────────────────────────────────

type MoodState =
  | 'idle_fresh' | 'idle_bored' | 'idle_sleepy' | 'idle_zoned'
  | 'working_light' | 'working_hard' | 'working_stressed' | 'agent_hype'
  | 'done_quick' | 'done_normal' | 'done_relieved'
  | 'leveling_up' | 'combo_hype' | 'dance_a' | 'dance_b' | 'dance_c'
  | 'waving' | 'eating' | 'meditation' | 'sleeping'
  | 'typing_fast' | 'angry' | 'shocked' | 'laughing' | 'celebrating' | 'crying'

function moodToOverlayState(mood: MoodState): string {
  switch (mood) {
    case 'idle_fresh': case 'idle_bored': case 'idle_sleepy': case 'idle_zoned': return 'idle'
    case 'working_light': case 'working_hard': case 'working_stressed': return 'tool'
    case 'agent_hype':    return 'agent'
    case 'done_quick': case 'done_normal': case 'done_relieved': return 'done'
    case 'leveling_up':   return 'dance_a'
    case 'combo_hype':    return 'dance_c'
    default:              return mood  // dance_a/b/c, waving, eating, etc. match directly
  }
}

function computeMood(
  list: ActivityEvent[], now: number, lastDone: number, danceVariant: number,
  combo: { count: number; lastMs: number }, lastLevelUp: number, lastCelebration: number,
): MoodState {
  const active      = list.filter(e => !e.isDone)
  const agentActive = active.filter(e => e.kind === 'agent')
  const toolActive  = active.filter(e => e.kind === 'tool')
  const since       = now - lastDone
  const empty       = list.length === 0

  if (now - lastLevelUp    < 3000)                   return 'leveling_up'
  if (now - lastCelebration < 5000)                  return 'celebrating'
  if (combo.count >= 8 && now - combo.lastMs < 3000) return 'laughing'
  if (combo.count >= 3 && now - combo.lastMs < 2000) return 'combo_hype'
  if (agentActive.length >= 3)                       return 'shocked'
  if (active.length >= 6)                            return 'angry'
  if (agentActive.length > 0)                        return 'agent_hype'
  if (toolActive.length >= 5)                        return 'typing_fast'
  if (active.length >= 4)                            return 'working_stressed'
  if (active.length >= 2)                            return 'working_hard'
  if (active.length === 1) {
    if ((now - active[0]!.startMs) > 60_000)         return 'crying'
    return 'working_light'
  }
  if (!empty && since < 800)                         return 'done_quick'
  if (!empty && since < 2500)                        return 'done_normal'
  if (!empty && since < 4500)                        return 'done_relieved'
  if (!empty && since < 9000)
    return (['dance_a', 'dance_b', 'dance_c'] as MoodState[])[danceVariant % 3]!
  if (empty  && since < 8000)                        return 'waving'
  if (since  < 15_000  || empty)                     return 'idle_fresh'
  if (since  < 45_000)                               return 'idle_bored'
  if (since  < 90_000)                               return 'idle_sleepy'
  if (since  < 180_000)                              return 'eating'
  if (since  < 300_000)                              return 'idle_zoned'
  if (since  < 600_000)                              return 'meditation'
  return 'sleeping'
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function shortName(tool: string): string {
  if (tool.startsWith('mcp__')) return tool.split('__').slice(2).join('__') || tool
  return tool
}

function labelFor(e: Record<string, unknown>): string {
  for (const k of ['command', 'file_path', 'pattern', 'path', 'prompt', 'query']) {
    const v = e[k]
    if (typeof v === 'string' && v.length > 0) return v.replace(/\n/g, ' ').slice(0, 60)
  }
  return ''
}

function elapsed(ms: number): string {
  if (ms < 1000)  return `${ms}ms`
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`
  return `${Math.floor(ms / 60000)}m${Math.floor((ms % 60000) / 1000)}s`
}

function durColor(ms?: number): string | undefined {
  if (ms === undefined) return undefined
  if (ms > 30000) return 'magenta'
  if (ms > 5000)  return 'yellow'
  return undefined
}

function extractUsage(r: unknown): { input: number; output: number } | null {
  if (!r || typeof r !== 'object') return null
  const u = (r as Record<string, unknown>)['usage'] ?? (r as Record<string, unknown>)['token_usage']
  if (!u || typeof u !== 'object') return null
  const uu = u as Record<string, unknown>
  const i  = Number(uu['input_tokens']  ?? uu['input']  ?? 0)
  const o  = Number(uu['output_tokens'] ?? uu['output'] ?? 0)
  return (i + o) > 0 ? { input: i, output: o } : null
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function onEventDone($: any, id: string, startMs: number, doneMs: number, result: unknown) {
  const totalDone = await read($, totalDoneAtom)
  const newTotal  = totalDone + 1
  await update($, events, l => l.map(x => x.id === id ? { ...x, isDone: true, durationMs: doneMs - startMs } : x))
  await update($, thinkingAtom, () => '')
  $.ui.status(undefined)
  await update($, totalDoneAtom, () => newTotal)
  const combo = await read($, comboAtom)
  await update($, comboAtom, () =>
    doneMs - combo.lastMs < 3000 ? { count: combo.count + 1, lastMs: doneMs } : { count: 1, lastMs: doneMs })
  const newLevel = Math.floor(newTotal / XP_PER_LEVEL)
  if (newLevel > Math.floor(totalDone / XP_PER_LEVEL)) {
    await update($, lastLevelUpAtom, () => doneMs)
    if (newLevel % 5 === 0) await update($, lastCelebrationAtom, () => doneMs)
  }
  const list = await read($, events)
  if (list.every(x => x.isDone)) {
    await update($, danceVariantAtom, () => Math.floor(Math.random() * 3))
    await update($, lastDoneAtom, () => doneMs)
  }
  const usage = extractUsage(result)
  if (usage) await update($, tokensAtom, t => ({ input: t.input + usage.input, output: t.output + usage.output }))
}

// ── Register ──────────────────────────────────────────────────────────────────

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'activity',       description: 'Launch overlay / open activity feed' })
    await $.command.register({ name: 'activity-up',    description: 'Scroll feed up' })
    await $.command.register({ name: 'activity-down',  description: 'Scroll feed down' })
    await $.command.register({ name: 'activity-clear', description: 'Clear activity history' })

    launchOverlay()
    void $.ui.open({ id: PANE, title: '♥ activity', position: 'bottom' })

    $.clock.every(220, async () => {
      await update($, tick, n => (n + 1) % 999999)

      const list         = await read($, events)
      const now          = Date.now()
      const lastDone     = await read($, lastDoneAtom)
      const danceVar     = await read($, danceVariantAtom)
      const combo        = await read($, comboAtom)
      const lastLevelUp  = await read($, lastLevelUpAtom)
      const lastCelebrat = await read($, lastCelebrationAtom)
      const tok          = await read($, tokensAtom)
      const thinking     = await read($, thinkingAtom)
      const totalDone    = await read($, totalDoneAtom)
      const active       = list.filter(ev => !ev.isDone)

      const mood       = computeMood(list, now, lastDone, danceVar, combo, lastLevelUp, lastCelebrat)
      const activeTool = active.find(ev => ev.kind === 'agent')?.name
                      ?? active.find(ev => ev.kind === 'tool')?.name
                      ?? ''

      writeOverlayState({
        state:       moodToOverlayState(mood),
        activeTool,
        thinking,
        toolCount:   list.filter(ev => ev.kind === 'tool').length,
        agentCount:  list.filter(ev => ev.kind === 'agent').length,
        tokenInput:  tok.input,
        tokenOutput: tok.output,
        totalDone,
      })
    })

    return next(e)
  })

  on('command.run', { command: 'activity' }, async $ => {
    launchOverlay()
    void $.ui.open({ id: PANE, title: '♥ activity', position: 'bottom' })
    return { text: '' }
  })

  on('command.run', { command: 'activity-up' }, async $ => {
    const list = await read($, events)
    await update($, scrollAtom, n => Math.min(Math.max(0, list.length - 1), n + 8))
    return { text: '' }
  })

  on('command.run', { command: 'activity-down' }, async $ => {
    await update($, scrollAtom, n => Math.max(0, n - 8))
    return { text: '' }
  })

  on('command.run', { command: 'activity-clear' }, async $ => {
    await update($, events, () => [])
    await update($, scrollAtom, () => 0)
    await update($, thinkingAtom, () => '')
    await update($, lastDoneAtom, () => 0)
    return { text: 'Activity cleared.' }
  })

  on('agent.spawn', async ($, e, next) => {
    const id = `a${seq++}`, startMs = Date.now()
    const name  = e.subagentType ?? 'agent'
    const label = e.description ?? e.prompt.replace(/\n/g, ' ').slice(0, 60)
    await update($, events, l => [...l, { id, kind: 'agent', name, label, isDone: false, startMs }].slice(-200))
    await update($, scrollAtom, () => 0)
    await update($, thinkingAtom, () => `${name}: ${label}`)
    $.ui.status(`✦ ${name}`)
    const result = await next(e)
    await onEventDone($, id, startMs, Date.now(), result)
    return result
  })

  on('tool.call', async ($, e, next) => {
    if (e.tool === 'Agent') return next(e)
    const id = `t${seq++}`, startMs = Date.now()
    const name  = shortName(e.tool)
    const label = labelFor(e as unknown as Record<string, unknown>)
    await update($, events, l => [...l, { id, kind: 'tool', name, label, isDone: false, startMs }].slice(-200))
    await update($, scrollAtom, () => 0)
    await update($, thinkingAtom, () => label ? `${name} · ${label}` : name)
    $.ui.status(name)
    const result = await next(e)
    await onEventDone($, id, startMs, Date.now(), result)
    return result
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)

    const list      = await read($, events)
    const scrollOff = await read($, scrollAtom)
    const tok       = await read($, tokensAtom)
    const thinking  = await read($, thinkingAtom)
    const totalDone = await read($, totalDoneAtom)
    const now       = Date.now()

    const viewRows = e.viewport?.rows    ?? 12
    const viewCols = e.viewport?.columns ?? 80
    const feedRows = Math.max(2, viewRows - 3)

    const endIdx   = Math.max(feedRows, list.length - scrollOff)
    const startIdx = Math.max(0, endIdx - feedRows)
    const visible  = list.slice(startIdx, endIdx).reverse()
    const olderCnt = startIdx
    const newerCnt = list.length - endIdx

    const level    = Math.floor(totalDone / XP_PER_LEVEL)
    const tokTotal = tok.input + tok.output

    return (
      <Box flexDirection="column" paddingX={1}>

        <Box flexDirection="row">
          <Text color={ORANGE} bold>Lv{level} </Text>
          <Text color="yellow">🔧 {list.filter(ev => ev.kind === 'tool').length}  </Text>
          <Text color="cyan">✦ {list.filter(ev => ev.kind === 'agent').length}  </Text>
          {tokTotal > 0 && <Text dimColor>⬡ {tokTotal.toLocaleString()}</Text>}
        </Box>

        {thinking !== '' && (
          <Text color={ORANGE} dimColor>💭 {thinking.slice(0, viewCols - 5)}</Text>
        )}

        {newerCnt > 0 && <Text color={ORANGE} dimColor>  ↑ {newerCnt} newer</Text>}
        {visible.length === 0 && <Text dimColor>  no activity yet~</Text>}

        {visible.map(ev => {
          const isAgent  = ev.kind === 'agent'
          const isActive = !ev.isDone
          const liveMs   = isActive ? now - ev.startMs : (ev.durationMs ?? 0)
          const arrow    = isActive ? (isAgent ? '⬇ ' : '↓ ') : (isAgent ? '⬆ ' : '↑ ')
          const dur      = isActive ? `  ${elapsed(liveMs)}` : ev.durationMs != null ? `  ${elapsed(ev.durationMs)}` : ''
          const lbl      = ev.label ? `  ${ev.label.slice(0, viewCols - 22)}` : ''
          const color    = isActive ? (isAgent ? 'cyan' : 'yellow') : durColor(ev.durationMs)
          return (
            <Text key={ev.id} color={color} bold={isActive && isAgent} dimColor={!isActive && color == null}>
              {arrow}{ev.name.slice(0, 14).padEnd(14)}{dur}{lbl}
            </Text>
          )
        })}

        {olderCnt > 0 && <Text color={ORANGE} dimColor>  ↓ {olderCnt} older</Text>}

      </Box>
    )
  })
}
