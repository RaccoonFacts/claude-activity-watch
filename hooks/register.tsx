import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'
import type { ActivityEvent } from '../types'

const PANE = 'activity-watch'
const ORANGE = '#D97757'   // Claude brand orange
const PINK   = '#F472B6'   // bow / ribbon

const events = atom(
  { plugin: 'activity-watch', key: 'events' } as const,
  [] as ActivityEvent[],
  { shape: 'events-1' },
)
const frame = atom({ plugin: 'activity-watch', key: 'frame' } as const, 0)

let seq = 0

// ── Art ──────────────────────────────────────────────────────────
// 5 lines per frame: [ears, face, bow, body, feet]
// Colors applied in render: ears=ORANGE, bow=PINK, face=state color

type Frame = readonly [string, string, string, string, string]
type GirlState = 'idle' | 'tool' | 'agent' | 'done'

const FRAMES: Record<GirlState, Frame[]> = {
  idle: [
    [' /\\ /\\ ', '(◕ω◕ )  ', '  >♡<   ', '   ||   ', '  ∪ ∪   '],
    [' /\\ /\\ ', '(◕ω◕ )  ', '  >♡<   ', '   ||   ', '  ∪ ∪   '],
    [' /\\ /\\ ', '(─ω─ )  ', '  >♡<   ', '   ||   ', '  ∪ ∪   '],  // blink
    [' /\\ /\\ ', '(◕ω◕ )  ', '  >♡<   ', '   ||   ', '  ∪ ∪   '],
  ],
  tool: [
    [' /\\ /\\ ', '(>ω< )  ', '  >♡<   ', '   ||⌨  ', '  ∪ ∪   '],
    [' /\\ /\\ ', '(>ω< )  ', '  >♡<   ', '  /||⌨  ', '  ∪ ∪   '],
    [' /\\ /\\ ', '(>ω<;)  ', '  >♡<   ', '   ||⌨  ', '  ∪ ∪   '],
    [' /\\ /\\ ', '(>ω<;)  ', '  >♡<   ', '  /||⌨  ', '  ∪ ∪   '],
  ],
  agent: [
    [' /\\ /\\ ', '(*ω* )! ', '  >♡<   ', ' \\||/   ', '  ∪ ∪   '],
    [' /\\ /\\ ', '(*ω* )  ', '  >♡<   ', '  ||/   ', '  ∪ ∪   '],
    [' /\\ /\\ ', '(*ω* )! ', '  >♡<   ', ' /||\\   ', '  ∪ ∪   '],
    [' /\\ /\\ ', '(*ω* )  ', '  >♡<   ', '  ||\\   ', '  ∪ ∪   '],
  ],
  done: [
    [' /\\ /\\ ', '(^ω^ )  ', '  >♡<   ', '   ||ﾉ  ', '  ∪ ∪   '],
    [' /\\ /\\ ', '(^ω^ )  ', '  >♡<   ', '   ||   ', '  ∪ ∪   '],
    [' /\\ /\\ ', '(^ω~^)  ', '  >♡<   ', '  ﾉ||   ', '  ∪ ∪   '],
    [' /\\ /\\ ', '(^ω^ )  ', '  >♡<   ', '   ||   ', '  ∪ ∪   '],
  ],
}

const FACE_COLOR: Record<GirlState, string> = {
  idle:  ORANGE,
  tool:  'yellow',
  agent: 'cyan',
  done:  'green',
}

const STATUS_TEXT: Record<GirlState, string> = {
  idle:  ' zzz...',
  tool:  ' working',
  agent: ' ✦ agent!',
  done:  ' ✓ done!',
}

// ── State helpers ────────────────────────────────────────────────
function girlState(list: ActivityEvent[]): GirlState {
  const active = list.filter(e => !e.isDone)
  if (active.length === 0) return list.length > 0 ? 'done' : 'idle'
  if (active.some(e => e.kind === 'agent')) return 'agent'
  return 'tool'
}

function activeLabel(list: ActivityEvent[]): string {
  const a = list.filter(e => !e.isDone)
  return a.length > 0 ? (a[a.length - 1]?.name ?? '') : ''
}

// ── Marquee loading bar ──────────────────────────────────────────
function bar(frameN: number, width: number, isAgent: boolean): string {
  const blockW = Math.max(4, Math.floor(width * 0.3))
  const travel = width - blockW
  const raw    = (frameN * 2) % (travel * 2)
  const pos    = raw < travel ? raw : travel * 2 - raw
  const filled = isAgent ? '▓' : '█'
  const empty  = '░'
  return Array.from({ length: width }, (_, i) =>
    i >= pos && i < pos + blockW ? filled : empty,
  ).join('')
}

// ── Tool helpers ─────────────────────────────────────────────────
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
      return v.replace(/\n/g, ' ').slice(0, 52)
  }
  return ''
}

