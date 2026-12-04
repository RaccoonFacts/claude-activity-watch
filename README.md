# activity-watch - DONT USE THIS IS HOT GARBAGE GOING TO BUILD SOMETHING ELSE I HATE VIBE CODING

A Claude Code mod that opens a live **Activity** pane showing every tool call and agent spawn as it happens, with a status line entry for whatever is currently running.

## What it shows

```
◈ fork          resuming branch audit        ← running agent (cyan)
· Read          /path/to/file.ts (12ms)      ← done tool (dim)
▸ Bash          git status                   ← running tool (yellow)
◆ Explore       find files matching *.tsx    ← done agent (cyan)
```

- `▸` / `·` — tool running / done
- `◈` / `◆` — agent running / done (cyan; always highlighted)
- Status line shows current in-flight tool or `>> agent-type` when an agent is spawning
- MCP tool names are trimmed to the action part
- `/activity` reopens the pane if closed

## Install

At the Claude Code prompt:

```
/plugin install activity-watch --marketplace RaccoonFacts/claude-activity-watch
```

From a shell:

```
claude plugin install activity-watch --marketplace RaccoonFacts/claude-activity-watch
```

**Desktop app:** click **+** next to the prompt box → Plugins → Add marketplace with `RaccoonFacts/claude-activity-watch` → Add plugin.
