import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'
import type { ActivityEvent } from '../types'
import { ANIMATIONS, GIRL_W, GIRL_H, TICK_DIVISOR } from './girl_states'
import type { AnimState } from './girl_states'

const PANE   = 'activity-watch'
const ORANGE = '#D97757'
const PINK   = '#FF6B9D'
const TEAL   = '#00CED1'
const MINT   = '#98FF98'

const XP_PER_LEVEL = 10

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

const danceVariantAtom = atom(
  { plugin: 'activity-watch', key: 'danceVariant' } as const,
  0,
)

const lastDoneAtom = atom(
  { plugin: 'activity-watch', key: 'lastDone' } as const,
  0,
)

const totalDoneAtom = atom(
  { plugin: 'activity-watch', key: 'totalDone' } as const,
  0,
)

const lastLevelUpAtom = atom(
  { plugin: 'activity-watch', key: 'lastLevelUp' } as const,
  0,
)

const lastCelebrationAtom = atom(
  { plugin: 'activity-watch', key: 'lastCelebration' } as const,
  0,
)

const comboAtom = atom(
  { plugin: 'activity-watch', key: 'combo' } as const,
  { count: 0, lastMs: 0 },
)

let seq = 0

// ── Mood state machine ───────────────────────────────────────────────────────

type MoodState =
  | 'idle_fresh' | 'idle_bored' | 'idle_sleepy' | 'idle_zoned'
  | 'working_light' | 'working_hard' | 'working_stressed' | 'agent_hype'
  | 'done_quick' | 'done_normal' | 'done_relieved'
  | 'leveling_up' | 'combo_hype' | 'dance_a' | 'dance_b' | 'dance_c'
  | 'waving' | 'eating' | 'meditation' | 'sleeping'
  | 'typing_fast' | 'angry' | 'shocked' | 'laughing' | 'celebrating' | 'crying'

function moodToAnim(mood: MoodState): AnimState {
  switch (mood) {
    case 'idle_fresh':
    case 'idle_bored':
    case 'idle_sleepy':
    case 'idle_zoned':       return 'idle'
    case 'working_light':    return 'tool'
    case 'working_hard':     return 'tool'
    case 'working_stressed': return 'tool'
    case 'agent_hype':       return 'agent'
    case 'done_quick':       return 'done'
    case 'done_normal':      return 'done'
    case 'done_relieved':    return 'done'
    case 'leveling_up':      return 'dance_a'
    case 'combo_hype':       return 'dance_c'
    case 'dance_a':          return 'dance_a'
    case 'dance_b':          return 'dance_b'
    case 'dance_c':          return 'dance_c'
    case 'waving':           return 'waving'
    case 'eating':           return 'eating'
    case 'meditation':       return 'meditation'
    case 'sleeping':         return 'sleeping'
    case 'typing_fast':      return 'typing_fast'
    case 'angry':            return 'angry'
    case 'shocked':          return 'shocked'
    case 'laughing':         return 'laughing'
    case 'celebrating':      return 'celebrating'
    case 'crying':           return 'crying'
  }
}

function computeMood(
  list: ActivityEvent[],
  now: number,
  lastDone: number,
  danceVariant: number,
  combo: { count: number; lastMs: number },
  lastLevelUp: number,
  lastCelebration: number,
  tickVal: number,
): MoodState {
  const active      = list.filter(e => !e.isDone)
  const agentActive = active.filter(e => e.kind === 'agent')
  const toolActive  = active.filter(e => e.kind === 'tool')
  const since       = now - lastDone
  const isListEmpty = list.length === 0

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
    const single = active[0]!
    if ((now - single.startMs) > 60_000)             return 'crying'
    return 'working_light'
  }
  if (!isListEmpty && since < 800)                   return 'done_quick'
  if (!isListEmpty && since < 2500)                  return 'done_normal'
  if (!isListEmpty && since < 4500)                  return 'done_relieved'
  if (!isListEmpty && since < 9000)
    return (['dance_a', 'dance_b', 'dance_c'] as MoodState[])[danceVariant % 3]!
  if (isListEmpty && tickVal < 90)                   return 'waving'
  if (since < 15_000 || isListEmpty)                 return 'idle_fresh'
  if (since < 45_000)                                return 'idle_bored'
  if (since < 90_000)                                return 'idle_sleepy'
  if (since < 180_000)                               return 'eating'
  if (since < 300_000)                               return 'idle_zoned'
  if (since < 600_000)                               return 'meditation'
  return 'sleeping'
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