function elapsed(ms: number): string {
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`
}

// ── Register ─────────────────────────────────────────────────────
export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'activity', description: 'Open activity watch pane' })
    void $.ui.open({ id: PANE, title: 'Activity' })
    $.clock.every(220, () => update($, frame, n => n + 1))
    return next(e)
  })

  on('command.run', { command: 'activity' }, async $ => {
    void $.ui.open({ id: PANE, title: 'Activity' })
    return { text: 'Activity pane opened.' }
  })

  on('agent.spawn', async ($, e, next) => {
    const id      = `a${seq++}`
    const startMs = Date.now()
    const name    = e.subagentType ?? 'agent'
    const label   = e.description ?? e.prompt.replace(/\n/g, ' ').slice(0, 52)
    await update($, events, l => [...l, { id, kind: 'agent', name, label, isDone: false, startMs }].slice(-150))
    $.ui.status(`✦ ${name}`)
    const result = await next(e)
    await update($, events, l => l.map(x => x.id === id ? { ...x, isDone: true, durationMs: Date.now() - startMs } : x))
    $.ui.status(undefined)
    return result
  })

  on('tool.call', async ($, e, next) => {
    if (e.tool === 'Agent') return next(e)
    const id      = `t${seq++}`
    const startMs = Date.now()
    const name    = shortName(e.tool)
    const label   = labelFor(e as unknown as Record<string, unknown>)
    await update($, events, l => [...l, { id, kind: 'tool', name, label, isDone: false, startMs }].slice(-150))
    $.ui.status(name)
    const result = await next(e)
    await update($, events, l => l.map(x => x.id === id ? { ...x, isDone: true, durationMs: Date.now() - startMs } : x))
    $.ui.status(undefined)
    return result
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)

    const list   = await read($, events)
    const frameN = await read($, frame)
    const state  = girlState(list)
    const frames = FRAMES[state]
    const art    = frames[frameN % frames.length] ?? frames[0]!
    const fc     = FACE_COLOR[state]

    const viewRows = e.viewport?.rows ?? 24
    const viewCols = e.viewport?.columns ?? 80
    const barW     = Math.max(14, Math.min(viewCols - 24, 36))
    const actRows  = Math.max(1, viewRows - 8)
    const visible  = list.slice(-actRows)

    // Status label: state word + current active tool/agent name
    const lbl = activeLabel(list)
    const statusLine = STATUS_TEXT[state] + (lbl ? `  ${lbl}` : '')

    // Sparkle decoration for agent state
    const sparkle = state === 'agent'
      ? (frameN % 2 === 0 ? ' ✦ ✧ ✦' : ' ✧ ✦ ✧')
      : ''

    return (
      <Box flexDirection="column" paddingX={1}>

        {/* ── Girl ── */}
        <Box flexDirection="column" marginBottom={1}>
          {/* ears */}
          <Text color={ORANGE} bold>{art[0]}{sparkle}</Text>
          {/* face + status (same line) */}
          <Box flexDirection="row">
            <Text color={fc} bold>{art[1]}</Text>
            <Text color={fc}>{statusLine}</Text>
          </Box>
          {/* bow */}
          <Text color={PINK}>{art[2]}</Text>
          {/* body */}
          <Text color={state === 'tool' ? 'yellow' : state === 'agent' ? 'cyan' : undefined} dimColor={state === 'idle'}>
            {art[3]}
          </Text>
          {/* feet */}
          <Text dimColor>{art[4]}</Text>
        </Box>

        {/* ── Separator ── */}
        <Text dimColor>{'─'.repeat(Math.min(viewCols - 2, 40))}</Text>

        {/* ── Activity feed ── */}
        <Box flexDirection="column" marginTop={0}>
          {visible.length === 0 && <Text dimColor>  no activity yet</Text>}
          {visible.map(ev => {
            const isAgent = ev.kind === 'agent'
            const running = !ev.isDone
            const prefix  = isAgent ? (running ? '◈ ' : '◆ ') : running ? '▸ ' : '· '
            const dur     = ev.durationMs !== undefined ? `  (${elapsed(ev.durationMs)})` : ''
            const lbl2    = ev.label ? `  ${ev.label}` : ''
            const lineBar = running ? bar(frameN, barW, isAgent) : null
            const color   = running ? (isAgent ? 'cyan' : 'yellow') : undefined

            return (
              <Box key={ev.id} flexDirection="column">
                <Text color={color} bold={running && isAgent} dimColor={!running}>
                  {prefix}{ev.name.padEnd(14)}{lbl2}{dur}
                </Text>
                {lineBar !== null && (
                  <Box paddingLeft={3}>
                    <Text color={color} dimColor>{lineBar}</Text>
                  </Box>
                )}
              </Box>
            )
          })}
        </Box>

      </Box>
    )
  })
}
