import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'
import type { ActivityEvent } from '../types'

const PANE = 'activity-watch'

const events = atom(
  { plugin: 'activity-watch', key: 'events' } as const,
  [] as ActivityEvent[],
  { shape: 'events-1' },
)
const frame = atom({ plugin: 'activity-watch', key: 'frame' } as const, 0)

let seq = 0

// ── Anime girl ASCII frames ──────────────────────────────────────
// Each state has 4 frames, each frame is 4 lines of equal width.
type GirlState = 'idle' | 'tool' | 'agent' | 'done'

const GIRL: Record<GirlState, string[][]> = {
  idle: [
    ['  ∩∩  ', '(o‿o)', ' | |  ', ' ∪∪  '],
    ['  ∩∩  ', '(o‿o)', ' | |  ', ' ∪∪  '],
    ['  ∩∩  ', '(-‿-)', ' | |  ', ' ∪∪  '],  // blink
    ['  ∩∩  ', '(o‿o)', ' | |  ', ' ∪∪  '],
  ],
  tool: [
    ['  ∩∩  ', '(>‿<)', ' |⌨|  ', ' ∪∪  '],
    ['  ∩∩  ', '(>‿<)', '\\|⌨|  ', ' ∪∪  '],
    ['  ∩∩  ', '(>‿<)', ' |⌨|/ ', ' ∪∪  '],
    ['  ∩∩  ', '(>‿<)', '\\|⌨|/ ', ' ∪∪  '],
  ],
  agent: [
    ['  ∩∩  ', '(*‿*)', '\\| |/ ', ' ∪∪  '],
    ['  ∩∩  ', '(*‿*)!', ' | |  ', ' ∪∪  '],
    ['  ∩∩  ', '(*‿*)', '/| |\\ ', ' ∪∪  '],
    ['  ∩∩  ', '(*‿*)!', '\\| |/ ', ' ∪∪  '],
  ],
  done: [
    ['  ∩∩  ', '(^‿^)', ' | |ﾉ ', ' ∪∪  '],
    ['  ∩∩  ', '(^‿^)', ' | |  ', ' ∪∪  '],
    ['  ∩∩  ', '(^‿^)', 'ﾉ| |  ', ' ∪∪  '],
    ['  ∩∩  ', '(^‿^)', ' | |  ', ' ∪∪  '],
  ],
}

const GIRL_COLOR: Record<GirlState, string | undefined> = {
  idle:  undefined,
  tool:  'yellow',
  agent: 'cyan',
  done:  'green',
}

const GIRL_STATUS: Record<GirlState, string> = {
  idle:  '‥ Waiting...',
  tool:  '⚙  Working...',
  agent: '✦ Agent!',
  done:  '✓ Done!',
}

function girlState(list: ActivityEvent[]): GirlState {
  const active = list.filter(e => !e.isDone)
  if (active.length === 0) return list.length > 0 ? 'done' : 'idle'
  if (active.some(e => e.kind === 'agent')) return 'agent'
  return 'tool'
}

// Active label (most recent in-flight name)
function activeLabel(list: ActivityEvent[]): string {
  const active = list.filter(e => !e.isDone)
  if (active.length === 0) return ''
  return active[active.length - 1]!.name
}

// ── Marquee loading bar ──────────────────────────────────────────
function loadingBar(frameN: number, width: number, isAgent: boolean): string {
  const blockW = Math.max(4, Math.floor(width * 0.28))
  const travel = width - blockW
  const cycle = travel * 2
  const raw = (frameN * 2) % cycle
  const pos = raw < travel ? raw : cycle - raw
  return Array.from({ length: width }, (_, i) =>
    i >= pos && i < pos + blockW ? (isAgent ? '▓' : '█') : '░',
  ).join('')
}

function shortName(tool: string): string {
  if (tool.startsWith('mcp__')) {
    const parts = tool.split('__')
    return parts.slice(2).join('__') || tool
  }
  return tool
}

function labelFor(e: Record<string, unknown>): string {
  for (const k of ['command', 'file_path', 'pattern', 'path', 'prompt', 'query']) {
    const v = e[k]
    if (typeof v === 'string' && v.length > 0) {
      return v.replace(/\n/g, ' ').slice(0, 52)
    }
  }
  return ''
}

