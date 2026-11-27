import type { IRecognitionException, IToken } from 'chevrotain';
import type { ParseContext } from '../../core/diagram';
import { splitStatements, type Statement } from '../../core/syntax/statements';
import { parseStyleDeclarations, type StyleDeclarations } from '../../core/syntax/style';
import { unquote } from '../../core/syntax/text';
import { errorPosition } from '../../core/syntax/tokens';
import { normalizeDirection, type Diagnostic } from '../../core/types';
import { erGrammar, erLexer, erTokens, type EntityRef } from './grammar';
import type { ErEntity, ErGroup, ErModel, ErRelationship } from './model';
import { resolveAttributeRefs } from './resolve';

interface GroupRegion {
  name: string;
  start: number;
  end: number;
}

export function parseEr(body: string, ctx: ParseContext): ErModel {
  const { diagnostics } = ctx;
  const entities = new Map<string, ErEntity>();
  const relationships: ErRelationship[] = [];
  const classDefs = new Map<string, StyleDeclarations>();
  const regions = groupRegions(ctx);
  let direction: ErModel['direction'];

  const groupAt = (line: number) => regions.find((r) => line > r.start && line < r.end)?.name;

  const ensure = (ref: EntityRef | string, line: number): ErEntity => {
    const name = typeof ref === 'string' ? ref : ref.name;
    let e = entities.get(name);
    if (!e) {
      e = { name, attributes: [], classes: [], line };
      entities.set(name, e);
    }
    if (typeof ref !== 'string') {
      if (ref.alias) e.alias = ref.alias;
      for (const c of ref.classes) if (!e.classes.includes(c)) e.classes.push(c);
    }
    if (!e.group) e.group = groupAt(line);
    return e;
  };

  for (const st of splitStatements(body, { multilineOpeners: ['{'], isOpener: (s, i) => !isSymbolBrace(s, i) })) {
    if (st.line === ctx.header.line) {
      // `erDiagram` header; anything after it on the same line is unusual.
      continue;
    }
    const t = st.text;
    let m: RegExpExecArray | null;
    if ((m = /^direction\s+(\S+)$/.exec(t))) {
      direction = normalizeDirection(m[1]);
      if (!direction) warn(diagnostics, st, 'er.invalid-direction', `Unknown direction \`${m[1]}\`.`);
      continue;
    }
    if ((m = /^classDef\s+(\S+)\s+(.+)$/.exec(t))) {
      const decl = parseStyleDeclarations(m[2]);
      for (const name of m[1].split(',')) classDefs.set(name.trim(), { ...classDefs.get(name.trim()), ...decl });
      continue;
    }
    if ((m = /^class\s+(.+?)\s+(\S+)$/.exec(t))) {
      for (const name of splitNames(m[1])) {
        const e = ensure(name, st.line);
        if (!e.classes.includes(m[2])) e.classes.push(m[2]);
      }
      continue;
    }
    if ((m = /^style\s+(.+?)\s+(\S*:.+)$/.exec(t))) {
      const decl = parseStyleDeclarations(m[2]);
      for (const name of splitNames(m[1])) {
        const e = ensure(name, st.line);
        e.style = { ...e.style, ...decl };
      }
      continue;
    }
    if (/^(accTitle|accDescr)\b/.test(t)) continue;

    const brace = findBlockStart(t);
    if (brace >= 0) {
      parseEntityBlock(st, brace, ensure, diagnostics);
      continue;
    }

    const tokens = lex(st, t, diagnostics);
    if (!tokens) continue;
    const isRelationship = tokens.some((k) => k.tokenType === erTokens.RelSymbol || k.tokenType === erTokens.CardWord);
    if (isRelationship) {
      const rel = runRule(st, tokens, () => erGrammar.relationship(), diagnostics);
      if (!rel) continue;
      ensure(rel.from, st.line);
      ensure(rel.to, st.line);
      if (rel.label === undefined) {
        warn(
          diagnostics,
          st,
          'er.missing-label',
          'Relationship has no label (`: label`); standard Mermaid rejects this.',
        );
      }
      relationships.push({
        id: `${rel.from.name}--${rel.to.name}#${relationships.length}`,
        from: rel.from.name,
        to: rel.to.name,
        fromCardinality: rel.fromCardinality,
        toCardinality: rel.toCardinality,
        identifying: rel.identifying,
        label: rel.label,
        line: st.line,
      });
    } else {
      const ref = runRule(st, tokens, () => erGrammar.entityRef(), diagnostics);
      if (ref) ensure(ref, st.line);
    }
  }

  applyRefDirectives(ctx, relationships, entities);
  resolveAttributeRefs([...entities.values()], relationships);

  const groups: ErGroup[] = [];
  for (const r of regions) {
    if (groups.some((g) => g.name === r.name)) continue;
    groups.push({ name: r.name, entities: [...entities.values()].filter((e) => e.group === r.name).map((e) => e.name) });
  }

  return { direction, entities: [...entities.values()], relationships, groups, classDefs };
}

