import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { notificationCommand, sendNotification, type NotifySpawn } from '../src/notify.js';
import { STRINGS } from '../src/strings.js';

// The system notification (card N3, slice b). The program is started with an argument list and no shell; the name of a
// folder is data after `--` and is never part of a script. Starting a program is a fake `spawn`: the macOS branch cannot
// run in the container, and no real window may appear on a developer's screen.

const HOSTILE = ['x" & do shell script "id', '-x', 'a\nb', '<img src=x onerror=1>', "it's", '$(id)'];

function afterDashes(args: string[]): string[] {
  const at = args.indexOf('--');
  expect(at).toBeGreaterThanOrEqual(0);
  return args.slice(at + 1);
}

describe('U1 macOS', () => {
  const command = notificationCommand('darwin', 'web-app')!;

  it('starts osascript by name, with the data after "--": the title and the body, two items', () => {
    expect(command.program).toBe('osascript');
    expect(afterDashes(command.args)).toEqual([STRINGS.notifyTitle, `web-app: ${STRINGS.notifyBody}`]);
    expect(command).not.toHaveProperty('shell');
  });

  it('keeps the name of the folder out of every item before "--" (the script is ours, the name is data)', () => {
    const before = command.args.slice(0, command.args.indexOf('--'));
    expect(before.length).toBeGreaterThan(0);
    for (const item of before) expect(item).not.toContain('web-app');
  });
});

describe('U2 Linux', () => {
  it('starts notify-send with "--" before the two items of data', () => {
    const command = notificationCommand('linux', 'web-app')!;
    expect(command.program).toBe('notify-send');
    expect(afterDashes(command.args)).toEqual([STRINGS.notifyTitle, `web-app: ${STRINGS.notifyBody}`]);
    expect(command.args.slice(0, command.args.indexOf('--')).join(' ')).not.toContain('web-app');
  });
});

describe('U3 hostile names', () => {
  it.each(['darwin', 'linux'] as const)('on %s a name stays inside one item of the data and never reaches the part before "--"', (platform) => {
    const plain = notificationCommand(platform, 'plain')!;
    const head = plain.args.slice(0, plain.args.indexOf('--'));
    for (const name of HOSTILE) {
      const command = notificationCommand(platform, name)!;
      expect(command.args.slice(0, command.args.indexOf('--'))).toEqual(head);
      const data = afterDashes(command.args);
      expect(data).toHaveLength(2);
      expect(data[1]).toContain(platform === 'linux' ? name.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') : name);
    }
  });

  it('on Linux "<" arrives as "&lt;" (the body of notify-send takes markup), on macOS as it is', () => {
    expect(afterDashes(notificationCommand('linux', '<img src=x>')!.args)[1]).toContain('&lt;img src=x&gt;');
    expect(afterDashes(notificationCommand('darwin', '<img src=x>')!.args)[1]).toContain('<img src=x>');
  });
});

describe('U5 U7 other systems and a session without a folder', () => {
  it('has no command for Windows', () => {
    expect(notificationCommand('win32', 'web-app')).toBeUndefined();
  });

  it('writes the body without a folder and without the word "undefined"', () => {
    for (const platform of ['darwin', 'linux'] as const) {
      const body = afterDashes(notificationCommand(platform, undefined)!.args)[1];
      expect(body).toBe(STRINGS.notifyBody);
      expect(JSON.stringify(notificationCommand(platform, undefined))).not.toContain('undefined');
    }
  });
});

describe('U8 the sound comes from the table of strings', () => {
  it('a sound of the table is in the arguments, an empty one leaves no sound argument', () => {
    const mac = notificationCommand('darwin', 'a', { macSound: 'Ping', linuxSound: '' })!.args.join(' ');
    expect(mac).toContain('sound name');
    expect(mac).toContain('Ping');
    expect(notificationCommand('darwin', 'a', { macSound: '', linuxSound: '' })!.args.join(' ')).not.toContain('sound name');
    expect(notificationCommand('linux', 'a', { macSound: '', linuxSound: 'bell' })!.args.join(' ')).toContain('bell');
    expect(notificationCommand('linux', 'a', { macSound: '', linuxSound: '' })!.args.join(' ')).not.toContain('sound-name');
  });

  it('the sounds of the table can be written into a script as they are', () => {
    expect(STRINGS.soundMac).toMatch(/^[A-Za-z ]*$/);
  });
});

// A stand-in for the child of `spawn`.
class FakeChild extends EventEmitter {
  killed = false;
  kill(): boolean {
    this.killed = true;
    return true;
  }
}

describe('U4 U6 sending', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function start(platform: NodeJS.Platform, project: string | undefined = 'web-app') {
    const child = new FakeChild();
    const spawn = vi.fn(() => child);
    const result = sendNotification({ platform, project, spawn: spawn as unknown as NotifySpawn });
    return { child, spawn, result };
  }

  it('starts the program with the list of arguments, no shell, and nothing on stdin or stdout', async () => {
    const { child, spawn, result } = start('linux');
    child.emit('close', 0);
    expect(await result).toBeUndefined();
    const [program, args, options] = spawn.mock.calls[0] as unknown as [string, string[], Record<string, unknown>];
    expect(program).toBe('notify-send');
    expect(args).toEqual(notificationCommand('linux', 'web-app')!.args);
    expect(options.shell).toBeUndefined();
    expect(options.stdio).toBe('ignore');
  });

  it('a program that is not there is a reason that names it', async () => {
    const { child, result } = start('linux');
    child.emit('error', Object.assign(new Error('spawn notify-send ENOENT'), { code: 'ENOENT' }));
    expect(await result).toMatch(/notify-send/);
  });

  it('an exit code other than 0 is a reason with the code', async () => {
    const { child, result } = start('darwin');
    child.emit('close', 1);
    expect(await result).toMatch(/osascript.*1/);
  });

  it('a program that does not end is killed after 10 s and is a reason', async () => {
    const { child, result } = start('linux');
    await vi.advanceTimersByTimeAsync(9_999);
    expect(child.killed).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(child.killed).toBe(true);
    expect(await result).toMatch(/10 s/);
  });

  it('the first outcome stands: a close after an error changes nothing', async () => {
    const { child, result } = start('linux');
    child.emit('error', new Error('spawn notify-send ENOENT'));
    child.emit('close', 0);
    expect(await result).toBeDefined();
  });

  it('U4 a NUL in the name does not throw: the start fails and the reason is returned', async () => {
    const spawn = vi.fn(() => {
      throw new TypeError('The argument must be a string without null bytes');
    });
    const reason = await sendNotification({ platform: 'linux', project: 'a\0b', spawn: spawn as unknown as NotifySpawn });
    expect(reason).toBeDefined();
  });

  it('U5 Windows is a reason and no program is started', async () => {
    const { spawn, result } = start('win32');
    expect(await result).toBeDefined();
    expect(spawn).not.toHaveBeenCalled();
  });
});
