import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session, SessionState } from '../src/model.js';
import { toSessions, type SourceResult } from '../src/sources/claude.js';
import { POLL_MS, afterNotify, startMemory, startWatching, step, type Row, type Snapshot } from '../src/watch.js';

// The memory of the polls of the page (card N3, slice b). `step` is a pure function, so a transition is one call;
// the schedule is the only thing that needs a clock, and it runs on fake timers.

const T0 = 1_700_000_000_000;
const ok = (...sessions: Session[]): SourceResult => ({ ok: true, sessions });
const fail = (reason: 'not-found' | 'timeout' | 'bad-output' | 'stopped' = 'timeout'): SourceResult => ({ ok: false, reason });
function session(id: string, state: SessionState, extra: Partial<Session> = {}): Session {
  return { provider: 'claude-code', id, state, project: id, ...extra };
}

// Runs the answers one after another, a poll every POLL_MS; hands back what each step said.
function run(answers: SourceResult[], notifyOn = true) {
  let memory = startMemory();
  const steps = answers.map((answer, i) => {
    const result = step(memory, answer, T0 + i * POLL_MS, notifyOn);
    memory = result.memory;
    return result;
  });
  return { steps, notified: steps.reduce((sum, s) => sum + s.notify.length, 0) };
}

describe('T3 who is notified', () => {
  it('a session that is already waiting at the first poll is not notified (no transition was seen)', () => {
    expect(run([ok(session('a', 'waiting'))]).notified).toBe(0);
  });

  it('a session that was not waiting and now waits is notified once, with its folder', () => {
    const { steps } = run([ok(session('a', 'working')), ok(session('a', 'waiting'))]);
    expect(steps[0]!.notify).toEqual([]);
    expect(steps[1]!.notify.map((r) => r.project)).toEqual(['a']);
  });

  it('three polls of "waiting", the reason changing, give one notification in all', () => {
    const waiting = (reason: Session['reason']) => ok(session('a', 'waiting', { reason }));
    expect(run([ok(session('a', 'working')), waiting('permission'), waiting('input'), waiting('other')]).notified).toBe(1);
  });

  it('waiting, working, waiting again gives two', () => {
    const { notified } = run([ok(session('a', 'working')), ok(session('a', 'waiting')), ok(session('a', 'working')), ok(session('a', 'waiting'))]);
    expect(notified).toBe(2);
  });

  it('from idle, from unknown and a new session that is already waiting give one each', () => {
    expect(run([ok(session('a', 'idle')), ok(session('a', 'waiting'))]).notified).toBe(1);
    expect(run([ok(session('a', 'unknown')), ok(session('a', 'waiting'))]).notified).toBe(1);
    expect(run([ok(session('a', 'working')), ok(session('a', 'working'), session('b', 'waiting'))]).notified).toBe(1);
  });

  it('two sessions that start waiting at one poll give two notifications', () => {
    const { steps } = run([ok(session('a', 'working'), session('b', 'working')), ok(session('a', 'waiting'), session('b', 'waiting'))]);
    expect(steps[1]!.notify).toHaveLength(2);
  });

  it('B4 a failed poll between two "waiting" does not reset the memory: no second notification', () => {
    const { notified } = run([ok(session('a', 'working')), ok(session('a', 'waiting')), fail(), ok(session('a', 'waiting'))]);
    expect(notified).toBe(1);
  });

  it('B2 the first poll that succeeds is the baseline, also after failed ones', () => {
    expect(run([fail('not-found'), fail('timeout'), ok(session('a', 'waiting'))]).notified).toBe(0);
  });

  it('a session that waits at the first poll and is back to working and waiting again is notified once', () => {
    expect(run([ok(session('a', 'waiting')), ok(session('a', 'working')), ok(session('a', 'waiting'))]).notified).toBe(1);
  });
});

