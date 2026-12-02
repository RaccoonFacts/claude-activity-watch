import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'
import type { ActivityEvent } from '../types'
import { STATE_FRAMES, BLINK_FRAME, GIRL_W, GIRL_H } from './girl'

const PANE   = 'activity-watch'
const ORANGE = '#D97757'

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

let seq       = 0
let blinkTick = 0

type GirlState = 'idle' | 'tool' | 'agent' | 'done'

function girlState(list: ActivityEvent[]): GirlState {
  const active = list.filter(e => !e.isDone)
  if (active.length === 0) return list.length > 0 ? 'done' : 'idle'
  if (active.some(e => e.kind === 'agent')) return 'agent'
  return 'tool'
}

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
  if (ms < 1000) return `${ms}ms`
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`
  return `${Math.floor(ms / 60000)}m${Math.floor((ms % 60000) / 1000)}s`
}

function durColor(ms?: number): string | undefined {
  if (ms === undefined) return undefined
  if (ms > 30000) return 'magenta'
  if (ms > 5000)  return 'yellow'
  return undefined
}

// kawaii bouncing bar: sparkles for tools, hearts for agents
function bar(frameN: number, width: number, isAgent: boolean): string {
  const blockW = Math.max(3, Math.floor(width * 0.28))
  const travel = width - blockW
  const raw    = (frameN * 2) % (travel * 2)
  const pos    = raw < travel ? raw : travel * 2 - raw
  const filled = isAgent ? '♥' : '✦'
  const empty  = isAgent ? '♡' : '✧'
  return Array.from({ length: width }, (_, i) =>
    i >= pos && i < pos + blockW ? filled : empty,
  ).join('')
}

function extractUsage(r: unknown): { input: number; output: number } | null {
  if (!r || typeof r !== 'object') return null
  const rr = r as Record<string, unknown>
  const u = rr['usage'] ?? rr['token_usage'] ?? rr['tokens']
  if (!u || typeof u !== 'object') return null
  const uu = u as Record<string, unknown>
  const input  = Number(uu['input_tokens']  ?? uu['input']  ?? 0)
  const output = Number(uu['output_tokens'] ?? uu['output'] ?? 0)
  return (input + output) > 0 ? { input, output } : null
}

const STATUS: Record<GirlState, string> = {
  idle:  'idle zzz',
  tool:  'working!',
  agent: '✦ agent!',
  done:  '✓ done~',
}

const STATUS_COLOR: Record<GirlState, string> = {
  idle:  ORANGE,
  tool:  'yellow',
  agent: 'cyan',
  done:  'green',
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'activity',       description: 'Open activity watch pane' })
    await $.command.register({ name: 'activity-up',    description: 'Scroll activity pane up (older events)' })
    await $.command.register({ name: 'activity-down',  description: 'Scroll activity pane down (newer events)' })
    await $.command.register({ name: 'activity-clear', description: 'Clear activity history' })
    void $.ui.open({ id: PANE, title: '✦ activity', position: 'top' })

    $.clock.every(220, async () => {
      blinkTick = (blinkTick + 1) % 22
      await update($, tick, n => (n + 1) % 999999)
    })

    return next(e)
  })

  on('command.run', { command: 'activity' }, async $ => {
    void $.ui.open({ id: PANE, title: '✦ activity', position: 'top' })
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
    await update($, events, l => l.map(x => x.id === id ? { ...x, isDone: true, durationMs: Date.now() - startMs } : x))
    await update($, thinkingAtom, () => '')
    $.ui.status(undefined)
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
    await update($, events, l => l.map(x => x.id === id ? { ...x, isDone: true, durationMs: Date.now() - startMs } : x))
    await update($, thinkingAtom, () => '')
    $.ui.status(undefined)
    const usage = extractUsage(result)
    if (usage) {
      await update($, tokensAtom, t => ({ input: t.input + usage.input, output: t.output + usage.output }))
    }
    return result
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Raster } = $.ui.resolve(e)

    const tickVal = await read($, tick)  // subscribe for 220ms live refresh

    const list        = await read($, events)
    const scrollOff   = await read($, scrollAtom)
    const tok         = await read($, tokensAtom)
    const thinking    = await read($, thinkingAtom)
    const state       = girlState(list)
    const shouldBlink = (state === 'idle' || state === 'tool') && blinkTick === 0
    const cells       = shouldBlink ? BLINK_FRAME : STATE_FRAMES[state]
    const sc          = STATUS_COLOR[state]
    const now         = Date.now()

    const viewRows  = e.viewport?.rows ?? 24
    const viewCols  = e.viewport?.columns ?? 80
    const barW      = Math.max(12, Math.min(viewCols - 22, 28))
    const feedRows  = Math.max(2, viewRows - GIRL_H - 7)

    // Scroll slice: 0 = most recent, positive = older
    const endIdx    = Math.max(feedRows, list.length - scrollOff)
    const startIdx  = Math.max(0, endIdx - feedRows)
    // newest at top: reverse the visible slice
    const visible   = list.slice(startIdx, endIdx).reverse()
    const olderCnt  = startIdx
    const newerCnt  = list.length - endIdx

    const runningEvts  = list.filter(ev => !ev.isDone)
    const doneEvts     = list.filter(ev => ev.isDone)
    const activeAgent  = runningEvts.find(ev => ev.kind === 'agent')
    const activeTool   = runningEvts.find(ev => ev.kind === 'tool')
    const statusSub    = activeAgent ? activeAgent.name : activeTool ? activeTool.name : ''
    const liveMs       = runningEvts.length > 0
      ? now - (runningEvts[runningEvts.length - 1]?.startMs ?? now)
      : 0

    // cute dotted separator
    const dotSep = '·˙·'.repeat(Math.floor(Math.min(viewCols - 2, 44) / 3)).slice(0, Math.min(viewCols - 2, 44))

    return (
      <Box flexDirection="column" paddingX={1}>

        {/* ── Chibi girl + live status panel ── */}
        <Box flexDirection="row" alignItems="flex-start">
          <Raster key="girl" columns={GIRL_W} rows={GIRL_H} cells={cells} />
          <Box flexDirection="column" paddingLeft={2} paddingTop={1}>
            <Text color={sc} bold>{STATUS[state]}</Text>
            {statusSub !== '' && <Text color={sc}>{statusSub}</Text>}
            <Text> </Text>
            <Text dimColor>{`${runningEvts.length} running`}</Text>
            <Text dimColor>{`${list.filter(e => e.kind === 'tool').length} tools  ${list.filter(e => e.kind === 'agent').length} agents  ${doneEvts.length} done`}</Text>
            {(tok.input + tok.output) > 0 && (
              <Text dimColor>{`tokens: ${(tok.input + tok.output).toLocaleString()}`}</Text>
            )}
            {runningEvts.length > 0 && (
              <Text color="yellow">{`⏱  ${elapsed(liveMs)}`}</Text>
            )}
          </Box>
        </Box>

        {/* ── Thinking indicator ── */}
        {thinking !== '' && (
          <Box flexDirection="row" paddingTop={0}>
            <Text color={ORANGE}>💭 </Text>
            <Text color={ORANGE} dimColor>{thinking.slice(0, viewCols - 5)}</Text>
          </Box>
        )}

        {/* ── Cute dotted separator ── */}
        <Text dimColor>{dotSep}</Text>

        {/* ── Scroll down indicator (newer = was at bottom, now means you scrolled away) ── */}
        {newerCnt > 0 && (
          <Text color={ORANGE} dimColor>{`  ↑ ${newerCnt} newer  (/activity-down)`}</Text>
        )}

        {/* ── Activity feed (newest at top) ── */}
        {visible.length === 0 && (
          <Text dimColor>  no activity yet  (zzz)</Text>
        )}
        {visible.map(ev => {
          const isAgent  = ev.kind === 'agent'
          const active   = !ev.isDone
          const liveEvMs = active ? now - ev.startMs : (ev.durationMs ?? 0)
          // ↓ = outgoing call, ↑ = returned result
          const arrow    = active
            ? (isAgent ? '⬇ ' : '↓ ')
            : (isAgent ? '⬆ ' : '↑ ')
          const durStr   = active
            ? `  ${elapsed(liveEvMs)}`
            : ev.durationMs !== undefined ? `  ${elapsed(ev.durationMs)}` : ''
          const lbl      = ev.label
            ? `  ${ev.label.slice(0, viewCols - 22)}`
            : ''
          const color    = active
            ? (isAgent ? 'cyan' : 'yellow')
            : durColor(ev.durationMs)
          const lineBar  = active ? bar(tickVal, barW, isAgent) : null

          return (
            <Box key={ev.id} flexDirection="column">
              <Text
                color={color}
                bold={active && isAgent}
                dimColor={!active && color == null}
              >
                {arrow}{ev.name.slice(0, 14).padEnd(14)}{durStr}{lbl}
              </Text>
              {lineBar !== null && (
                <Box paddingLeft={3}>
                  <Text color={isAgent ? 'cyan' : 'yellow'} dimColor>{lineBar}</Text>
                </Box>
              )}
            </Box>
          )
        })}

        {/* ── Scroll up indicator (older events below) ── */}
        {olderCnt > 0 && (
          <Text color={ORANGE} dimColor>{`  ↓ ${olderCnt} older  (/activity-up)`}</Text>
        )}

      </Box>
    )
  })
}
