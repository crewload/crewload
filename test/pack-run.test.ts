import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readPack } from '../scripts/check-pack.mjs';
import { binPath, isolatedEnv, readPackage, root, startServer, tempDir } from './helpers.js';

// P1: the files `npm pack` would ship, and nothing else of the repository (no node_modules), serve the pages.
describe('the packed server', () => {
  it('P1 the files of the package alone, copied outside the repository, serve `/` and `/waiting`, and link "Report this" to the issue form of their own package.json', async () => {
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
      // The copy names another issue form: the link "Report this" of its page must follow the package.json of the copy, not a literal.
      const copyUrl = 'https://example.invalid/crewload-copy/issues';
      const manifest = join(dir, 'pkg', 'package.json');
      writeFileSync(manifest, JSON.stringify({ ...(JSON.parse(readFileSync(manifest, 'utf8')) as object), bugs: { url: copyUrl } }));
      // A record with none of the known fields: a session in the state `unknown`, so the page carries the link above the map.
      const server = await startServer(binPath(join(dir, 'pkg')), { stub: { stdout: '[{"newKey":1}]' } });
      try {
        expect((await fetch(server.url)).status).toBe(200);
        expect((await fetch(new URL('waiting', server.url))).status).toBe(200);
        // The first poll of the source happens just after the address is printed: until its answer is read, the page has no link.
        let html = '';
        const end = Date.now() + 5000;
        while (!html.includes(copyUrl) && Date.now() < end) {
          await new Promise((resolve) => setTimeout(resolve, 100));
          html = await (await fetch(server.url)).text();
        }
        expect(html).toContain(`<a href="${copyUrl}">`);
        expect(html).not.toContain((readPackage().bugs as { url: string }).url);
      } finally {
        await server.stop();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
