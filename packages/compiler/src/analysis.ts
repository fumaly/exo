/**
 * Lightweight static analysis for ESM/TypeScript modules.
 *
 * The compiler needs two things from user modules without shipping a full
 * TypeScript parser:
 * - the list of value exports (to mirror server action exports in client
 *   stubs)
 * - the ability to remove server-only exports (`loader`, `action`) from the
 *   module that is compiled for the browser
 *
 * The scanner works on a "masked" copy of the source where comments, strings,
 * template literals and regex literals are replaced by spaces (newlines
 * preserved). Indices stay valid, so regex matches can be mapped back to the
 * original text and brace matching cannot be fooled by braces in strings.
 */

export interface ModuleAnalysis {
  /** Runtime export names, including `default`. */
  exports: string[];
  hasDefault: boolean;
  hasUseServer: boolean;
  hasUseClient: boolean;
}

const REGEX_PRECEDERS = new Set([
  '(',
  ',',
  '=',
  ':',
  '[',
  '!',
  '&',
  '|',
  '?',
  '{',
  '}',
  ';',
  '+',
  '-',
  '*',
  '%',
  '<',
  '>',
  '~',
  '^',
]);

/** Replace comments, strings, templates and regex literals with spaces. */
export function maskSource(source: string): string {
  const out = source.split('');
  const length = source.length;
  let index = 0;
  let previousMeaningful = '';

  const blank = (from: number, to: number): void => {
    for (let i = from; i < to && i < length; i++) {
      if (out[i] !== '\n') {
        out[i] = ' ';
      }
    }
  };

  /**
   * Mask a template literal's raw text while keeping `${...}` expressions
   * visible. Returns the index just past the closing backtick.
   */
  const maskTemplate = (start: number): number => {
    let i = start + 1;
    let literalStart = start;
    while (i < length) {
      const current = source[i];
      if (current === '\\') {
        i += 2;
        continue;
      }
      if (current === '`') {
        blank(literalStart, i + 1);
        return i + 1;
      }
      if (current === '$' && source[i + 1] === '{') {
        blank(literalStart, i);
        i += 2;
        let depth = 1;
        while (i < length && depth > 0) {
          const inner = source[i];
          if (inner === '`') {
            i = maskTemplate(i);
            continue;
          }
          if (inner === '\\') {
            i += 2;
            continue;
          }
          if (inner === '{') {
            depth += 1;
          } else if (inner === '}') {
            depth -= 1;
            i += 1;
            if (depth === 0) {
              break;
            }
            continue;
          }
          i += 1;
        }
        literalStart = i;
        continue;
      }
      i += 1;
    }
    blank(literalStart, length);
    return length;
  };

  while (index < length) {
    const char = source[index]!;
    const next = source[index + 1];

    if (char === '/' && next === '/') {
      const end = source.indexOf('\n', index);
      const stop = end === -1 ? length : end;
      blank(index, stop);
      index = stop;
      continue;
    }
    if (char === '/' && next === '*') {
      const end = source.indexOf('*/', index + 2);
      const stop = end === -1 ? length : end + 2;
      blank(index, stop);
      index = stop;
      continue;
    }
    if (char === '"' || char === "'") {
      const quote = char;
      let i = index + 1;
      while (i < length) {
        if (source[i] === '\\') {
          i += 2;
          continue;
        }
        if (source[i] === quote) {
          i += 1;
          break;
        }
        if (source[i] === '\n') {
          break;
        }
        i += 1;
      }
      blank(index, i);
      index = i;
      previousMeaningful = quote;
      continue;
    }
    if (char === '`') {
      index = maskTemplate(index);
      previousMeaningful = '`';
      continue;
    }
    if (char === '/' && (previousMeaningful === '' || REGEX_PRECEDERS.has(previousMeaningful))) {
      let i = index + 1;
      let inClass = false;
      while (i < length) {
        const current = source[i];
        if (current === '\\') {
          i += 2;
          continue;
        }
        if (current === '[') {
          inClass = true;
        } else if (current === ']') {
          inClass = false;
        } else if (current === '/' && !inClass) {
          i += 1;
          break;
        } else if (current === '\n') {
          break;
        }
        i += 1;
      }
      blank(index, i);
      index = i;
      continue;
    }
    if (!/\s/.test(char)) {
      previousMeaningful = char;
    }
    index += 1;
  }
  return out.join('');
}

