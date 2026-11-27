import type { Diagnostic } from './types';

/**
 * A library-specific directive written as a Mermaid comment, e.g.
 * `%% @meta orders spec=SPEC-012`. Standard Mermaid ignores these lines, so a
 * source using them still renders unchanged in any other Mermaid renderer.
 */
export interface ExtensionDirective {
  /** Directive name without the `@`, e.g. `meta`, `group`, `endgroup`, `ref`. */
  name: string;
  /** Everything after the name, trimmed. */
  args: string;
  /** 1-based line in the original source. */
  line: number;
}

/** A Mermaid `%%{ ... }%%` directive (usually `init`). */
export interface InitDirective {
  /** Text between `%%{` and `}%%`. */
  raw: string;
  /** Directive type, e.g. `init`, `initialize`, `wrap`. */
  type: string;
  /** Parsed configuration object for `init` / `initialize`. */
  config?: Record<string, unknown>;
  line: number;
}

export interface Frontmatter {
  raw: string;
  /** Parsed YAML (a subset: nested maps and scalars). */
  data: Record<string, unknown>;
  title?: string;
  config?: Record<string, unknown>;
}

export interface PreprocessResult {
  /**
   * The diagram body with fences, frontmatter, `%%{}%%` directives and `%%`
   * comments replaced by blank lines. It has exactly as many lines as the
   * original source so that parser line numbers stay valid.
   */
  body: string;
  frontmatter?: Frontmatter;
  initDirectives: InitDirective[];
  /** `init` configs merged in order (later wins), frontmatter `config` first. */
  config: Record<string, unknown>;
  directives: ExtensionDirective[];
  diagnostics: Diagnostic[];
}

const FENCE_OPEN = /^\s*(```|~~~)\s*mermaid\s*$/;
const FENCE_CLOSE = /^\s*(```|~~~)\s*$/;
const EXTENSION_DIRECTIVE = /^%%\s*@([A-Za-z][\w-]*)\s*(.*)$/;

export function preprocess(source: string): PreprocessResult {
  const diagnostics: Diagnostic[] = [];
  const lines = source.replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n');

  stripCodeFence(lines);
  const frontmatter = extractFrontmatter(lines, diagnostics);
  const initDirectives = extractInitDirectives(lines, diagnostics);
  const directives = extractComments(lines);

  const config: Record<string, unknown> = {};
  if (frontmatter?.config) deepMerge(config, frontmatter.config);
  for (const d of initDirectives) {
    if (d.config) deepMerge(config, d.config);
  }

  return {
    body: lines.join('\n'),
    frontmatter,
    initDirectives,
    config,
    directives,
    diagnostics,
  };
}

/** Accept a whole ```mermaid fenced block, as AI tools often emit one. */
function stripCodeFence(lines: string[]): void {
  const first = lines.findIndex((l) => l.trim() !== '');
  if (first < 0 || !FENCE_OPEN.test(lines[first])) return;
  let last = lines.length - 1;
  while (last > first && lines[last].trim() === '') last--;
  lines[first] = '';
  if (last > first && FENCE_CLOSE.test(lines[last])) lines[last] = '';
}

function extractFrontmatter(lines: string[], diagnostics: Diagnostic[]): Frontmatter | undefined {
  const start = lines.findIndex((l) => l.trim() !== '');
  if (start < 0 || lines[start].trim() !== '---') return undefined;
  let end = -1;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i].trim() === '---') {
      end = i;
      break;
    }
  }
  if (end < 0) {
    diagnostics.push({
      severity: 'error',
      code: 'frontmatter.unterminated',
      message: 'Frontmatter starting with `---` is not closed by another `---` line.',
      line: start + 1,
    });
    return undefined;
  }
  const rawLines = lines.slice(start + 1, end);
  const data = parseYamlSubset(rawLines, start + 2, diagnostics);
  for (let i = start; i <= end; i++) lines[i] = '';

  const title = typeof data.title === 'string' ? data.title : undefined;
  const config = isPlainObject(data.config) ? data.config : undefined;
  return { raw: rawLines.join('\n'), data, title, config };
}

function extractInitDirectives(lines: string[], diagnostics: Diagnostic[]): InitDirective[] {
  const result: InitDirective[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].trimStart().startsWith('%%{')) continue;
    const startLine = i;
    const chunk: string[] = [];
    let closed = false;
    for (; i < lines.length; i++) {
      chunk.push(lines[i]);
      lines[i] = '';
      if (chunk[chunk.length - 1].includes('}%%')) {
        closed = true;
        break;
      }
    }
    const text = chunk.join('\n');
    const open = text.indexOf('%%{');
    const close = text.lastIndexOf('}%%');
    if (!closed || close < open) {
      diagnostics.push({
        severity: 'error',
        code: 'directive.unterminated',
        message: '`%%{` directive is not closed by `}%%`.',
        line: startLine + 1,
      });
      continue;
    }
    const raw = text.slice(open + 3, close).trim();
    result.push(parseInitDirective(raw, startLine + 1, diagnostics));
  }
  return result;
}