function parseEntityBlock(
  st: Statement,
  brace: number,
  ensure: (ref: EntityRef, line: number) => ErEntity,
  diagnostics: Diagnostic[],
): void {
  const header = st.text.slice(0, brace);
  const close = st.text.lastIndexOf('}');
  if (close < brace) {
    warn(diagnostics, st, 'er.unclosed-block', 'Entity block `{` is not closed by `}`.');
    return;
  }
  const trailing = st.text.slice(close + 1).trim();
  if (trailing) warn(diagnostics, st, 'er.trailing-text', `Unexpected text after \`}\`: \`${trailing}\`.`);

  const headerTokens = lex(st, header, diagnostics);
  if (!headerTokens) return;
  const ref = runRule(st, headerTokens, () => erGrammar.entityRef(), diagnostics);
  if (!ref) return;
  const entity = ensure(ref, st.line);

  // Attribute lines: one per line; positions relative to the statement start.
  const inner = st.text.slice(brace + 1, close);
  const firstLineOffset = st.text.slice(0, brace + 1).split('\n').length - 1;
  inner.split('\n').forEach((rawLine, i) => {
    const lineText = rawLine.trim();
    if (!lineText) return;
    const line = st.line + firstLineOffset + i;
    const attrSt: Statement = { text: lineText, line, column: rawLine.indexOf(lineText) + 1 };
    const tokens = lex(attrSt, lineText, diagnostics);
    if (!tokens) return;
    const attr = runRule(attrSt, tokens, () => erGrammar.attribute(), diagnostics);
    if (attr) entity.attributes.push(attr);
    // Accepted here, but Mermaid needs commas between keys (`PK, FK`).
    const spaced = /\b(?:PK|FK|UK)\s+(?:PK|FK|UK)\b/.exec(lineText);
    if (attr && spaced) {
      diagnostics.push({
        severity: 'warning',
        code: 'er.space-separated-keys',
        message: `Keys must be comma-separated in standard Mermaid: \`${spaced[0].replace(/\s+/, ', ')}\`.`,
        line,
        column: attrSt.column + spaced.index,
      });
    }
  });
}

/** `{` in `--o{` / `..|{` is part of a relationship symbol, not a block. */
function isSymbolBrace(s: string, i: number): boolean {
  return i >= 3 && /(--|\.\.)[o|]$/.test(s.slice(i - 3, i));
}

/** Index of the `{` opening an entity block, ignoring quoted text. */
function findBlockStart(t: string): number {
  let inQuote = false;
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '"') inQuote = !inQuote;
    else if (t[i] === '{' && !inQuote && !isSymbolBrace(t, i)) return i;
  }
  return -1;
}

function lex(st: Statement, text: string, diagnostics: Diagnostic[]): IToken[] | undefined {
  const r = erLexer.tokenize(text);
  if (r.errors.length > 0) {
    const e = r.errors[0];
    diagnostics.push({
      severity: 'warning',
      code: 'er.syntax',
      message: `Cannot read \`${text.slice(e.offset, e.offset + e.length)}\` in \`${firstLine(st.text)}\`; statement skipped.`,
      line: st.line + (e.line ?? 1) - 1,
      column: e.line === 1 ? st.column + (e.column ?? 1) - 1 : e.column,
    });
    return undefined;
  }
  return r.tokens;
}