interface ExportMatch {
  name: string;
  start: number;
  kind: 'function' | 'class' | 'variable' | 'default';
}

function depthAt(
  mask: string,
  position: number,
): { braces: number; parens: number; brackets: number } {
  let braces = 0;
  let parens = 0;
  let brackets = 0;
  for (let i = 0; i < position; i++) {
    const char = mask[i];
    if (char === '{') braces++;
    else if (char === '}') braces--;
    else if (char === '(') parens++;
    else if (char === ')') parens--;
    else if (char === '[') brackets++;
    else if (char === ']') brackets--;
  }
  return { braces, parens, brackets };
}

const NAMED_DECLARATION =
  /\bexport\s+(?:declare\s+)?(async\s+)?(function\s*\*?|class|const|let|var)\s+([A-Za-z_$][\w$]*)/y;

/** Find top-level exported declarations. */
export function findExportedDeclarations(source: string): ExportMatch[] {
  const mask = maskSource(source);
  const matches: ExportMatch[] = [];
  const pattern = /\bexport\b/g;
  let match: RegExpExecArray | null = pattern.exec(mask);
  while (match !== null) {
    const start = match.index;
    const depth = depthAt(mask, start);
    if (depth.braces === 0 && depth.parens === 0 && depth.brackets === 0) {
      const rest = mask.slice(start);
      if (/^export\s+default\b/.test(rest)) {
        matches.push({ name: 'default', start, kind: 'default' });
      } else if (/^export\s+(type|interface)\b/.test(rest)) {
        // type-only exports have no runtime value
      } else {
        NAMED_DECLARATION.lastIndex = start;
        const named = NAMED_DECLARATION.exec(mask);
        if (named !== null) {
          const kind = named[2]!.startsWith('function')
            ? 'function'
            : named[2] === 'class'
              ? 'class'
              : 'variable';
          matches.push({ name: named[3]!, start, kind });
        }
      }
    }
    match = pattern.exec(mask);
  }
  return matches;
}

/** Match `export { a, b as c }` blocks. */
export function findExportLists(source: string): string[] {
  const mask = maskSource(source);
  const names: string[] = [];
  const pattern = /\bexport\s*\{([^}]*)\}/g;
  let match: RegExpExecArray | null = pattern.exec(mask);
  while (match !== null) {
    if (depthAt(mask, match.index).braces === 0) {
      for (const entry of (match[1] ?? '').split(',')) {
        const trimmed = entry.trim();
        if (trimmed === '' || trimmed.startsWith('type ')) {
          continue;
        }
        const alias = /\bas\s+([A-Za-z_$][\w$]*)$/.exec(trimmed);
        const name = alias !== null ? alias[1]! : trimmed;
        if (/^[A-Za-z_$][\w$]*$/.test(name)) {
          names.push(name);
        }
      }
    }
    match = pattern.exec(mask);
  }
  return names;
}

