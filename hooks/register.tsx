import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'
import type { ActivityEvent } from '../types'
import { ANIMATIONS, GIRL_W, GIRL_H, TICK_DIVISOR } from './girl_states'
import type { AnimState } from './girl_states'

const PANE   = 'activity-watch'
const ORANGE = '#D97757'
const PINK   = '#FF6B9D'

// ── Atoms ───────────────────────────────────────────────────────────────────

const events = atom(
  { plugin: 'activity-watch', key: 'events' } as const,
  [] as ActivityEvent[],
  { shape: 'events-1' },
)

const scrollAtom = atom(
  { plugin: 'activity-watch', key: 'scroll' } as const,
  0,
)

const tick = atom(
  { plugin: 'activity-watch', key: 'tick' } as const,
  0,
)

const tokensAtom = atom(
  { plugin: 'activity-watch', key: 'tokens' } as const,
  { input: 0, output: 0 },
)

const thinkingAtom = atom(
  { plugin: 'activity-watch', key: 'thinking' } as const,
  '',
)

// which random dance variant to play (0=dance_a 1=dance_b 2=dance_c)
const danceVariantAtom = atom(
  { plugin: 'activity-watch', key: 'danceVariant' } as const,
  0,
)

// ms timestamp when the last event completed (drives done→dance→idle)
const lastDoneAtom = atom(
  { plugin: 'activity-watch', key: 'lastDone' } as const,
  0,
)

let seq = 0

// ── State machine ────────────────────────────────────────────────────────────

