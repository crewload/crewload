// The words of the product that a person reads, in one table (card N3, decision of the founder 03.12 and 06.12).
// A word changes here and in no other file; the tests of the server and of the notifier check the form (the classes, the
// arguments), and compare the words with this table.

export const STRINGS = {
  // The system notification: the title, the text after the name of the folder, and the sound (an empty one: no sound).
  notifyTitle: 'Crewload',
  notifyBody: 'Claude Code is waiting for you',
  soundMac: 'Glass',
  soundLinux: 'message-new-instant',
} as const;