function parseInitDirective(raw: string, line: number, diagnostics: Diagnostic[]): InitDirective {
  const m = /^([A-Za-z]+)\s*(?::\s*([\s\S]*))?$/.exec(raw);
  if (!m) {
    diagnostics.push({
      severity: 'warning',
      code: 'directive.unrecognized',
      message: `Unrecognized directive \`%%{${raw}}%%\`.`,
      line,
    });
    return { raw, type: 'unknown', line };
  }
  const type = m[1];
  const payload = m[2]?.trim();
  if ((type === 'init' || type === 'initialize') && payload) {
    const config = parseLooseJson(payload);
    if (isPlainObject(config)) return { raw, type, config, line };
    diagnostics.push({
      severity: 'warning',
      code: 'directive.invalid-config',
      message: `Could not parse the configuration of \`%%{${type}: ...}%%\`; it is ignored.`,
      line,
    });
  }
  return { raw, type, line };
}

/** Collect `%% @...` directives and blank out every `%%` comment line. */
function extractComments(lines: string[]): ExtensionDirective[] {
  const directives: ExtensionDirective[] = [];
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed.startsWith('%%')) continue;
    const m = EXTENSION_DIRECTIVE.exec(trimmed);
    if (m) directives.push({ name: m[1], args: m[2].trim(), line: i + 1 });
    lines[i] = '';
  }
  return directives;
}

/**
 * Mermaid directives are "JSON-ish": single quotes and unquoted keys are
 * common. Try strict JSON first, then a lenient rewrite.
 */
export function parseLooseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    // fall through
  }
  const rewritten = text
    .replace(/'((?:[^'\\]|\\.)*)'/g, (_, s: string) => JSON.stringify(s.replace(/\\'/g, "'")))
    .replace(/([{,]\s*)([A-Za-z_$][\w$-]*)\s*:/g, '$1"$2":')
    .replace(/,\s*([}\]])/g, '$1');
  try {
    return JSON.parse(rewritten);
  } catch {
    return undefined;
  }
}

/**
 * Minimal YAML reader for Mermaid frontmatter: nested maps and scalars.
 * Sequences and block scalars are reported and skipped.
 */
export function parseYamlSubset(
  lines: string[],
  firstLineNumber: number,
  diagnostics: Diagnostic[],
): Record<string, unknown> {
  const root: Record<string, unknown> = {};
  const stack: Array<{ indent: number; obj: Record<string, unknown> }> = [{ indent: -1, obj: root }];
  let skipDeeperThan: number | undefined;

  lines.forEach((rawLine, idx) => {
    if (rawLine.trim() === '' || rawLine.trimStart().startsWith('#')) return;
    const indent = rawLine.length - rawLine.trimStart().length;
    if (skipDeeperThan !== undefined) {
      if (indent > skipDeeperThan) return;
      skipDeeperThan = undefined;
    }
    const trimmed = rawLine.trim();
    const lineNo = firstLineNumber + idx;
    const m = /^("[^"]*"|'[^']*'|[^:#]+?)\s*:(?:\s+(.*))?$/.exec(trimmed);
    if (!m) {
      diagnostics.push({
        severity: 'warning',
        code: 'frontmatter.unsupported-yaml',
        message: `Unsupported YAML in frontmatter: \`${trimmed}\` (only nested maps and scalars are read).`,
        line: lineNo,
      });
      skipDeeperThan = indent;
      return;
    }
    while (stack[stack.length - 1].indent >= indent) stack.pop();
    const parent = stack[stack.length - 1].obj;
    const key = unquote(m[1]);
    const value = m[2]?.trim();
    if (value === undefined || value === '') {
      const child: Record<string, unknown> = {};
      parent[key] = child;
      stack.push({ indent, obj: child });
    } else if (value === '|' || value === '>' || value.startsWith('|') || value.startsWith('>')) {
      diagnostics.push({
        severity: 'warning',
        code: 'frontmatter.unsupported-yaml',
        message: `Block scalars are not supported in frontmatter (key \`${key}\`).`,
        line: lineNo,
      });
      skipDeeperThan = indent;
    } else {
      parent[key] = parseScalar(value);
    }
  });
  return root;
}

function parseScalar(value: string): unknown {
  const withoutComment = /^["']/.test(value) ? value : value.replace(/\s+#.*$/, '');
  const v = withoutComment.trim();
  if (/^".*"$/.test(v)) {
    try {
      return JSON.parse(v);
    } catch {
      return v.slice(1, -1);
    }
  }
  if (/^'.*'$/.test(v)) return v.slice(1, -1).replace(/''/g, "'");
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (v === 'null' || v === '~') return null;
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  if (v.startsWith('{') || v.startsWith('[')) {
    const parsed = parseLooseJson(v);
    if (parsed !== undefined) return parsed;
  }
  return v;
}

function unquote(s: string): string {
  if (/^".*"$/.test(s) || /^'.*'$/.test(s)) return s.slice(1, -1);
  return s.trim();
}

export function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function deepMerge(target: Record<string, unknown>, source: Record<string, unknown>): void {
  for (const [k, v] of Object.entries(source)) {
    const existing = target[k];
    if (isPlainObject(existing) && isPlainObject(v)) deepMerge(existing, v);
    else target[k] = isPlainObject(v) ? structuredCloneObject(v) : v;
  }
}

function structuredCloneObject(v: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  deepMerge(out, v);
  return out;
}
