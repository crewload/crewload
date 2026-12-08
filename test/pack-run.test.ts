import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readPack } from '../scripts/check-pack.mjs';
import { STRINGS } from '../src/strings.js';
import { binPath, isolatedEnv, readPackage, root, run, startServer, tempDir } from './helpers.js';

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

  // P2 (N7): the package as a stranger gets it: the tarball of `npm pack` installed with its scripts into an empty directory with an empty cache,
  // offline (0 runtime dependencies), the bin of the install prints the version and serves the page.
  it('P2 @path:pack-install: the tarball installs offline with its scripts, prints its version, carries the README and the links of the repository, and serves the page on 127.0.0.1', async () => {
    const dir = tempDir();
    try {
      const home = join(dir, 'home');
      const dest = join(dir, 'tgz');
      const target = join(dir, 'target');
      for (const path of [home, dest, target]) mkdirSync(path);
      // The scripts of the repository (husky, the build) are not the door under test: dist/ is built by the pretest of this run.
      const pack = run('npm', ['pack', '--ignore-scripts', '--silent', '--pack-destination', dest], root, home);
      expect(pack.status, pack.stderr).toBe(0);
      const tarballs = readdirSync(dest);
      expect(tarballs).toEqual([`crewload-${readPackage().version}.tgz`]);
      // No --ignore-scripts here: a lifecycle script of the package that runs on a stranger's machine (`prepare` is husky) must not exist or must not fail.
      const install = run('npm', ['install', '--prefix', target, '--cache', join(dir, 'cache'), '--offline', '--no-audit', '--no-fund', join(dest, tarballs[0] ?? '')], dir, home);
      expect(install.status, install.stderr).toBe(0);
      const version = run('npm', ['exec', '--offline', '--', 'crewload', '--version'], target, home);
      expect(version.status, version.stderr).toBe(0);
      expect(version.stdout).toMatch(new RegExp(`^${readPackage().version.replaceAll('.', '\\.')} \\(built \\d{4}-\\d{2}-\\d{2}\\)\n$`));
      const installed = join(target, 'node_modules', 'crewload');
      expect(readFileSync(join(installed, 'README.md'))).toEqual(readFileSync(join(root, 'README.md')));
      const manifest = readPackage(installed) as unknown as { homepage: string; repository: { url: string }; bugs: { url: string } };
      for (const link of [manifest.homepage, manifest.repository.url, manifest.bugs.url]) expect(link).toContain('github.com/crewload/crewload');
      const server = await startServer(binPath(installed), { stub: { stdout: '[]' } });
      try {
        expect(new URL(server.url).hostname).toBe('127.0.0.1');
        const response = await fetch(server.url);
        expect(response.status).toBe(200);
        expect(await response.text()).toContain(STRINGS.mapAria);
      } finally {
        await server.stop();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
