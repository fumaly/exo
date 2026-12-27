// biome-ignore-all lint/suspicious/noTemplateCurlyInString: fixture sources intentionally contain template expressions
import { describe, expect, it } from 'vitest';
import {
  analyzeModule,
  findExportedDeclarations,
  generateActionStub,
  maskSource,
  removeUnusedImports,
  stripServerOnlyExports,
} from '../src/analysis';

describe('maskSource', () => {
  it('blanks template literal text but keeps interpolated code', () => {
    const source = 'const label = `count: ${count.value}`;\nconst after = 1;';
    const mask = maskSource(source);
    expect(mask).not.toContain('count:');
    expect(mask).toContain('count.value');
    expect(mask).toContain('const after = 1;');
  });

  it('keeps braces balanced after a template literal', () => {
    const source = [
      'function render() {',
      '  return `value ${format(value)}`;',
      '}',
      'const next = { a: 1 };',
    ].join('\n');
    const mask = maskSource(source);
    const opens = mask.replace(/[^{]/g, '').length;
    const closes = mask.replace(/[^}]/g, '').length;
    expect(opens).toBe(closes);
  });

  it('handles nested template literals inside interpolations', () => {
    const source = 'const nested = `a ${`b ${inner(c)}`} d`;\nconst tail = 2;';
    const mask = maskSource(source);
    expect(mask).not.toContain('a ');
    expect(mask).toContain('inner(c)');
    expect(mask).toContain('const tail = 2;');
  });
});

describe('analyzeModule', () => {
  it('finds value exports and directives', () => {
    const analysis = analyzeModule(
      '"use server";\nexport async function createUser() {}\nexport const id = 1;\nexport default function Page() {}',
    );
    expect(analysis.exports.sort()).toEqual(['createUser', 'default', 'id']);
    expect(analysis.hasUseServer).toBe(true);
    expect(analysis.hasDefault).toBe(true);
  });

  it('finds exported declarations after template literals', () => {
    const source = [
      'const value = 1;',
      'const label = `x ${value}`;',
      'export default function Page() { return label; }',
    ].join('\n');
    expect(findExportedDeclarations(source).map((item) => item.name)).toEqual(['default']);
  });
});

describe('stripServerOnlyExports', () => {
  it('removes loader and action but preserves the page component', () => {
    const source = [
      "import { db } from './db';",
      'export const metadata = { title: `Page ${1}` };',
      'export async function loader() { return db.load(); }',
      'export async function action() { return db.save(); }',
      'export default function Page() {',
      '  return <p>{`hello ${1}`}</p>;',
      '}',
    ].join('\n');
    const output = stripServerOnlyExports(source);
    expect(output).not.toContain('export async function loader');
    expect(output).not.toContain('export async function action');
    expect(output).toContain('export default function Page');
    expect(output).toContain('export const metadata');
    expect(output).not.toContain("'./db'");
  });

  it('returns the source unchanged when there is nothing server-only', () => {
    const source = 'export default function Page() { return <p>ok</p>; }';
    expect(stripServerOnlyExports(source)).toBe(source);
  });
});

describe('removeUnusedImports', () => {
  it('keeps imports used inside template interpolations', () => {
    const source = [
      "import { format } from './format';",
      'const text = `value: ${format(1)}`;',
    ].join('\n');
    const output = removeUnusedImports(source);
    expect(output).toContain("from './format'");
  });

  it('removes import bindings that are no longer referenced', () => {
    const source = ["import { a, b } from './x';", 'console.log(a);'].join('\n');
    const output = removeUnusedImports(source);
    expect(output).toContain('a');
    expect(output).not.toMatch(/\bb\b/);
  });
});

describe('generateActionStub', () => {
  it('generates one client stub per action id', () => {
    const stub = generateActionStub([
      { name: 'createUser', id: 'actions-user-createUser' },
      { name: 'default', id: 'actions-user-default' },
    ]);
    expect(stub).toContain(
      'export const createUser = (...args) => invokeServerAction("actions-user-createUser", args);',
    );
    expect(stub).toContain(
      'export default (...args) => invokeServerAction("actions-user-default", args);',
    );
    expect(stub).not.toContain('use server');
  });
});
