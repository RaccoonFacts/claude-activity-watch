import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'
import type { ActivityEvent } from '../types'
import { GIRL_FRAMES, GIRL_W, GIRL_H } from './girl'

const PANE   = 'activity-watch'
const PINK   = '#F472B6'
const ORANGE = '#D97757'

const events = atom(
  { plugin: 'activity-watch', key: 'events' } as const,
  [] as ActivityEvent[],
  { shape: 'events-1' },
)

let seq        = 0
let girlFrame  = 0

type GirlState = 'idle' | 'tool' | 'agent' | 'done'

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

const STATUS: Record<GirlState, string> = {
  idle:  'waiting...',
  tool:  'working!',
  agent: '✦ agent!',
  done:  '✓ done!',
}

const STATUS_COLOR: Record<GirlState, string> = {
  idle:  ORANGE,
  tool:  'yellow',
  agent: 'cyan',
  done:  'green',
}

function bar(frameN: number, width: number, isAgent: boolean): string {
  const blockW = Math.max(4, Math.floor(width * 0.3))
  const travel = width - blockW
  const raw    = (frameN * 2) % (travel * 2)
  const pos    = raw < travel ? raw : travel * 2 - raw
  const filled = isAgent ? '▓' : '█'
  return Array.from({ length: width }, (_, i) =>
    i >= pos && i < pos + blockW ? filled : '░',
  ).join('')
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
      return v.replace(/\n/g, ' ').slice(0, 52)
  }
  return ''
}

function elapsed(ms: number): string {
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'activity', description: 'Open activity watch pane' })
    void $.ui.open({ id: PANE, title: 'Activity' })

    $.clock.every(220, async () => {
      girlFrame = (girlFrame + 1) % 4
      const list   = await read($, events)
      const state  = girlState(list)
      const cells  = GIRL_FRAMES[state]?.[girlFrame]
      if (cells) {
        await $.ui.blit({ requestId: PANE, key: 'girl', cells, columns: GIRL_W, rows: GIRL_H })
      }
    })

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
    const { Box, Text, Raster } = $.ui.resolve(e)

    const list   = await read($, events)
    const state  = girlState(list)
    const cells  = GIRL_FRAMES[state]?.[girlFrame] ?? ''
    const sc     = STATUS_COLOR[state]

    const viewRows = e.viewport?.rows ?? 24
    const viewCols = e.viewport?.columns ?? 80
    const barW     = Math.max(14, Math.min(viewCols - 24, 36))
    const actRows  = Math.max(1, viewRows - GIRL_H - 4)
    const visible  = list.slice(-actRows)

    const activeName = activeLabel(list)
    const statusText = STATUS[state] + (activeName ? `  ${activeName}` : '')

    return (
      <Box flexDirection="column" paddingX={1}>

        {/* ── Girl pixel art + status ── */}
        <Box flexDirection="row" marginBottom={1} alignItems="center">
          <Raster key="girl" columns={GIRL_W} rows={GIRL_H} cells={cells} />
          <Box flexDirection="column" paddingLeft={2}>
            <Text color={sc} bold>{statusText}</Text>
            {state === 'agent' && <Text color="cyan" dimColor>{'✦ ✧ ✦ ✧ ✦'}</Text>}
          </Box>
        </Box>

        {/* ── Separator ── */}
        <Text dimColor>{'─'.repeat(Math.min(viewCols - 2, 42))}</Text>

        {/* ── Activity feed ── */}
        {visible.length === 0 && <Text dimColor>  no activity yet</Text>}
        {visible.map(ev => {
          const isAgent = ev.kind === 'agent'
          const running = !ev.isDone
          const prefix  = isAgent ? (running ? '◈ ' : '◆ ') : running ? '▸ ' : '· '
          const dur     = ev.durationMs !== undefined ? `  (${elapsed(ev.durationMs)})` : ''
          const lbl     = ev.label ? `  ${ev.label}` : ''
          const color   = running ? (isAgent ? 'cyan' : 'yellow') : undefined
          const lineBar = running ? bar(girlFrame, barW, isAgent) : null

          return (
            <Box key={ev.id} flexDirection="column">
              <Text color={color} bold={running && isAgent} dimColor={!running}>
                {prefix}{ev.name.padEnd(14)}{lbl}{dur}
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
    )
  })
}