function heartBar(tickN: number, width: number): string {
  const blockW = Math.max(3, Math.floor(width * 0.28))
  const travel = Math.max(1, width - blockW)
  const raw    = (tickN * 2) % (travel * 2)
  const pos    = raw < travel ? raw : travel * 2 - raw
  return Array.from({ length: width }, (_, i) =>
    i >= pos && i < pos + blockW ? '♥' : '♡',
  ).join('')
}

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

// ── Labels & Colors ───────────────────────────────────────────────────────────

const MOOD_LABEL: Record<MoodState, string> = {
  idle_fresh:       'idle~ (ᵕ—ᴗ—)',
  idle_bored:       '(¬_¬)  bored...',
  idle_sleepy:      '(˘ω˘)  sleepy...',
  idle_zoned:       '(°.°)  zoning out',
  working_light:    '(•ᴗ•)  on it!',
  working_hard:     '(oᴗo)  busy!',
  working_stressed: '(o_O)  a lot!',
  agent_hype:       '✦ (ゝ∀・)  agent!!',
  done_quick:       '✓ (^ᴗ^)  done~',
  done_normal:      '✓ (˶ᵔ ᵕ ᵔ˶)  done!',
  done_relieved:    '✓ (´▽`)  phew~',
  leveling_up:      '★ LEVEL UP! ★',
  combo_hype:       '(ﾉ◕)ﾉ  combo!!',
  dance_a:          '♪ (ノ^ヮ^)ノ',
  dance_b:          '♫ (ﾉ◕ヮ◕)ﾉ',
  dance_c:          '♬ (灬°ω°灬)',
  waving:           '(•ᴗ•)ﾉ  hello~!',
  eating:           '( ˘ω˘ )  nom nom...',
  meditation:       '(ˉ ˉ∗)  zenning...',
  sleeping:         '(≧∇≦)ﾉ  zZZZZ',
  typing_fast:      '(oﾛo)  going brrr!!',
  angry:            '( ゜Д゜)  OVERLOADED!',
  shocked:          '(°O°)!!  agents!!',
  laughing:         '(≧▽≦)  hahaha!!',
  celebrating:      '(ﾉ◕ヮ◕)ﾉ★  MILESTONE!!',
  crying:           '(╥﹏╥)  when does it end...',
}

