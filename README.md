# crewload

Crewload shows your Claude Code sessions on a local page and tells you which of them are waiting for you.

![The Crewload map, sample data](https://github.com/crewload/crewload/raw/bdd85a88901df5146163ed0bf20ef6a642e4182c/docs/map.png)

*Sample data: the folders and sessions in the picture are made up.*

Crewload itself sends nothing over the network, and its page listens on 127.0.0.1 only. It learns which sessions are waiting from Claude Code's own list of sessions, and takes from the session logs only token counts and the times of file edits — never the conversation; what Claude Code itself sends is up to Claude Code. Installs no hooks and does not change your Claude Code settings.

Intended purpose of Crewload: Not intended for evaluating, ranking or monitoring people, or for decisions on hiring, promotion, dismissal or the allocation of tasks to people.

```bash
npx crewload
```

Crewload prints an address on 127.0.0.1. Open it in a browser: the map shows each folder with sessions and, next to it, the sessions that are waiting for you. When a session starts to wait, Crewload also tells you by a system notification.

```bash
npx crewload --no-notify
npx crewload sessions
npx crewload sessions --json
```

`--no-notify` serves the page without notifications (the same: `CREWLOAD_NOTIFY=0`). `sessions` lists the sessions in the terminal, `--json` prints one record per session.

Requires Node.js 22+. Windows: not supported in this version — use WSL. Crewload reads Claude Code sessions only; Codex sessions are not read in this version. It has 0 runtime dependencies. Run `npx crewload@latest` to get the newest version.

## What Crewload reads, writes and sends

- **network**: it listens on `127.0.0.1` and connects only to `127.0.0.1`, to find a copy of itself already running. Crewload answers only on 127.0.0.1 and localhost. Port forwarding through another host name is not supported.
- **shell**: it runs `claude agents --json --all` to list your sessions (Claude Code CLI reference, checked 2026-12-08), and `osascript` on macOS or `notify-send` on Linux to show a system notification.
- **filesystem**: it reads the journals of your sessions in `~/.claude/projects` and writes no file. It does not follow `CLAUDE_CONFIG_DIR`: a session whose journal lives there is listed, but shows no tokens and no label.

## The label "Spending, no edits"

**Spending, no edits** is a hint, not a measurement: it shows when a working session has made no file edit with Claude Code's file editing tools (Edit, Write, NotebookEdit) for 10 minutes and still used tokens in the last 10 minutes. Edits made any other way — through the shell (for example `sed -i`), the REPL or an MCP tool — are not seen, so the label can show while files are changing.

## Versioning

0.x: a minor version may change behaviour. See the [CHANGELOG](https://github.com/crewload/crewload/blob/main/CHANGELOG.md).

## Security and problems

How to report a vulnerability: [SECURITY.md](https://github.com/crewload/crewload/blob/main/SECURITY.md). Anything else: [issues](https://github.com/crewload/crewload/issues).

## License

MIT. Crewload is made by Webappski (info@webappski.com). Not affiliated with Anthropic, OpenAI or Atlassian.