describe('T4 keys of sessions without an id of their own', () => {
  const raw = [
    { cwd: '/w/alpha', startedAt: 1_000, status: 'busy' },
    { cwd: '/w/beta', startedAt: 2_000, status: 'busy' },
  ];
  const waitingRaw = raw.map((r) => ({ ...r, status: 'waiting' }));

  it('the same two answers in the other order are no transition and give the same snapshot', () => {
    let memory = startMemory();
    const first = step(memory, ok(...toSessions(raw)), T0, true);
    memory = first.memory;
    const second = step(memory, ok(...toSessions([raw[1]!, raw[0]!])), T0 + POLL_MS, true);
    expect(second.notify).toEqual([]);
    expect(second.snapshot).toEqual(first.snapshot);
    expect(second.publish).toBe(false);
  });

  it('a transition of one of them is found whichever place it has in the answer', () => {
    let memory = startMemory();
    memory = step(memory, ok(...toSessions(raw)), T0, true).memory;
    const next = step(memory, ok(...toSessions([waitingRaw[1]!, raw[0]!])), T0 + POLL_MS, true);
    expect(next.notify.map((r) => r.project)).toEqual(['beta']);
  });

  it('the id of the source never reaches the snapshot', () => {
    const { steps } = run([ok(session('secret-session-id', 'waiting', { project: 'api' }))]);
    expect(JSON.stringify(steps[0]!.snapshot)).not.toContain('secret-session-id');
  });
});

describe('T5 the switch', () => {
  it('with the notification off nobody is notified and there is no notification error', () => {
    const { steps, notified } = run([ok(session('a', 'working')), ok(session('a', 'waiting'))], false);
    expect(notified).toBe(0);
    expect(steps[1]!.snapshot.notifyError).toBeUndefined();
    expect(steps[1]!.snapshot.waiting).toHaveLength(1); // the page still shows who waits
  });
});

describe('T6 the gate of publishing', () => {
  const a = session('a', 'working');
  const b = session('b', 'idle');

  function second(answer: SourceResult, first: SourceResult = ok(a, b)) {
    const one = step(startMemory(), first, T0, true);
    return step(one.memory, answer, T0 + POLL_MS, true);
  }

  it('the first snapshot is published', () => {
    expect(step(startMemory(), ok(a), T0, true).publish).toBe(true);
  });

  it('the same data, also in another order, is not published again', () => {
    expect(second(ok(a, b)).publish).toBe(false);
    expect(second(ok(b, a)).publish).toBe(false);
  });

  it('a change of a state, of the set of sessions or of the reason is published', () => {
    expect(second(ok(a, session('b', 'working'))).publish).toBe(true);
    expect(second(ok(a)).publish).toBe(true);
    expect(second(ok(a, b, session('c', 'idle'))).publish).toBe(true);
    const waiting = (reason: Session['reason']) => ok(session('w', 'waiting', { reason }));
    expect(second(waiting('input'), waiting('permission')).publish).toBe(true);
  });

  it('a failed source is published once, and again when its reason changes', () => {
    const one = step(startMemory(), ok(a), T0, true);
    const down = step(one.memory, fail('timeout'), T0 + POLL_MS, true);
    expect(down.publish).toBe(true);
    expect(down.snapshot.source).toBe('timeout');
    expect(down.snapshot.sessions.map((r) => r.project)).toEqual(['a']); // the last good snapshot stays under the banner
    const same = step(down.memory, fail('timeout'), T0 + 2 * POLL_MS, true);
    expect(same.publish).toBe(false);
    expect(step(same.memory, fail('not-found'), T0 + 3 * POLL_MS, true).publish).toBe(true);
    const back = step(same.memory, ok(a), T0 + 3 * POLL_MS, true);
    expect(back.publish).toBe(true);
    expect(back.snapshot.source).toBeUndefined();
  });

  it('B7 a notification error is published, stays until a notification is sent, and then goes', () => {
    let memory = step(startMemory(), ok(session('a', 'working')), T0, true).memory;
    const moved = step(memory, ok(session('a', 'waiting')), T0 + POLL_MS, true);
    expect(moved.snapshot.notifyError).toBeUndefined(); // no attempt result yet: no error
    const failed = afterNotify(moved.memory, 'notify-send is not installed');
    expect(failed.publish).toBe(true);
    expect(failed.snapshot.notifyError).toBe('notify-send is not installed');
    const quiet = step(failed.memory, ok(session('a', 'waiting')), T0 + 2 * POLL_MS, true);
    expect(quiet.snapshot.notifyError).toBe('notify-send is not installed'); // no attempt, no change
    expect(quiet.publish).toBe(false);
    memory = quiet.memory;
    const sent = afterNotify(memory, undefined);
    expect(sent.publish).toBe(true);
    expect(sent.snapshot.notifyError).toBeUndefined();
    expect(afterNotify(sent.memory, undefined).publish).toBe(false);
  });
});

