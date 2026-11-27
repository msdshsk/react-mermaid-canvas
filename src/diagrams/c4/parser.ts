import type { ParseContext } from '../../core/diagram';
import type { StyleDeclarations } from '../../core/syntax/style';
import { decodeEntities } from '../../core/syntax/text';
import type { Diagnostic } from '../../core/types';
import type { C4Boundary, C4Element, C4ElementKind, C4Model, C4Rel, C4RelKind, C4Variant } from './model';

interface Args {
  positional: string[];
  named: Record<string, string>;
}

/** Split `a, "b, c", $tags="x"` at top-level commas; strip quotes; collect `$name=value`. */
export function parseArgs(raw: string): Args {
  const parts: string[] = [];
  let buf = '';
  let inQuote = false;
  for (const ch of raw) {
    if (ch === '"') inQuote = !inQuote;
    if (ch === ',' && !inQuote) {
      parts.push(buf);
      buf = '';
    } else buf += ch;
  }
  if (buf.trim() || parts.length > 0) parts.push(buf);
  const positional: string[] = [];
  const named: Record<string, string> = {};
  for (const p of parts.map((s) => s.trim())) {
    const m = /^\$([\w-]+)\s*=\s*(.*)$/.exec(p);
    if (m) named[m[1]] = unq(m[2]);
    else positional.push(unq(p));
  }
  return { positional, named };
}

function unq(s: string): string {
  const t = s.trim();
  return decodeEntities(t.length >= 2 && t.startsWith('"') && t.endsWith('"') ? t.slice(1, -1) : t);
}

interface ElementSpec {
  kind: C4ElementKind;
  variant: C4Variant;
  external: boolean;
  /** Containers and components take a technology before the description. */
  hasTechn: boolean;
}

function elementSpec(fn: string): ElementSpec | undefined {
  const m = /^(Person|System|Container|Component)(Db|Queue)?(_Ext)?$/.exec(fn);
  if (!m) return undefined;
  const kind = m[1].toLowerCase() as C4ElementKind;
  if (kind === 'person' && m[2]) return undefined;
  return {
    kind,
    variant: m[2] === 'Db' ? 'db' : m[2] === 'Queue' ? 'queue' : 'default',
    external: m[3] !== undefined,
    hasTechn: kind === 'container' || kind === 'component',
  };
}

const BOUNDARY_TYPE: Record<string, string> = {
  Enterprise_Boundary: 'ENTERPRISE',
  System_Boundary: 'SYSTEM',
  Container_Boundary: 'CONTAINER',
};

const REL_KIND: Record<string, C4RelKind> = {
  Rel: 'rel',
  BiRel: 'birel',
  Rel_U: 'rel_u',
  Rel_Up: 'rel_u',
  Rel_D: 'rel_d',
  Rel_Down: 'rel_d',
  Rel_L: 'rel_l',
  Rel_Left: 'rel_l',
  Rel_R: 'rel_r',
  Rel_Right: 'rel_r',
  Rel_Back: 'rel_b',
};

const IGNORED = new Set(['UpdateLayoutConfig', 'AddElementTag', 'AddRelTag', 'UpdateBoundaryStyle', 'SHOW_LEGEND', 'LAYOUT_TOP_DOWN', 'LAYOUT_LEFT_RIGHT', 'LAYOUT_WITH_LEGEND']);