function computeAnimState(
  list: ActivityEvent[],
  now: number,
  lastDone: number,
  danceVariant: number,
): AnimState {
  const active = list.filter(e => !e.isDone)
  if (active.some(e => e.kind === 'agent')) return 'agent'
  if (active.length > 0) return 'tool'
  if (list.length === 0) return 'idle'
  const since = now - lastDone
  if (since < 2500)  return 'done'
  if (since < 9000)  return (['dance_a', 'dance_b', 'dance_c'] as AnimState[])[danceVariant % 3]!
  return 'idle'
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function shortName(tool: string): string {
  if (tool.startsWith('mcp__')) {
    const p = tool.split('__')
    return p.slice(2).join('__') || tool
  }
  return tool
}

function labelFor(e: Record<string, unknown>): string {
  for (const k of ['command', 'file_path', 'pattern', 'path', 'prompt', 'query']) {
    const v = e[k]
    if (typeof v === 'string' && v.length > 0)
      return v.replace(/\n/g, ' ').slice(0, 60)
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
  if (ms > 30000)       return 'magenta'
  if (ms > 5000)        return 'yellow'
  return undefined
}

// Heart-only bouncing progress bar
function heartBar(tickN: number, width: number): string {
  const blockW = Math.max(3, Math.floor(width * 0.28))
  const travel = Math.max(1, width - blockW)
  const raw    = (tickN * 2) % (travel * 2)
  const pos    = raw < travel ? raw : travel * 2 - raw
  return Array.from({ length: width }, (_, i) =>
    i >= pos && i < pos + blockW ? '♥' : '♡',
  ).join('')
}

// ETA based on average completed event duration × number still running
function calcETA(list: ActivityEvent[], now: number): string | null {
  const done   = list.filter(e => e.isDone && e.durationMs !== undefined)
  const active = list.filter(e => !e.isDone)
  if (active.length === 0 || done.length < 2) return null
  const avgMs = done.reduce((s, e) => s + (e.durationMs ?? 0), 0) / done.length
  const earliestStart = Math.min(...active.map(e => e.startMs))
  const remaining     = Math.max(0, active.length * avgMs - (now - earliestStart))
  return remaining < 500 ? null : elapsed(remaining)
}

function extractUsage(r: unknown): { input: number; output: number } | null {
  if (!r || typeof r !== 'object') return null
  const rr = r as Record<string, unknown>
  const u  = rr['usage'] ?? rr['token_usage'] ?? rr['tokens']
  if (!u || typeof u !== 'object') return null
  const uu     = u as Record<string, unknown>
  const input  = Number(uu['input_tokens']  ?? uu['input']  ?? 0)
  const output = Number(uu['output_tokens'] ?? uu['output'] ?? 0)
  return (input + output) > 0 ? { input, output } : null
}

// ── Labels ───────────────────────────────────────────────────────────────────

const STATE_LABEL: Record<AnimState, string> = {
  idle:    'idle zzz',
  tool:    'working!',
  agent:   '✦ agent!',
  done:    '✓ done~',
  dance_a: 'yay!!!',
  dance_b: 'dancing!',
  dance_c: 'vibing~',
}

const STATE_COLOR: Record<AnimState, string> = {
  idle:    ORANGE,
  tool:    'yellow',
  agent:   'cyan',
  done:    'green',
  dance_a: PINK,
  dance_b: 'magenta',
  dance_c: PINK,
}

// ── Register ─────────────────────────────────────────────────────────────────

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'activity',       description: 'Open activity watch pane' })
    await $.command.register({ name: 'activity-up',    description: 'Scroll up (older events)' })
    await $.command.register({ name: 'activity-down',  description: 'Scroll down (newer events)' })
    await $.command.register({ name: 'activity-clear', description: 'Clear activity history' })
    void $.ui.open({ id: PANE, title: '♥ activity', position: 'top' })

    $.clock.every(220, async () => {
      await update($, tick, n => (n + 1) % 999999)
    })

    return next(e)
  })

  on('command.run', { command: 'activity' }, async $ => {
    void $.ui.open({ id: PANE, title: '♥ activity', position: 'top' })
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
    const id      = `a${seq++}`
    const startMs = Date.now()
    const name    = e.subagentType ?? 'agent'
    const label   = e.description ?? e.prompt.replace(/\n/g, ' ').slice(0, 60)
    await update($, events, l => [...l, { id, kind: 'agent', name, label, isDone: false, startMs }].slice(-200))
    await update($, scrollAtom, () => 0)
    await update($, thinkingAtom, () => `${name}: ${label}`)
    $.ui.status(`✦ ${name}`)

    const result = await next(e)

    const doneMs = Date.now()
    await update($, events, l =>
      l.map(x => x.id === id ? { ...x, isDone: true, durationMs: doneMs - startMs } : x),
    )
    await update($, thinkingAtom, () => '')
    $.ui.status(undefined)

    const list = await read($, events)
    if (list.every(x => x.isDone)) {
      await update($, danceVariantAtom, () => Math.floor(Math.random() * 3))
      await update($, lastDoneAtom, () => doneMs)
    }

    const usage = extractUsage(result)
    if (usage) {
      await update($, tokensAtom, t => ({ input: t.input + usage.input, output: t.output + usage.output }))
    }

    return result
  })

  on('tool.call', async ($, e, next) => {
    if (e.tool === 'Agent') return next(e)
    const id      = `t${seq++}`
    const startMs = Date.now()
    const name    = shortName(e.tool)
    const label   = labelFor(e as unknown as Record<string, unknown>)
    await update($, events, l => [...l, { id, kind: 'tool', name, label, isDone: false, startMs }].slice(-200))
    await update($, scrollAtom, () => 0)
    await update($, thinkingAtom, () => label ? `${name} · ${label}` : name)
    $.ui.status(name)

    const result = await next(e)

    const doneMs = Date.now()
    await update($, events, l =>
      l.map(x => x.id === id ? { ...x, isDone: true, durationMs: doneMs - startMs } : x),
    )
    await update($, thinkingAtom, () => '')
    $.ui.status(undefined)

    const list = await read($, events)
    if (list.every(x => x.isDone)) {
      await update($, danceVariantAtom, () => Math.floor(Math.random() * 3))
      await update($, lastDoneAtom, () => doneMs)
    }

    const usage = extractUsage(result)
    if (usage) {
      await update($, tokensAtom, t => ({ input: t.input + usage.input, output: t.output + usage.output }))
    }

    return result
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Raster } = $.ui.resolve(e)

    const tickVal     = await read($, tick)
    const list        = await read($, events)
    const scrollOff   = await read($, scrollAtom)
    const tok         = await read($, tokensAtom)
    const thinking    = await read($, thinkingAtom)
    const lastDone    = await read($, lastDoneAtom)
    const danceVar    = await read($, danceVariantAtom)

    const now       = Date.now()
    const animState = computeAnimState(list, now, lastDone, danceVar)
    const frames    = ANIMATIONS[animState]
    const cells     = frames[Math.floor(tickVal / TICK_DIVISOR) % frames.length]!

    const viewRows  = e.viewport?.rows ?? 24
    const viewCols  = e.viewport?.columns ?? 80
    const barW      = Math.max(12, Math.min(viewCols - 22, 28))
    const feedRows  = Math.max(2, viewRows - GIRL_H - 11)

    const endIdx    = Math.max(feedRows, list.length - scrollOff)
    const startIdx  = Math.max(0, endIdx - feedRows)
    const visible   = list.slice(startIdx, endIdx).reverse()
    const olderCnt  = startIdx
    const newerCnt  = list.length - endIdx

    const active      = list.filter(ev => !ev.isDone)
    const toolsTotal  = list.filter(ev => ev.kind === 'tool').length
    const agentsTotal = list.filter(ev => ev.kind === 'agent').length
    const tokTotal    = tok.input + tok.output

    const activeAgent = active.find(ev => ev.kind === 'agent')
    const activeTool  = active.find(ev => ev.kind === 'tool')
    const statusSub   = activeAgent?.name ?? activeTool?.name ?? ''
    const liveMs      = active.length > 0
      ? now - (active[active.length - 1]?.startMs ?? now)
      : 0

    const sc  = STATE_COLOR[animState]
    const eta = calcETA(list, now)

    const dotSep = '·˙·'.repeat(Math.floor(Math.min(viewCols - 2, 44) / 3)).slice(0, Math.min(viewCols - 2, 44))

    return (
      <Box flexDirection="column" paddingX={1}>

        {/* ── Chibi + live stats panel ── */}
        <Box flexDirection="row" alignItems="flex-start">
          <Raster key="girl" columns={GIRL_W} rows={GIRL_H} cells={cells} />
          <Box flexDirection="column" paddingLeft={2} paddingTop={1}>

            {/* State */}
            <Text color={sc} bold>{STATE_LABEL[animState]}</Text>
            {statusSub !== '' && <Text color={sc} dimColor>{statusSub}</Text>}
            <Text> </Text>

            {/* Counts */}
            <Box flexDirection="row">
              <Text color="yellow">🔧 {String(toolsTotal).padEnd(4)}</Text>
              <Text color="cyan">✦ {agentsTotal} agents</Text>
            </Box>

            {/* Tokens */}
            {tokTotal > 0 && (
              <Text dimColor>⬡ {tokTotal.toLocaleString()} tok</Text>
            )}
            {tokTotal > 0 && (
              <Text dimColor>  ↑{tok.input.toLocaleString()} ↓{tok.output.toLocaleString()}</Text>
            )}

            {/* Elapsed / ETA */}
            {active.length > 0 && (
              <Text color="yellow">⏱ {elapsed(liveMs)}</Text>
            )}
            {eta !== null && (
              <Text color={ORANGE}>≈ {eta} left</Text>
            )}

          </Box>
        </Box>

        {/* ── Thinking indicator ── */}
        {thinking !== '' && (
          <Box flexDirection="row">
            <Text color={ORANGE}>💭 </Text>
            <Text color={ORANGE} dimColor>{thinking.slice(0, viewCols - 5)}</Text>
          </Box>
        )}

        <Text dimColor>{dotSep}</Text>

        {newerCnt > 0 && (
          <Text color={ORANGE} dimColor>{`  ↑ ${newerCnt} newer  (/activity-down)`}</Text>
        )}

        {visible.length === 0 && (
          <Text dimColor>  no activity yet~</Text>
        )}

        {visible.map(ev => {
          const isAgent  = ev.kind === 'agent'
          const activeEv = !ev.isDone
          const liveEvMs = activeEv ? now - ev.startMs : (ev.durationMs ?? 0)
          const arrow    = activeEv
            ? (isAgent ? '⬇ ' : '↓ ')
            : (isAgent ? '⬆ ' : '↑ ')
          const durStr   = activeEv
            ? `  ${elapsed(liveEvMs)}`
            : ev.durationMs !== undefined ? `  ${elapsed(ev.durationMs)}` : ''
          const lbl      = ev.label
            ? `  ${ev.label.slice(0, viewCols - 22)}`
            : ''
          const color    = activeEv
            ? (isAgent ? 'cyan' : 'yellow')
            : durColor(ev.durationMs)
          const lineBar  = activeEv ? heartBar(tickVal, barW) : null

          return (
            <Box key={ev.id} flexDirection="column">
              <Text
                color={color}
                bold={activeEv && isAgent}
                dimColor={!activeEv && color == null}
              >
                {arrow}{ev.name.slice(0, 14).padEnd(14)}{durStr}{lbl}
              </Text>
              {lineBar !== null && (
                <Box paddingLeft={3}>
                  <Text color={isAgent ? 'cyan' : PINK} dimColor>{lineBar}</Text>
                </Box>
              )}
            </Box>
          )
        })}

        {olderCnt > 0 && (
          <Text color={ORANGE} dimColor>{`  ↓ ${olderCnt} older  (/activity-up)`}</Text>
        )}

      </Box>
    )
  })
}