function runRule<T>(st: Statement, tokens: IToken[], rule: () => T, diagnostics: Diagnostic[]): T | undefined {
  erGrammar.input = tokens;
  const result = rule();
  // Chevrotain also reports unconsumed trailing tokens as an error.
  const errors: IRecognitionException[] = erGrammar.errors;
  if (errors.length > 0) {
    const tok = errors[0].token;
    const pos = errorPosition(st, tok, tokens);
    diagnostics.push({
      severity: 'warning',
      code: 'er.syntax',
      message: pos.atEnd
        ? `\`${firstLine(st.text)}\` ends unexpectedly; statement skipped.`
        : `Cannot parse \`${firstLine(st.text)}\` near \`${tok.image}\`; statement skipped.`,
      line: pos.line,
      column: pos.column,
    });
    return undefined;
  }
  return result;
}

function groupRegions(ctx: ParseContext): GroupRegion[] {
  const regions: GroupRegion[] = [];
  let open: { name: string; start: number } | undefined;
  for (const d of ctx.pre.directives) {
    if (d.name === 'group') {
      const name = unquote(d.args);
      if (!name) {
        ctx.diagnostics.push({ severity: 'warning', code: 'er.group-name', message: '`%% @group` needs a name.', line: d.line });
        continue;
      }
      if (open) regions.push({ ...open, end: d.line });
      open = { name, start: d.line };
    } else if (d.name === 'endgroup') {
      if (open) regions.push({ ...open, end: d.line });
      open = undefined;
    }
  }
  if (open) {
    ctx.diagnostics.push({
      severity: 'warning',
      code: 'er.unclosed-group',
      message: `\`%% @group ${open.name}\` has no \`%% @endgroup\`; it extends to the end.`,
      line: open.start,
    });
    regions.push({ ...open, end: Number.POSITIVE_INFINITY });
  }
  return regions;
}

const NAME = String.raw`(?:"[^"]+"|[^\s.]+)`;
const REF_DIRECTIVE = new RegExp(String.raw`^(${NAME})\.(${NAME})\s*->\s*(${NAME})\.(${NAME})$`, 'u');

/** `%% @ref A.col -> B.col` pins the attributes of the preceding relationship. */
function applyRefDirectives(ctx: ParseContext, relationships: ErRelationship[], entities: Map<string, ErEntity>) {
  for (const d of ctx.pre.directives) {
    if (d.name !== 'ref') continue;
    const m = REF_DIRECTIVE.exec(d.args.trim());
    const rel = [...relationships].reverse().find((r) => r.line < d.line);
    if (!m || !rel) {
      ctx.diagnostics.push({
        severity: 'warning',
        code: 'er.invalid-ref',
        message: m ? '`%% @ref` must follow a relationship.' : '`%% @ref` expects `Entity.attribute -> Entity.attribute`.',
        line: d.line,
      });
      continue;
    }
    const [aEntity, aAttr, bEntity, bAttr] = [m[1], m[2], m[3], m[4]].map(unquote);
    if (aEntity === rel.from && bEntity === rel.to) {
      rel.fromAttribute = aAttr;
      rel.toAttribute = bAttr;
    } else if (aEntity === rel.to && bEntity === rel.from) {
      rel.fromAttribute = bAttr;
      rel.toAttribute = aAttr;
    } else {
      ctx.diagnostics.push({
        severity: 'warning',
        code: 'er.invalid-ref',
        message: `\`%% @ref\` entities do not match the preceding relationship (${rel.from} / ${rel.to}).`,
        line: d.line,
      });
      continue;
    }
    for (const [entity, attr] of [
      [rel.from, rel.fromAttribute],
      [rel.to, rel.toAttribute],
    ] as const) {
      if (attr && !entities.get(entity)?.attributes.some((a) => a.name === attr)) {
        ctx.diagnostics.push({
          severity: 'warning',
          code: 'er.unknown-attribute',
          message: `\`%% @ref\`: \`${entity}\` has no attribute \`${attr}\`.`,
          line: d.line,
        });
      }
    }
  }
}

function splitNames(s: string): string[] {
  return s
    .split(',')
    .map((x) => unquote(x))
    .filter(Boolean);
}

function warn(diagnostics: Diagnostic[], st: Statement, code: string, message: string) {
  diagnostics.push({ severity: 'warning', code, message, line: st.line, column: st.column });
}

function firstLine(s: string): string {
  const l = s.split('\n')[0];
  return l.length > 60 ? `${l.slice(0, 57)}...` : l;
}
