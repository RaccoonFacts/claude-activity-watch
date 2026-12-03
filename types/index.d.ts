export type ActivityEvent = {
  id: string
  kind: 'tool' | 'agent'
  name: string
  label: string
  isDone: boolean
  startMs: number
  durationMs?: number
}

declare module 'claude-code' {
  interface PluginState {
    'activity-watch': {
      events: Shaped<ActivityEvent[]>
      scroll: number
      tick: number
      thinking: string
      tokens: { input: number; output: number }
      danceVariant: number
      lastDone: number
      totalDone: number
      lastLevelUp: number
      lastCelebration: number
      combo: { count: number; lastMs: number }
    }
  }
}