/** Analyse a module's exports and directives. */
export function analyzeModule(source: string): ModuleAnalysis {
  const declarations = findExportedDeclarations(source);
  const exports = new Set<string>([
    ...declarations.map((item) => item.name),
    ...findExportLists(source),
  ]);
  const _mask = maskSource(source);
  const leading = source.replace(/^\s*(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*\s*/, '');
  return {
    exports: [...exports],
    hasDefault: exports.has('default'),
    hasUseServer: /^['"]use server['"]/.test(leading),
    hasUseClient: /^['"]use client['"]/.test(leading),
  };
}

function findMatching(mask: string, openIndex: number, open: string, close: string): number {
  let depth = 0;
  for (let i = openIndex; i < mask.length; i++) {
    const char = mask[i];
    if (char === open) depth++;
    else if (char === close) {
      depth--;
      if (depth === 0) {
        return i + 1;
      }
    }
  }
  return mask.length;
}

function declarationEnd(mask: string, match: ExportMatch): number {
  if (match.kind === 'function' || match.kind === 'class') {
    // Find the body brace after the signature.
    const braceIndex = mask.indexOf('{', match.start);
    if (braceIndex === -1) {
      return mask.length;
    }
    // Skip `{` used in default values before the body by matching from the
    // first `{` at paren depth 0 after the parameter list.
    let parens = 0;
    for (let i = match.start; i < mask.length; i++) {
      const char = mask[i];
      if (char === '(') parens++;
      else if (char === ')') parens--;
      else if (char === '{' && parens === 0) {
        const end = findMatching(mask, i, '{', '}');
        // A following `;` belongs to the declaration.
        return mask[end] === ';' ? end + 1 : end;
      }
    }
    return mask.length;
  }
  if (match.kind === 'default') {
    const rest = mask.slice(match.start);
    const assignment = /^export\s+default\s+/.exec(rest);
    const bodyStart = match.start + (assignment?.[0].length ?? 0);
    if (mask[bodyStart] === '{') {
      return findMatching(mask, bodyStart, '{', '}');
    }
    const fn = /^(?:async\s+)?function\b/.exec(mask.slice(bodyStart));
    if (fn !== null) {
      const firstBrace = mask.indexOf('{', bodyStart);
      return firstBrace === -1 ? mask.length : findMatching(mask, firstBrace, '{', '}');
    }
    const nextNewline = mask.indexOf('\n', bodyStart);
    return nextNewline === -1 ? mask.length : nextNewline;
  }
  // variable: find `=` then the expression end at depth 0
  const equals = mask.indexOf('=', match.start);
  if (equals === -1) {
    return mask.length;
  }
  let braces = 0;
  let parens = 0;
  let brackets = 0;
  for (let i = equals + 1; i < mask.length; i++) {
    const char = mask[i];
    if (char === '{') braces++;
    else if (char === '}') {
      braces--;
      if (braces < 0) {
        return i;
      }
    } else if (char === '(') parens++;
    else if (char === ')') parens--;
    else if (char === '[') brackets++;
    else if (char === ']') brackets--;
    else if (char === ';' && braces === 0 && parens === 0 && brackets === 0) {
      return i + 1;
    } else if (char === '\n' && braces === 0 && parens === 0 && brackets === 0) {
      const tail = mask.slice(i, i + 40);
      if (/^\n\s*(import|export|const|let|var|function|class|type|interface)\b/.test(tail)) {
        return i;
      }
    }
  }
  return mask.length;
}

/**
 * Remove exported declarations by name, preserving line numbers (the removed
 * span is replaced by newlines).
 */
export function stripExports(source: string, names: readonly string[]): string {
  if (names.length === 0) {
    return source;
  }
  const mask = maskSource(source);
  const targets = new Set(names);
  const removals: Array<{ start: number; end: number }> = [];
  for (const declaration of findExportedDeclarations(source)) {
    if (!targets.has(declaration.name)) {
      continue;
    }
    removals.push({ start: declaration.start, end: declarationEnd(mask, declaration) });
  }
  if (removals.length === 0) {
    return source;
  }
  removals.sort((a, b) => b.start - a.start);
  let output = source;
  for (const removal of removals) {
    const removed = output.slice(removal.start, removal.end);
    const blank = removed.replace(/[^\n]/g, '');
    output = output.slice(0, removal.start) + blank + output.slice(removal.end);
  }
  return output;
}

interface ImportBinding {
  statementStart: number;
  statementEnd: number;
  names: string[];
  hasSideEffect: boolean;
}

function findImports(mask: string): ImportBinding[] {
  const imports: ImportBinding[] = [];
  const pattern = /\bimport\b/g;
  let match: RegExpExecArray | null = pattern.exec(mask);
  while (match !== null) {
    const depth = depthAt(mask, match.index);
    if (depth.braces === 0 && depth.parens === 0 && depth.brackets === 0) {
      const end = mask.indexOf(';', match.index);
      const stop = end === -1 ? mask.length : end + 1;
      const statement = mask.slice(match.index, stop);
      if (!/^import\s*\(/.test(statement)) {
        const names: string[] = [];
        const braces = /\{([^}]*)\}/.exec(statement);
        if (braces !== null) {
          for (const entry of (braces[1] ?? '').split(',')) {
            const trimmed = entry.trim().replace(/^type\s+/, '');
            if (trimmed === '') continue;
            const alias = /\bas\s+([A-Za-z_$][\w$]*)$/.exec(trimmed);
            names.push(alias !== null ? alias[1]! : trimmed);
          }
        }
        const namespace = /\*\s*as\s+([A-Za-z_$][\w$]*)/.exec(statement);
        if (namespace !== null) {
          names.push(namespace[1]!);
        }
        const defaultImport = /^import\s+([A-Za-z_$][\w$]*)/.exec(statement);
        if (defaultImport !== null) {
          names.push(defaultImport[1]!);
        }
        imports.push({
          statementStart: match.index,
          statementEnd: stop,
          names,
          hasSideEffect: /^import\s*['"]/.test(statement) || names.length === 0,
        });
      }
    }
    match = pattern.exec(mask);
  }
  return imports;
}

/**
 * Drop import bindings that are no longer referenced. Import statements whose
 * bindings are all removed are deleted unless they are side-effect imports.
 */
export function removeUnusedImports(source: string): string {
  const imports = findImports(maskSource(source));
  if (imports.length === 0) {
    return source;
  }
  let output = source;
  for (const statement of [...imports].sort((a, b) => b.statementStart - a.statementStart)) {
    if (statement.hasSideEffect) {
      continue;
    }
    const body = source.slice(0, statement.statementStart) + source.slice(statement.statementEnd);
    const mask = maskSource(body);
    const unused = statement.names.filter((name) => !new RegExp(`\\b${name}\\b`).test(mask));
    if (unused.length === 0) {
      continue;
    }
    if (unused.length === statement.names.length) {
      output = output.slice(0, statement.statementStart) + output.slice(statement.statementEnd);
      continue;
    }
    const original = output.slice(statement.statementStart, statement.statementEnd);
    let updated = original;
    for (const name of unused) {
      // Drop `name,` / `, name` from named imports and `name, ` from defaults.
      updated = updated
        .replace(new RegExp(`\\b${name}\\s*,\\s*`, 'g'), '')
        .replace(new RegExp(`\\s*,\\s*\\b${name}\\b`, 'g'), '');
    }
    updated = updated.replace(/\{\s*\}/, '{}');
    output =
      output.slice(0, statement.statementStart) + updated + output.slice(statement.statementEnd);
  }
  return output;
}

/** Prepare a page/layout module for the client bundle. */
export function stripServerOnlyExports(source: string): string {
  const analysis = analyzeModule(source);
  const serverExports = ['loader', 'action'].filter((name) => analysis.exports.includes(name));
  if (serverExports.length === 0) {
    return source;
  }
  return removeUnusedImports(stripExports(source, serverExports));
}

/** Generate the client stub module for a server action module. */
export function generateActionStub(actions: ReadonlyArray<{ name: string; id: string }>): string {
  const lines = [
    '// Generated by @fumaly/exo — server action client stubs. Do not edit.',
    "import { invokeServerAction } from '@fumaly/exo/actions';",
    '',
  ];
  for (const action of actions) {
    if (action.name === 'default') {
      lines.push(
        `export default (...args) => invokeServerAction(${JSON.stringify(action.id)}, args);`,
      );
      continue;
    }
    lines.push(
      `export const ${action.name} = (...args) => invokeServerAction(${JSON.stringify(action.id)}, args);`,
    );
  }
  return `${lines.join('\n')}\n`;
}