describe('T7 the order of those who wait', () => {
  it('the one that waits longer is first; at the first poll the start of the session tells it', () => {
    const { steps } = run([ok(session('late', 'waiting', { startedAt: T0 - 1_000 }), session('early', 'waiting', { startedAt: T0 - 90_000 }))]);
    expect(steps[0]!.snapshot.waiting.map((r) => r.project)).toEqual(['early', 'late']);
  });

  it('later the order is the order in which the server saw them wait, not the order of the answer', () => {
    const { steps } = run([
      ok(session('a', 'working'), session('b', 'working')),
      ok(session('b', 'waiting'), session('a', 'working')),
      ok(session('a', 'waiting'), session('b', 'waiting')),
      ok(session('b', 'waiting'), session('a', 'waiting')),
    ]);
    expect(steps[3]!.snapshot.waiting.map((r) => r.project)).toEqual(['b', 'a']);
  });
});

describe('the rows of the snapshot', () => {
  it('carry the folder, the state and the reason, and no more than the page needs', () => {
    const { steps } = run([ok(session('a', 'waiting', { reason: 'permission', startedAt: T0 - 5_000 }))]);
    const row = steps[0]!.snapshot.waiting[0] as Row;
    expect(Object.keys(row).sort()).toEqual(['age', 'id', 'project', 'reason', 'since', 'startedAt', 'state']);
    expect(row.id).toMatch(/^[0-9a-f]{16}$/);
  });
});

// Card N6a (D6, U13): the minutes since the start and the label are in the row, so the clock alone publishes when they change.
describe('U13 the minutes and the label of a row (card N6a)', () => {
  const MIN = 60_000;
  const counters = { input: 1, output: 2, cacheRead: 3, cacheCreation: 4 };

  it('age: whole minutes since the start, not for done and failed; the same answer a minute later is published, within the minute it is not', () => {
    const answer = ok(session('a', 'working', { startedAt: T0 - 5 * MIN - 20_000 }), session('d', 'done', { startedAt: T0 - MIN }), session('f', 'failed', { startedAt: T0 - MIN }));
    const first = step(startMemory(), answer, T0, true);
    const byProject = (s: Snapshot) => Object.fromEntries(s.sessions.map((r) => [r.project, r]));
    expect(byProject(first.snapshot).a!.age).toBe(5);
    expect('age' in byProject(first.snapshot).d!).toBe(false);
    expect('age' in byProject(first.snapshot).f!).toBe(false);
    const same = step(first.memory, answer, T0 + 10_000, true);
    expect(same.publish).toBe(false);
    const next = step(same.memory, answer, T0 + MIN, true);
    expect(next.publish).toBe(true);
    expect(byProject(next.snapshot).a!.age).toBe(6);
  });

  it('a start in the future is age 0', () => {
    const { snapshot } = step(startMemory(), ok(session('a', 'working', { startedAt: T0 + MIN })), T0, true);
    expect(snapshot.sessions[0]!.age).toBe(0);
  });

  it('tokens only with a journal; stuck, quiet and spent only with the label; the minutes of the label alone publish', () => {
    // No start: only the minutes since the edit change with the clock.
    const answer = ok(session('a', 'working'), session('b', 'working'));
    const journals = new Map([['a', { answers: [{ tokens: counters, time: T0 - 30_000 }], lastEdit: T0 - 12 * MIN - 20_000 }]]);
    const first = step(startMemory(), answer, T0, true, journals);
    const [a, b] = first.snapshot.sessions.sort((x, y) => (x.project! < y.project! ? -1 : 1));
    expect(a).toMatchObject({ stuck: true, quiet: 12, tokens: counters, spent: counters });
    expect(Object.keys(b!).sort()).toEqual(['id', 'project', 'state']);
    const same = step(first.memory, answer, T0 + 10_000, true, journals);
    expect(same.publish).toBe(false);
    const next = step(same.memory, answer, T0 + MIN, true, journals);
    expect(next.publish).toBe(true);
    expect(next.snapshot.sessions.find((r) => r.project === 'a')!.quiet).toBe(13);
  });

  it('a journal without the label gives tokens and no stuck, quiet or spent', () => {
    const journals = new Map([['a', { answers: [{ tokens: counters, time: T0 - 30_000 }], lastEdit: T0 - 2 * MIN }]]);
    const { snapshot } = step(startMemory(), ok(session('a', 'working')), T0, true, journals);
    expect(Object.keys(snapshot.sessions[0]!).sort()).toEqual(['id', 'project', 'state', 'tokens']);
  });
});

