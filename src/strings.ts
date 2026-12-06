// The words of the product that a person reads, in one table (card N3, decision of the founder 03.12 and 06.12).
// A word changes here and in no other file; the tests of the server and of the notifier check the form (the classes, the
// arguments), and compare the words with this table.

export const STRINGS = {
  // The system notification: the title, the text after the name of the folder, and the sound (an empty one: no sound).
  notifyTitle: 'Crewload',
  notifyBody: 'Claude Code is waiting for you',
  soundMac: 'Glass',
  soundLinux: 'message-new-instant',
  // The panel "Waiting for you" (the mock of card N3, F3: the steps are macOS and Linux, no Windows). A value with a tag is the markup
  // of the product itself: no name of a folder and no other data is ever put through this table.
  panelTitle: 'Waiting for you',
  panelNobody: 'Nobody is waiting. You’ll hear a chime when an agent asks something.',
  unknownFolder: 'unknown folder',
  blockedTitle: 'Your system blocked notifications',
  blockedBody: 'Crewload can’t alert you when an agent asks. The list below still updates.',
  blockedHow: 'How to turn them on',
  blockedMac: 'macOS: System Settings → Notifications → your terminal app → Allow notifications.',
  blockedLinux: 'Linux: make sure a notification daemon is running (for example, <code>dunst</code>).',
  blockedCheck: 'Run <code>npx crewload --test-notification</code> to check.',
} as const;
