// The words of the product that a person reads, in one table (card N3, decision of the founder 03.12 and 06.12).
// A word changes here and in no other file; the tests of the server and of the notifier check the form (the classes, the
// arguments), and compare the words with this table.
import type { SourceReason } from './sources/claude.js';

export const STRINGS = {
  // The system notification: the title, the text after the name of the folder, and the sound (an empty one: no sound).
  notifyTitle: 'Crewload',
  notifyBody: 'Claude Code is waiting for you',
  soundMac: 'Glass',
  soundLinux: 'message-new-instant',
  // The refusals of the server (card N3b): one line each, the body of the answer. `hostRefusal` is the letter of the card (§3, FB-49).
  hostRefusal: 'Crewload answers only on 127.0.0.1 and localhost. Port forwarding through another host name is not supported.',
  writeRefusal: 'Crewload takes a write only from its own page on this machine.',
  jsonOnly: 'Crewload takes a write only as application/json.',
  notJson: 'Crewload could not read the body of this write as JSON.',
  tooLarge: 'Crewload takes a write body of at most 4096 bytes.',
  // A second start of the same user (card N3b, §3): this line, a space and the address of the first one.
  alreadyRunningAt: 'Crewload is already running at',
  // The panel "Waiting for you" (the mock of card N3, F3: the steps are macOS and Linux, no Windows). A value with a tag is the markup
  // of the product itself: no name of a folder and no other data is ever put through this table.
  panelTitle: 'Waiting for you',
  panelNobody: 'Nobody is waiting. With Sound and notification on, you’ll hear a chime when an agent asks something.',
  notifySwitch: 'Sound and notification',
  unknownFolder: 'unknown folder',
  blockedTitle: 'Your system blocked notifications',
  blockedBody: 'Crewload can’t alert you when an agent asks. The list below still updates.',
  blockedHow: 'How to turn them on',
  blockedMac: 'macOS: System Settings → Notifications → your terminal app → Allow notifications.',
  blockedLinux: 'Linux: make sure a notification daemon is running (for example, <code>dunst</code>).',
  blockedCheck: 'Run <code>npx crewload --test-notification</code> to check.',
  // The header (the mock of card N3, `header()`): the line before the printed address, the quiet line and the tip it points at. The tip is variant A
  // of the founder, 08.12 (card N6a, Q-1 p.6), byte for byte: it names the session logs the label reads and the only things read from them.
  headerWhere: 'this machine',
  headerQuiet: 'Local only · sends nothing · no telemetry',
  headerTip: 'Crewload listens only on 127.0.0.1. It reads <code>claude agents --json</code> and, from Claude Code’s session logs in <code>~/.claude/projects</code>, takes only token counts and the times of file edits — never the conversation. Crewload itself sends nothing over the network; there is no account and no telemetry.',
  // The banner of a source that failed (decision F1-A of the founder, `Q-1-decision.md`; `stopped`: the card, "Решения founder", 06.12): the title of
  // the mock, one description for each reason. The words are the founder's, byte for byte; `Report this` follows the description of `bad-output` as a link.
  sourceTitle: '<code>claude agents</code> didn’t answer',
  sourceBody: {
    'not-found': 'Crewload can’t find the <code>claude</code> command on this machine. Install Claude Code or add it to your PATH, then reload.',
    timeout: '<code>claude agents --json</code> didn’t answer within 5 seconds. Crewload tries again every 10 seconds.',
    'version-too-old': 'Crewload reads Claude Code sessions with <code>claude agents --json</code>. This Claude Code doesn’t have that command yet — update it with <code>claude update</code>, then reload.',
    'bad-output': 'Claude Code answered in a format Crewload doesn’t understand — it may have changed.',
    stopped: '<code>claude agents --json</code> stopped before it finished. Crewload tries again every 10 seconds.',
  } satisfies Record<SourceReason, string>,
  reportThis: 'Report this',
  reload: 'Reload',
  // The map (the mock of card N3, N-1). The tiers are not drawn: a tier label is data the module asks for and never prints. The words of the
  // states are for the tip and the reading aloud of a leaf; `Idle` and `Unknown` are not in the mock (it draws no such session), see HANDOFF.
  machine: 'This machine',
  noSessions: 'no sessions yet',
  // The card with no session and the card before the first poll ended (the mock `n1-agent-map--empty.html` and `--loading.html`), less the words
  // the founder struck: Codex and spend (F2-A), "Sessions you sent to the background appear first." (06.12).
  emptyTitle: 'No agents in sight',
  emptyLine: 'Start <code>claude</code> in any terminal — Crewload finds them on its own.',
  emptyHow: 'How Crewload finds them',
  emptyHowClaude: 'Claude Code: reads <code>claude agents --json</code> every 10 seconds.',
  loadingTitle: 'Reading sessions…',
  loadingClaude: 'Claude Code — reading <code>claude agents --json</code>',
  tierFolder: 'Work folder',
  tierSession: 'Claude Code session',
  provider: 'Claude Code',
  session: 'session',
  sessions: 'sessions',
  folder: 'folder',
  folders: 'folders',
  waitingCount: 'waiting',
  active: 'active',
  stateWord: { working: 'Working', waiting: 'Waiting for you', idle: 'Idle', done: 'Done', failed: 'Exited with an error', unknown: 'Unknown' },
  // The label of card N6a (`npm.mjs:18`): a flag on a working session, not a state of it, so not in `stateWord`; and the end of the reading aloud of
  // every leaf (`npm.mjs:68`), now that a leaf opens the card of its session.
  stuckWord: 'Spending, no edits',
  opensCard: 'Opens session card.',
  // The session card (N-3, `npm.mjs:120-129`), less what F2-A and decision Q-1 struck (the title of what it does, the branch, the sub-agents, the
  // question, spend, the last actions). The phrase of the label is variant A of the founder, 02.12, with "seen" in its title since 08.12 (N6A-04,
  // variant A: the rule sees only the edits of the file editing tools): "No file edits seen for 14 min. It kept working
  // and used 1.9M tokens in and 21k out in that time. Check whether it is stuck."; "in" is the whole input of the model (Q-2, 08.12).
  cardAria: 'Session card: ',
  openCard: 'Open session card',
  closeCard: 'Close card',
  cardWaitingTitle: 'Waiting for your answer',
  cardFailedTitle: 'Exited with an error',
  cardStarted: 'Started',
  cardTokens: 'Tokens',
  escCloses: 'Esc closes the card.',
  stuckTitle: (quiet: string): string => `No file edits seen for ${quiet}`,
  stuckBody: (input: string, output: string): string => `It kept working and used ${input} tokens in and ${output} out in that time. Check whether it is stuck.`,
  tokensLine: (input: string, output: string, cache: string): string => `in ${input} · out ${output} · cache ${cache}`,
  // The card of the map, its line of sums and its legend (the mock of card N3, `sumline()` and `legendNpm()`; F2-A: no spend, no Codex, "idle" in
  // the legend). The words of the states in both are `stateWord` in lower case; the steps after `legendThreads` are the module's, from its bins.
  // `foldNote` is the sentence of the state `many` the founder kept (06.12, "three phrases"); the number in it is the fold of `view.ts`.
  mapAria: 'Agent map',
  summaryAria: 'Summary',
  legendAria: 'Legend',
  legendThreads: 'thicker thread — more active sessions:',
  legendBeads: 'beaded thread — nothing running',
  foldNote: (over: number): string => `Folders with more than ${over} sessions show only the sessions that need you; the rest is the number in the grey circle.`,
} as const;