function elapsed(ms: number): string {
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`
}

// ── Register ─────────────────────────────────────────────────────
export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'activity', description: 'Open the activity watch pane' })
    void $.ui.open({ id: PANE, title: 'Activity' })
    $.clock.every(220, () => update($, frame, n => n + 1))
    return next(e)
  })

  on('command.run', { command: 'activity' }, async $ => {
    void $.ui.open({ id: PANE, title: 'Activity' })
    return { text: 'Activity pane opened.' }
  })

  on('agent.spawn', async ($, e, next) => {
    const id = `a${seq++}`
    const startMs = Date.now()
    const name = e.subagentType ?? 'agent'
    const label = e.description ?? e.prompt.replace(/\n/g, ' ').slice(0, 52)
    const ev: ActivityEvent = { id, kind: 'agent', name, label, isDone: false, startMs }

    await update($, events, list => [...list, ev].slice(-150))
    $.ui.status(`>> ${name}`)

    const result = await next(e)

    const durationMs = Date.now() - startMs
    await update($, events, list =>
      list.map(x => x.id === id ? { ...x, isDone: true, durationMs } : x),
    )
    $.ui.status(undefined)
    return result
  })

  on('tool.call', async ($, e, next) => {
    if (e.tool === 'Agent') return next(e)

    const id = `t${seq++}`
    const startMs = Date.now()
    const name = shortName(e.tool)
    const label = labelFor(e as unknown as Record<string, unknown>)
    const ev: ActivityEvent = { id, kind: 'tool', name, label, isDone: false, startMs }

    await update($, events, list => [...list, ev].slice(-150))
    $.ui.status(name)

    const result = await next(e)

    const durationMs = Date.now() - startMs
    await update($, events, list =>
      list.map(x => x.id === id ? { ...x, isDone: true, durationMs } : x),
    )
    $.ui.status(undefined)
    return result
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const list   = await read($, events)
    const frameN = await read($, frame)
    const state  = girlState(list)
    const frames = GIRL[state]
    const art    = frames[frameN % frames.length] ?? frames[0]!
    const color  = GIRL_COLOR[state]

    const viewRows = e.viewport?.rows ?? 24
    const viewCols = e.viewport?.columns ?? 80
    const barW = Math.max(12, Math.min(viewCols - 22, 36))

    // How many event rows fit below the girl (4 art lines + 1 gap + 1 header)
    const actRows = Math.max(1, viewRows - 7)
    const visible = list.slice(-actRows)

    // Status label beside the girl
    const statusLabel = state === 'tool' || state === 'agent'
      ? `${GIRL_STATUS[state]}  ${activeLabel(list)}`
      : GIRL_STATUS[state]

    return (
      <Box flexDirection="column" paddingX={1}>

        {/* Girl + status */}
        <Box flexDirection="row" marginBottom={1}>
          <Box flexDirection="column">
            {art.map((line, i) => (
              <Text key={i} color={color} bold={state !== 'idle' && state !== 'done'}>
                {line}
              </Text>
            ))}
          </Box>
          <Box flexDirection="column" paddingLeft={2} justifyContent="center">
            <Text color={color} bold>
              {statusLabel}
            </Text>
          </Box>
        </Box>

        {/* Activity feed */}
        {visible.length === 0 && <Text dimColor>No activity yet.</Text>}
        {visible.map(ev => {
          const isAgent = ev.kind === 'agent'
          const prefix  = isAgent ? (ev.isDone ? '◆ ' : '◈ ') : ev.isDone ? '· ' : '▸ '
          const dur     = ev.durationMs !== undefined ? `  (${elapsed(ev.durationMs)})` : ''
          const lbl     = ev.label.length > 0 ? `  ${ev.label}` : ''
          const bar     = !ev.isDone ? loadingBar(frameN, barW, isAgent) : null

          return (
            <Box key={ev.id} flexDirection="column">
              <Box>
                {!ev.isDone && isAgent  && <Text bold color="cyan">{prefix}{ev.name.padEnd(16)}{lbl}</Text>}
                {ev.isDone  && isAgent  && <Text dimColor color="cyan">{prefix}{ev.name.padEnd(16)}{lbl}{dur}</Text>}
                {!ev.isDone && !isAgent && <Text color="yellow">{prefix}{ev.name.padEnd(16)}{lbl}</Text>}
                {ev.isDone  && !isAgent && <Text dimColor>{prefix}{ev.name.padEnd(16)}{lbl}{dur}</Text>}
              </Box>
              {bar !== null && (
                <Box paddingLeft={3}>
                  <Text color={isAgent ? 'cyan' : 'yellow'} dimColor>
                    {bar}
                  </Text>
                </Box>
              )}
            </Box>
          )
        })}
      </Box>
    )
  })
}