// The 10 seconds of the card are written as the number here, not taken from POLL_MS: a test that reads the constant would pass whatever it says.
describe('T1 the schedule', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const make = (answers: SourceResult[], notify?: (row: Row) => Promise<string | undefined>) => {
    const read = vi.fn(async () => answers[Math.min(read.mock.calls.length - 1, answers.length - 1)]!);
    const published: Snapshot[] = [];
    const watch = startWatching({ read, publish: (snapshot) => published.push(snapshot), notify });
    return { read, published, watch };
  };

  it('the first poll is at once, the second at 10000 ms and not at 9999', async () => {
    const { read, watch } = make([ok(session('a', 'working'))]);
    await vi.advanceTimersByTimeAsync(0);
    expect(read).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(9_999);
    expect(read).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(read).toHaveBeenCalledTimes(2);
    watch.stop();
  });

  it('a read that throws is a source that stopped, not an answer in a format nobody understands', async () => {
    const published: Snapshot[] = [];
    const watch = startWatching({ read: () => Promise.reject(new Error('boom')), publish: (snapshot) => published.push(snapshot) });
    await vi.advanceTimersByTimeAsync(0);
    expect(published.map((snapshot) => snapshot.source)).toEqual(['stopped']);
    watch.stop();
  });

  it('W-L: until the first poll ends the snapshot says it is loading; an answer or a failure of the source ends the loading, and a later poll does not bring it back', async () => {
    for (const first of [ok(), ok(session('a', 'working')), fail('timeout')]) {
      let answer: (result: SourceResult) => void = () => {};
      const read = vi.fn(() => (read.mock.calls.length === 1 ? new Promise<SourceResult>((resolve) => (answer = resolve)) : Promise.resolve(fail('stopped'))));
      const published: Snapshot[] = [];
      const watch = startWatching({ read, publish: (snapshot) => published.push(snapshot) });
      await vi.advanceTimersByTimeAsync(0);
      expect(watch.snapshot()).toEqual({ sessions: [], waiting: [], loading: true });
      answer(first);
      await vi.advanceTimersByTimeAsync(0);
      expect(published).toHaveLength(1);
      expect(published[0]!.loading).toBeUndefined();
      expect(watch.snapshot().loading).toBeUndefined();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(watch.snapshot().loading).toBeUndefined();
      watch.stop();
    }
  });

  it('stop ends the polls', async () => {
    const { read, watch } = make([ok(session('a', 'working'))]);
    await vi.advanceTimersByTimeAsync(0);
    watch.stop();
    await vi.advanceTimersByTimeAsync(50_000);
    expect(read).toHaveBeenCalledTimes(1);
  });

  // C-1 (code review, round 1): a read that takes longer than the interval must not be overtaken by the next ones. The session waits from 20 s on; the
  // read of 10 s is slow (it comes at 35 s) and holds the answer "working" of its own moment. Applied after the newer ones it would put the session back
  // to "working" after the sound for its wait, and the next poll would sound again.
  it('C-1: a poll that is still reading is not overtaken by the ones after it: the session that waits is notified once, not again when the slow read comes', async () => {
    const t0 = Date.now();
    const read = vi.fn(async () => {
      const at = Date.now() - t0;
      const answer = ok(session('a', at >= 20_000 ? 'waiting' : 'working'));
      if (at === 10_000) await new Promise((resolve) => setTimeout(resolve, 25_000));
      return answer;
    });
    const notify = vi.fn<(row: Row) => Promise<string | undefined>>(async () => undefined);
    const watch = startWatching({ read, publish: () => {}, notify });
    await vi.advanceTimersByTimeAsync(45_000);
    expect(notify, 'one sound for one wait').toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0]![0]!.project).toBe('a');
    watch.stop();
  });

  it('C-1: the polls go on after a slow read ends: one more poll comes at the next interval', async () => {
    let calls = 0;
    const read = vi.fn(async () => {
      calls += 1;
      if (calls === 2) await new Promise((resolve) => setTimeout(resolve, 25_000));
      return ok(session('a', 'working'));
    });
    const watch = startWatching({ read, publish: () => {} });
    await vi.advanceTimersByTimeAsync(34_999);
    expect(read, 'at 0 s and at 10 s; the polls of 20 s and 30 s wait for the slow read').toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(read, 'at 40 s the poll runs again').toHaveBeenCalledTimes(3);
    watch.stop();
  });

  // The flag of C-1 holds a poll between its read and its answer, not its notification: a notifier that never answers (the program hangs) must not stop the polls.
  it('C-1: a notifier that does not answer does not hold the polls: the source is read at every interval', async () => {
    const notify = vi.fn<(row: Row) => Promise<string | undefined>>(() => new Promise(() => {}));
    const read = vi.fn(async () => ok(session('a', read.mock.calls.length === 1 ? 'working' : 'waiting')));
    const watch = startWatching({ read, publish: () => {}, notify });
    await vi.advanceTimersByTimeAsync(40_000);
    expect(notify, 'the session is notified once').toHaveBeenCalledTimes(1);
    expect(read, 'a poll at 0, 10, 20, 30 and 40 s').toHaveBeenCalledTimes(5);
    watch.stop();
  });

  it('a transition calls the notifier once, and a failure it reports is published as the notification error', async () => {
    const notify = vi.fn((row: Row) => Promise.resolve<string | undefined>(row.project === 'a' ? 'blocked by the system' : undefined));
    const { published, watch } = make([ok(session('a', 'working')), ok(session('a', 'waiting')), ok(session('a', 'waiting'))], notify);
    await vi.advanceTimersByTimeAsync(0);
    expect(notify).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0]![0]!.project).toBe('a');
    expect(published.at(-1)!.notifyError).toBe('blocked by the system');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(watch.snapshot().notifyError).toBe('blocked by the system');
    watch.stop();
  });

  it('without a notifier the page still gets the waiting rows', async () => {
    const { watch } = make([ok(session('a', 'working')), ok(session('a', 'waiting'))]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(watch.snapshot().waiting).toHaveLength(1);
    expect(watch.snapshot().notifyError).toBeUndefined();
    watch.stop();
  });

  // T8: the switch "Sound and notification" of the panel (card N3c, design §5.4). The flag lives in the memory of the watch only.
  it('T8-a: a session that began to wait while the switch was off is not notified when it is turned on; the next one is', async () => {
    const notify = vi.fn<(row: Row) => Promise<string | undefined>>(async () => undefined);
    const { watch } = make([ok(session('a', 'working'), session('b', 'working')), ok(session('a', 'waiting'), session('b', 'working')), ok(session('a', 'waiting'), session('b', 'working')), ok(session('a', 'waiting'), session('b', 'waiting'))], notify);
    expect(typeof watch.setNotify).toBe('function');
    await vi.advanceTimersByTimeAsync(0);
    watch.setNotify(false);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(notify).not.toHaveBeenCalled();
    watch.setNotify(true);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(notify).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0]![0]!.project).toBe('b');
    watch.stop();
  });

  it('T8-b: turning the switch publishes at once, only when the state changes; off is `notifyOff: true`, on has no field', async () => {
    const { published, watch } = make([ok(session('a', 'working'))]);
    expect(typeof watch.setNotify).toBe('function');
    await vi.advanceTimersByTimeAsync(0);
    const before = published.length;
    watch.setNotify(false);
    expect(published).toHaveLength(before + 1);
    expect(published.at(-1)!.notifyOff).toBe(true);
    watch.setNotify(false);
    expect(published).toHaveLength(before + 1);
    watch.setNotify(true);
    expect(published).toHaveLength(before + 2);
    expect('notifyOff' in published.at(-1)!).toBe(false);
    watch.stop();
  });

  it('T8-c: a failed notification turns the switch off and keeps the error; turned on, the next session is tried, and a sent one clears the error', async () => {
    const notify = vi.fn<(row: Row) => Promise<string | undefined>>(async () => undefined).mockResolvedValueOnce('blocked');
    const sessions = (...waiting: string[]) => ok(...['a', 'b', 'c'].map((id) => session(id, waiting.includes(id) ? 'waiting' : 'working')));
    const { published, watch } = make([sessions(), sessions('a'), sessions('a', 'b'), sessions('a', 'b', 'c')], notify);
    expect(typeof watch.setNotify).toBe('function');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(published.at(-1)!.notifyError).toBe('blocked');
    expect(published.at(-1)!.notifyOff).toBe(true);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(notify).toHaveBeenCalledTimes(1);
    watch.setNotify(true);
    expect('notifyOff' in published.at(-1)!).toBe(false);
    expect(published.at(-1)!.notifyError).toBe('blocked');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(notify).toHaveBeenCalledTimes(2);
    expect(notify.mock.calls[1]![0]!.project).toBe('c');
    expect(published.at(-1)!.notifyError).toBeUndefined();
    expect('notifyOff' in published.at(-1)!).toBe(false);
    watch.stop();
  });

  it('T8-d: started with `on: false` the first snapshot says the switch is off; started without it there is no field', async () => {
    const published: Snapshot[] = [];
    const off = startWatching({ read: async () => ok(session('a', 'working')), publish: (snapshot) => published.push(snapshot), on: false });
    await vi.advanceTimersByTimeAsync(0);
    expect(published[0]!.notifyOff).toBe(true);
    off.stop();
    const { published: plain, watch } = make([ok(session('a', 'working'))]);
    await vi.advanceTimersByTimeAsync(0);
    expect('notifyOff' in plain[0]!).toBe(false);
    watch.stop();
  });

  it('T8-e: the flag survives the polls that come after it (the memory is rebuilt at every poll)', async () => {
    const notify = vi.fn<(row: Row) => Promise<string | undefined>>(async () => undefined);
    const { published, watch } = make([ok(session('a', 'working')), ok(session('a', 'working')), ok(session('a', 'waiting'))], notify);
    expect(typeof watch.setNotify).toBe('function');
    await vi.advanceTimersByTimeAsync(0);
    watch.setNotify(false);
    const from = published.length - 1;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(watch.snapshot().notifyOff).toBe(true);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(watch.snapshot().notifyOff).toBe(true);
    expect(published.length).toBeGreaterThan(from + 1);
    expect(published.slice(from).every((snapshot) => snapshot.notifyOff === true)).toBe(true);
    expect(notify).not.toHaveBeenCalled();
    watch.stop();
  });
});
