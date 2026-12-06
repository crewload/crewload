import { spawn as nodeSpawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import { STRINGS } from './strings.js';

// The system notification of "an agent waits for you" (card N3, slice b). A program is started with a list of arguments and
// no shell. The name of a folder is data after `--`: on macOS it is an item of `argv` of a script that is ours and fixed.

export type NotifySpawn = (program: string, args: string[], options: SpawnOptions) => Pick<ChildProcess, 'on' | 'kill'>;

export interface Sounds {
  macSound: string;
  linuxSound: string;
}

export interface Command {
  program: string;
  args: string[];
}

const NOTIFY_MS = 10_000;
const DEFAULT_SOUNDS: Sounds = { macSound: STRINGS.soundMac, linuxSound: STRINGS.soundLinux };
// A sound is written into a script (macOS) or an argument (Linux) as it is, so only plain names are taken.
const MAC_SOUND = /^[A-Za-z ]+$/;
const LINUX_SOUND = /^[a-z0-9-]+$/;

const markup = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// The command for the system, or undefined when the system is not supported (Windows is not in 0.1.0).
export function notificationCommand(platform: NodeJS.Platform, project: string | undefined, sounds: Sounds = DEFAULT_SOUNDS): Command | undefined {
  const title = STRINGS.notifyTitle;
  const body = project === undefined ? STRINGS.notifyBody : `${project}: ${STRINGS.notifyBody}`;
  if (platform === 'darwin') {
    const sound = MAC_SOUND.test(sounds.macSound) ? ` sound name "${sounds.macSound}"` : '';
    return {
      program: 'osascript',
      args: ['-e', 'on run argv', '-e', `display notification (item 2 of argv) with title (item 1 of argv)${sound}`, '-e', 'end run', '--', title, body],
    };
  }
  if (platform === 'linux') {
    const hint = LINUX_SOUND.test(sounds.linuxSound) ? [`--hint=string:sound-name:${sounds.linuxSound}`] : [];
    // The body of notify-send takes markup (the freedesktop specification), so the name is written as text.
    return { program: 'notify-send', args: [...hint, '--', markup(title), markup(body)] };
  }
  return undefined;
}

export interface SendOptions {
  platform: NodeJS.Platform;
  project: string | undefined;
  spawn?: NotifySpawn;
  sounds?: Sounds;
}

// undefined: the program ended with 0. Otherwise the reason it did not work, in words for a person.
export function sendNotification({ platform, project, spawn = nodeSpawn as NotifySpawn, sounds }: SendOptions): Promise<string | undefined> {
  const command = notificationCommand(platform, project, sounds);
  if (command === undefined) return Promise.resolve('notifications are not supported on this system');
  const { program, args } = command;
  return new Promise((resolve) => {
    // The first outcome stands.
    let settled = false;
    let child: ReturnType<NotifySpawn> | undefined;
    const timer = setTimeout(() => {
      child?.kill();
      finish(`${program} did not finish in 10 s`);
    }, NOTIFY_MS);
    const finish = (reason: string | undefined): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(reason);
    };
    try {
      child = spawn(program, args, { stdio: 'ignore' });
    } catch {
      return finish(`${program} could not be started`);
    }
    child.on('error', (error: NodeJS.ErrnoException) => finish(error.code === 'ENOENT' ? `${program} is not installed` : `${program} could not be started`));
    child.on('close', (code: number | null) => finish(code === 0 ? undefined : code === null ? `${program} was stopped` : `${program} exited with code ${code}`));
  });
}
