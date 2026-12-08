# Changelog

## 0.1.0

First release.

- `npx crewload` serves a page of your Claude Code agents on 127.0.0.1: a map of folders and sessions, and a list of the sessions that wait for you.
- A system notification tells you when an agent starts to wait for you; `--no-notify` or `CREWLOAD_NOTIFY=0` turns it off, `--test-notification` sends one now.
- `crewload sessions` prints the same sessions in the terminal; `--json` prints one record per session.
- A session that spends tokens with no file edit seen for ten minutes carries a label. It is a hint, not a measurement.
- Reads Claude Code sessions only; Codex sessions are not read in this version.
- Needs Node.js 22 or newer. Windows is not supported in this version: use WSL.