export function parseC4(body: string, ctx: ParseContext): C4Model {
  const { diagnostics } = ctx;
  const elements = new Map<string, C4Element>();
  const boundaries: C4Boundary[] = [];
  const rels: C4Rel[] = [];
  const stack: string[] = [];
  let title: string | undefined;
  const ignoredReported = new Set<string>();

  const lines = body.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    let t = lines[i].trim();
    if (!t || (lineNo === ctx.header.line && t.startsWith(ctx.header.keyword))) continue;
    let m: RegExpExecArray | null;

    if (t === '}') {
      if (!stack.pop()) warn(diagnostics, lineNo, 'c4.unmatched-brace', '`}` without a matching boundary.');
      continue;
    }
    if ((m = /^title\s+(.*)$/.exec(t))) {
      title = decodeEntities(m[1].trim());
      continue;
    }
    if (/^(accTitle|accDescr)\b/.test(t)) continue;

    const opensBlock = t.endsWith('{');
    if (opensBlock) t = t.slice(0, -1).trim();
    if (!(m = /^([A-Za-z_]+)\s*\(([\s\S]*)\)$/.exec(t))) {
      warn(diagnostics, lineNo, 'c4.syntax', `Cannot parse \`${t.slice(0, 60)}\`; line skipped.`);
      if (opensBlock) stack.push('');
      continue;
    }
    const [, fn, rawArgs] = m;
    const args = parseArgs(rawArgs);
    const [a0, a1, a2, a3] = args.positional;
    const parent = stack.filter(Boolean).at(-1);

    const spec = elementSpec(fn);
    if (spec) {
      if (!a0) {
        warn(diagnostics, lineNo, 'c4.missing-alias', `\`${fn}\` needs an alias as its first argument.`);
        continue;
      }
      elements.set(a0, {
        id: a0,
        kind: spec.kind,
        variant: spec.variant,
        external: spec.external,
        label: a1 ?? a0,
        techn: spec.hasTechn ? a2 || undefined : undefined,
        descr: (spec.hasTechn ? a3 : a2) || undefined,
        boundary: parent,
        line: lineNo,
      });
      if (opensBlock) stack.push('');
      continue;
    }
    if (fn in BOUNDARY_TYPE || fn === 'Boundary' || /^(Deployment_Node|Node|Node_L|Node_R)$/.test(fn)) {
      if (!a0) {
        warn(diagnostics, lineNo, 'c4.missing-alias', `\`${fn}\` needs an alias as its first argument.`);
        if (opensBlock) stack.push('');
        continue;
      }
      const isNode = fn !== 'Boundary' && !(fn in BOUNDARY_TYPE);
      boundaries.push({
        id: a0,
        label: a1 ?? a0,
        type: BOUNDARY_TYPE[fn] ?? (isNode ? a2 || 'NODE' : a2 || 'BOUNDARY'),
        descr: isNode ? a3 || undefined : undefined,
        parent,
        line: lineNo,
      });
      if (opensBlock) stack.push(a0);
      continue;
    }
    const relKind = REL_KIND[fn] ?? (fn === 'RelIndex' ? 'rel' : undefined);
    if (relKind) {
      // RelIndex(index, from, to, label, …) carries a leading sequence number.
      const [from, to, label, techn, descr] = fn === 'RelIndex' ? args.positional.slice(1) : args.positional;
      if (!from || !to) {
        warn(diagnostics, lineNo, 'c4.rel-ends', `\`${fn}\` needs both ends.`);
        continue;
      }
      rels.push({
        id: `${from}->${to}#${rels.length}`,
        kind: relKind,
        from,
        to,
        label: label || undefined,
        techn: techn || undefined,
        descr: descr || undefined,
        line: lineNo,
      });
      continue;
    }
    if (fn === 'UpdateElementStyle' && a0) {
      const e = elements.get(a0);
      if (e) e.style = { ...e.style, ...styleFromNamed(args.named) };
      continue;
    }
    if (fn === 'UpdateRelStyle' && a0 && a1) {
      for (const r of rels) if (r.from === a0 && r.to === a1) r.style = { ...r.style, ...styleFromNamed(args.named) };
      continue;
    }
    if (IGNORED.has(fn)) {
      if (!ignoredReported.has(fn)) {
        ignoredReported.add(fn);
        diagnostics.push({ severity: 'info', code: 'c4.ignored', message: `\`${fn}\` is ignored on the canvas.`, line: lineNo });
      }
      continue;
    }
    warn(diagnostics, lineNo, 'c4.unknown-macro', `Unknown C4 macro \`${fn}\`; line skipped.`);
    if (opensBlock) stack.push('');
  }
  if (stack.length > 0) {
    diagnostics.push({ severity: 'warning', code: 'c4.unclosed-boundary', message: 'A boundary `{` is not closed by `}`.' });
  }

  return { type: ctx.header.keyword, title, elements: [...elements.values()], boundaries, rels };
}

function styleFromNamed(named: Record<string, string>): StyleDeclarations {
  const out: StyleDeclarations = {};
  if (named.bgColor) out.fill = named.bgColor;
  if (named.borderColor) out.stroke = named.borderColor;
  if (named.fontColor) out.color = named.fontColor;
  if (named.lineColor) out.stroke = named.lineColor;
  if (named.textColor) out.color = named.textColor;
  return out;
}

function warn(diagnostics: Diagnostic[], line: number, code: string, message: string) {
  diagnostics.push({ severity: 'warning', code, message, line });
}
