import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readPack } from '../scripts/check-pack.mjs';
import { binPath, isolatedEnv, root, startServer, tempDir } from './helpers.js';

// P1: the files `npm pack` would ship, and nothing else of the repository (no node_modules), serve the pages.
describe('the packed server', () => {
  it('P1 the files of the package alone, copied outside the repository, serve `/` and `/waiting`', async () => {
    const dir = tempDir();
    try {
      const pack = readPack(root, isolatedEnv(dir));
      expect(pack.error).toBeUndefined();
      const files: string[] = pack.files ?? [];
      expect(files).toContain('dist/cli.js');
      for (const file of files) {
        mkdirSync(dirname(join(dir, 'pkg', file)), { recursive: true });
        cpSync(join(root, file), join(dir, 'pkg', file));
      }
      const server = await startServer(binPath(join(dir, 'pkg')));
      try {
        expect((await fetch(server.url)).status).toBe(200);
        expect((await fetch(new URL('waiting', server.url))).status).toBe(200);
      } finally {
        await server.stop();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