const MOOD_COLOR: Record<MoodState, string> = {
  idle_fresh:       ORANGE,
  idle_bored:       '#888',
  idle_sleepy:      '#666',
  idle_zoned:       '#555',
  working_light:    'yellow',
  working_hard:     'yellow',
  working_stressed: 'red',
  agent_hype:       'cyan',
  done_quick:       'green',
  done_normal:      'green',
  done_relieved:    'green',
  leveling_up:      'yellow',
  combo_hype:       PINK,
  dance_a:          PINK,
  dance_b:          'magenta',
  dance_c:          PINK,
  waving:           MINT,
  eating:           '#FFD700',
  meditation:       TEAL,
  sleeping:         '#888',
  typing_fast:      'yellow',
  angry:            'red',
  shocked:          'cyan',
  laughing:         PINK,
  celebrating:      'yellow',
  crying:           '#5588FF',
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

    const doneMs    = Date.now()
    const totalDone = await read($, totalDoneAtom)
    const newTotal  = totalDone + 1
    await update($, events, l =>
      l.map(x => x.id === id ? { ...x, isDone: true, durationMs: doneMs - startMs } : x),
    )
    await update($, thinkingAtom, () => '')
    $.ui.status(undefined)
    await update($, totalDoneAtom, () => newTotal)
    const combo = await read($, comboAtom)
    await update($, comboAtom, () =>
      doneMs - combo.lastMs < 3000
        ? { count: combo.count + 1, lastMs: doneMs }
        : { count: 1, lastMs: doneMs },
    )
    const newLevel = Math.floor(newTotal / XP_PER_LEVEL)
    if (newLevel > Math.floor(totalDone / XP_PER_LEVEL)) {
      await update($, lastLevelUpAtom, () => doneMs)
      if (newLevel % 5 === 0) {
        await update($, lastCelebrationAtom, () => doneMs)
      }
    }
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

    const doneMs    = Date.now()
    const totalDone = await read($, totalDoneAtom)
    const newTotal  = totalDone + 1
    await update($, events, l =>
      l.map(x => x.id === id ? { ...x, isDone: true, durationMs: doneMs - startMs } : x),
    )
    await update($, thinkingAtom, () => '')
    $.ui.status(undefined)
    await update($, totalDoneAtom, () => newTotal)
    const combo = await read($, comboAtom)
    await update($, comboAtom, () =>
      doneMs - combo.lastMs < 3000
        ? { count: combo.count + 1, lastMs: doneMs }
        : { count: 1, lastMs: doneMs },
    )
    const newLevel = Math.floor(newTotal / XP_PER_LEVEL)
    if (newLevel > Math.floor(totalDone / XP_PER_LEVEL)) {
      await update($, lastLevelUpAtom, () => doneMs)
      if (newLevel % 5 === 0) {
        await update($, lastCelebrationAtom, () => doneMs)
      }
    }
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

    const tickVal      = await read($, tick)
    const list         = await read($, events)
    const scrollOff    = await read($, scrollAtom)
    const tok          = await read($, tokensAtom)
    const thinking     = await read($, thinkingAtom)
    const lastDone     = await read($, lastDoneAtom)
    const danceVar     = await read($, danceVariantAtom)
    const totalDone    = await read($, totalDoneAtom)
    const lastLevelUp  = await read($, lastLevelUpAtom)
    const lastCelebrat = await read($, lastCelebrationAtom)
    const combo        = await read($, comboAtom)

    const now       = Date.now()
    const mood      = computeMood(list, now, lastDone, danceVar, combo, lastLevelUp, lastCelebrat, tickVal)
    const animState = moodToAnim(mood)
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
    const level       = Math.floor(totalDone / XP_PER_LEVEL)

    const activeAgent = active.find(ev => ev.kind === 'agent')
    const activeTool  = active.find(ev => ev.kind === 'tool')
    const statusSub   = activeAgent?.name ?? activeTool?.name ?? ''
    const liveMs      = active.length > 0
      ? now - (active[active.length - 1]?.startMs ?? now)
      : 0

    const sc  = MOOD_COLOR[mood]
    const eta = calcETA(list, now)

    const dotSep = '·˙·'.repeat(Math.floor(Math.min(viewCols - 2, 44) / 3)).slice(0, Math.min(viewCols - 2, 44))

    return (
      <Box flexDirection="column" paddingX={1}>

        {/* ── Chibi + live stats panel ── */}
        <Box flexDirection="row" alignItems="flex-start">
          <Raster key="girl" columns={GIRL_W} rows={GIRL_H} cells={cells} />
          <Box flexDirection="column" paddingLeft={2} paddingTop={1}>

            {/* Mood */}
            <Text color={sc} bold>{MOOD_LABEL[mood]}</Text>
            {statusSub !== '' && <Text color={sc} dimColor>{statusSub}</Text>}
            <Text> </Text>

            {/* Level + counts */}
            <Box flexDirection="row">
              <Text color={ORANGE}>Lv{level} </Text>
              <Text color="yellow">🔧 {String(toolsTotal).padEnd(4)}</Text>
              <Text color="cyan">✦ {agentsTotal}</Text>
            </Box>

            {/* Tokens */}
            {tokTotal > 0 && (
              <Text dimColor>⬡ {tokTotal.toLocaleString()} tok</Text>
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
