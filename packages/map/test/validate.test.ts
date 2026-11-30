// S8i: the check of the model names the node that breaks it, in bounded time, for any depth.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { assertModel, ModelError, validateModel, type TierDef, type TreeModel, type TreeNode } from '../src/index.js';
import { MAP_DIR } from './tsc-helper.js';

const tiers: TierDef[] = [
  { id: 'l1', label: 'Level 1', kind: 'radial' },
  { id: 'l2', label: 'Level 2', kind: 'radial' },
  { id: 'l3', label: 'Level 3', kind: 'radial' },
];
const node = (id: string, tier: string, parent?: string): TreeNode => (parent === undefined ? { id, tier, label: id } : { id, tier, parent, label: id });
const model = (nodes: TreeNode[], t: TierDef[] = tiers): TreeModel => ({ tiers: t, nodes });
const good = (): TreeNode[] => [node('root', 'l1'), node('a', 'l2', 'root'), node('b', 'l2', 'root'), node('a1', 'l3', 'a')];
const brief = (m: TreeModel): string[] => validateModel(m).map((p) => `${p.code}:${p.id}`);

describe('validateModel (S8i)', () => {
  it('accepts a tree of any depth: three tiers, and a generated one of depth 8 with 255 nodes', () => {
    expect(validateModel(model(good()))).toEqual([]);
    const deep: TierDef[] = Array.from({ length: 8 }, (_, i) => ({ id: `t${i}`, label: `Level ${i + 1}`, kind: 'radial' as const }));
    const nodes: TreeNode[] = [node('n1', 't0')];
    for (let level = 1; level < 8; level++) {
      for (let i = 0; i < 2 ** (level - 1); i++) {
        const parent = `n${2 ** (level - 1) + i}`;
        nodes.push(node(`n${2 ** level + 2 * i}`, `t${level}`, parent), node(`n${2 ** level + 2 * i + 1}`, `t${level}`, parent));
      }
    }
    expect(nodes).toHaveLength(255);
    expect(validateModel(model(nodes, deep))).toEqual([]);
  });

  const broken: [string, TreeModel, string[]][] = [
    ['a cycle behind the root', model([...good(), node('x', 'l2', 'y'), node('y', 'l3', 'x')]), ['cycle:x']],
    ['a node that is its own parent', model([...good(), node('z', 'l2', 'z')]), ['cycle:z']],
    ['an orphan', model([...good(), node('lost', 'l3', 'nobody')]), ['orphan:lost']],
    ['a duplicate id', model([...good(), node('a1', 'l3', 'b')]), ['duplicate-node:a1']],
    ['a tier that is not declared', model([...good(), node('odd', 'l9', 'root')]), ['unknown-tier:odd']],
    ['two roots', model([...good(), node('second', 'l1')]), ['many-roots:second']],
    ['no root', model([node('a', 'l2', 'b'), node('b', 'l2', 'a')]), ['no-root:', 'cycle:a']],
    ['no nodes at all', model([]), ['no-root:']],
    ['a tier declared twice', model(good(), [...tiers, { id: 'l2', label: 'Again', kind: 'radial' }]), ['duplicate-tier:l2']],
    ['an empty id', model([...good(), node('', 'l3', 'a')]), ['empty-id:']],
  ];
  for (const [title, m, expected] of broken) {
    it(`names the id for ${title}`, () => {
      expect(brief(m)).toEqual(expected);
    });
  }

  it('assertModel throws a ModelError that carries every problem', () => {
    expect(() => assertModel(model(good()))).not.toThrow();
    try {
      assertModel(model([...good(), node('lost', 'l3', 'nobody')]));
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ModelError);
      expect((error as ModelError).problems.map((p) => p.id)).toEqual(['lost']);
      expect((error as ModelError).message).toContain('lost');
    }
  });

  // The built module is run in a child with a hard limit: a loop that never ends shows as a killed child, not as a hang.
  it('answers within a second for a cycle and for a chain of 20 000 nodes (built module, child process)', () => {
    const script = `
      import { validateModel } from ${JSON.stringify(pathToFileURL(join(MAP_DIR, 'dist', 'index.js')).href)};
      const tiers = [{ id: 't', label: 'L', kind: 'radial' }];
      const chain = [{ id: 'n0', tier: 't', label: 'n0' }];
      for (let i = 1; i < 20000; i++) chain.push({ id: 'n' + i, tier: 't', label: 'n' + i, parent: 'n' + (i - 1) });
      const t0 = performance.now();
      const ok = validateModel({ tiers, nodes: chain });
      const ring = [{ id: 'r', tier: 't', label: 'r' }];
      for (let i = 0; i < 20000; i++) ring.push({ id: 'c' + i, tier: 't', label: 'c' + i, parent: 'c' + ((i + 1) % 20000) });
      const bad = validateModel({ tiers, nodes: ring });
      console.log(JSON.stringify({ ok: ok.length, cycles: bad.filter((p) => p.code === 'cycle').length, ms: Math.round(performance.now() - t0) }));
    `;
    const run = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8', timeout: 5000 });
    expect(run.error).toBeUndefined();
    expect(run.status).toBe(0);
    const out = JSON.parse(run.stdout) as { ok: number; cycles: number; ms: number };
    expect(out.ok).toBe(0);
    expect(out.cycles).toBe(1);
    expect(out.ms).toBeLessThan(1000);
  });
});

describe('the id of a node is a key of the picture (bad-id)', () => {
  const withId = (id: string): TreeModel => model([node('root', 'l1'), node(id, 'l2', 'root')]);
  it('accepts letters, digits, a dash and an underscore, in either case', () => {
    for (const id of ['a', 'Billing_API-2', '4-more-folders', 'x_1', '-', '_']) expect(brief(withId(id)), id).toEqual([]);
  });
  // A space or a bracket would break `url(#cl-th-<id>)` of a thread without a word; a quote or an angle bracket ends an attribute.
  for (const id of ['a b', 'a)b', 'a(b', 'a"b', 'a<b', 'a/b', 'a.b', 'é', 'a\nb', 'a#b']) {
    it(`names the node whose id is ${JSON.stringify(id)}`, () => {
      expect(brief(withId(id))).toEqual([`bad-id:${id}`]);
    });
  }
  it('keeps the empty id a different problem from a bad one', () => {
    expect(brief(model([node('root', 'l1'), node('', 'l2', 'root')]))).toEqual(['empty-id:']);
  });
});
