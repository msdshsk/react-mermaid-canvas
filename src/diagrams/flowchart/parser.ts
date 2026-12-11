import type { IToken } from 'chevrotain';
import type { ParseContext } from '../../core/diagram';
import { splitStatements, type Statement } from '../../core/syntax/statements';
import { parseStyleDeclarations, type StyleDeclarations } from '../../core/syntax/style';
import { normalizeLabel, unquote } from '../../core/syntax/text';
import { errorPosition } from '../../core/syntax/tokens';
import { normalizeDirection, type Diagnostic, type Direction } from '../../core/types';
import { flowGrammar, flowLexer, type GraphStatement, type VertexRef } from './grammar';
import type { ArrowHead, FlowLink, FlowModel, FlowNode, FlowShape, FlowSubgraph, LinkStroke } from './model';

interface OpenSubgraph {
  id?: string;
  title: string;
  markdown: boolean;
  direction?: Direction;
  mentioned: string[];
  line: number;
}

const ID = String.raw`[\p{L}\p{N}_-]+`;

export function parseFlowchart(body: string, ctx: ParseContext): FlowModel {
  const { diagnostics } = ctx;
  const nodes = new Map<string, FlowNode>();
  const links: FlowLink[] = [];
  const subgraphs: FlowSubgraph[] = [];
  const subgraphIds = new Set<string>();
  const classDefs = new Map<string, StyleDeclarations>();
  const pendingClasses = new Map<string, string[]>();
  const pendingStyles = new Map<string, StyleDeclarations>();
  const stack: OpenSubgraph[] = [];
  let direction: Direction = normalizeDirection(ctx.header.rest.split(/[\s;]/)[0]) ?? 'TB';
  let clickReported = false;

  const mention = (id: string) => {
    const top = stack[stack.length - 1];
    if (top && !top.mentioned.includes(id)) top.mentioned.push(id);
  };

  const ensureNode = (v: VertexRef, st: Statement): void => {
    let n = nodes.get(v.id);
    if (!n) {
      n = { id: v.id, label: v.id, markdown: false, shape: 'rect', classes: [], line: st.line };
      nodes.set(v.id, n);
    }
    if (v.shape) {
      const s = parseShapeToken(v.shape);
      n.shape = s.shape;
      n.label = s.label.text;
      n.markdown = s.label.markdown;
    }
    if (v.props) applyProps(n, v.props, st, diagnostics);
    for (const c of v.classes) if (!n.classes.includes(c)) n.classes.push(c);
    mention(v.id);
  };

  const statements = splitStatements(body, { semicolons: true, multilineOpeners: ['@{'] });
  let headerSkipped = false;
  for (const st of statements) {
    const t = st.text;
    if (!headerSkipped && st.line === ctx.header.line && t.startsWith(ctx.header.keyword)) {
      headerSkipped = true;
      continue;
    }
    let m: RegExpExecArray | null;

    if ((m = /^subgraph(?:\s+(.*))?$/su.exec(t))) {
      stack.push({ ...parseSubgraphHeader(m[1]?.trim() ?? ''), mentioned: [], line: st.line });
      continue;
    }
    if (t === 'end') {
      const sg = stack.pop();
      if (!sg) {
        warn(diagnostics, st, 'flowchart.unmatched-end', '`end` without a matching `subgraph`.');
        continue;
      }
      closeSubgraph(sg);
      continue;
    }
    if ((m = /^direction\s+(\S+)$/.exec(t))) {
      const d = normalizeDirection(m[1]);
      if (!d) warn(diagnostics, st, 'flowchart.invalid-direction', `Unknown direction \`${m[1]}\`.`);
      else if (stack.length > 0) stack[stack.length - 1].direction = d;
      else direction = d;
      continue;
    }
    if ((m = /^classDef\s+(\S+)\s+(.+)$/s.exec(t))) {
      const decl = parseStyleDeclarations(m[2]);
      for (const name of m[1].split(',')) classDefs.set(name.trim(), { ...classDefs.get(name.trim()), ...decl });
      continue;
    }
    if ((m = /^class\s+(.+?)\s+(\S+)$/.exec(t))) {
      for (const id of splitIds(m[1])) {
        const list = pendingClasses.get(id) ?? [];
        for (const c of m[2].split(',')) if (!list.includes(c)) list.push(c);
        pendingClasses.set(id, list);
      }
      continue;
    }
    if ((m = new RegExp(String.raw`^style\s+(${ID})\s+(.+)$`, 'su').exec(t))) {
      pendingStyles.set(m[1], { ...pendingStyles.get(m[1]), ...parseStyleDeclarations(m[2]) });
      continue;
    }
    if ((m = /^linkStyle\s+(\S+)\s+(.+)$/s.exec(t))) {
      applyLinkStyle(m[1], m[2].replace(/^interpolate\s+\S+\s*/, ''), links, st, diagnostics);
      continue;
    }
    if (/^(click|callback|href)\s/.test(t)) {
      if (!clickReported) {
        diagnostics.push({
          severity: 'info',
          code: 'flowchart.click-ignored',
          message: '`click` is ignored on the canvas; handle clicks with `onNodeClick` (and `%% @meta`).',
          line: st.line,
        });
        clickReported = true;
      }
      continue;
    }
    if (/^(accTitle|accDescr)\b/.test(t)) continue;
    if ((m = new RegExp(String.raw`^(${ID})@(\{[\s\S]*\})$`, 'u').exec(t)) && links.some((l) => l.id === m![1])) {
      applyEdgeProps(links.find((l) => l.id === m![1])!, m[2], st, diagnostics);
      continue;
    }

    const parsed = parseGraphStatement(st, diagnostics);
    if (!parsed) continue;
    for (const group of parsed.groups) for (const v of group) ensureNode(v, st);
    parsed.links.forEach((l, i) => {
      const info = parseLinkToken(l.link);
      const label = l.pipeText !== undefined ? normalizeLabel(l.pipeText) : info.text;
      const pairs = parsed.groups[i].flatMap((s) => parsed.groups[i + 1].map((t) => [s.id, t.id] as const));
      for (const [s, t] of pairs) {
        const id = l.edgeId && pairs.length === 1 ? l.edgeId : nextEdgeId(s, t, links);
        links.push({
          id,
          source: s,
          target: t,
          label: label?.text || undefined,
          markdown: label?.markdown ?? false,
          start: info.start,
          end: info.end,
          stroke: info.stroke,
          length: info.length,
          line: st.line,
        });
      }
    });
  }

  while (stack.length > 0) {
    const sg = stack.pop()!;
    diagnostics.push({
      severity: 'warning',
      code: 'flowchart.unclosed-subgraph',
      message: `\`subgraph ${sg.id ?? sg.title}\` has no \`end\`; closed at the end of the diagram.`,
      line: sg.line,
    });
    closeSubgraph(sg);
  }

  // Subgraph ids referenced as nodes (`S1 --> C`) are clusters, not nodes.
  for (const id of subgraphIds) nodes.delete(id);

  for (const [id, classes] of pendingClasses) {
    const target = nodes.get(id) ?? subgraphs.find((s) => s.id === id);
    if (!target) continue;
    for (const c of classes) if (!target.classes.includes(c)) target.classes.push(c);
  }
  for (const [id, style] of pendingStyles) {
    const target = nodes.get(id) ?? subgraphs.find((s) => s.id === id);
    if (target) target.style = { ...target.style, ...style };
  }

  const swimlanes = ctx.header.keyword === 'swimlane-beta' || ctx.pre.config.layout === 'swimlanes';
  return { direction, swimlanes, nodes: [...nodes.values()], links, subgraphs, classDefs };

  /** Mermaid's rule: a node belongs to the first subgraph that closes while mentioning it. */
  function closeSubgraph(sg: OpenSubgraph) {
    const id = sg.id ?? `subGraph${subgraphs.length}`;
    const claimed = new Set(subgraphs.flatMap((s) => s.members));
    subgraphs.push({
      id,
      title: sg.title || id,
      markdown: sg.markdown,
      direction: sg.direction,
      members: sg.mentioned.filter((m) => !claimed.has(m) && m !== id),
      classes: [],
      line: sg.line,
    });
    subgraphIds.add(id);
    mention(id);
    // The outer subgraph also sees everything mentioned inside this one.
    const outer = stack[stack.length - 1];
    if (outer) for (const m of sg.mentioned) if (!outer.mentioned.includes(m)) outer.mentioned.push(m);
  }
}

function parseSubgraphHeader(rest: string): { id?: string; title: string; markdown: boolean } {
  let m: RegExpExecArray | null;
  if (!rest) return { title: '', markdown: false };
  if ((m = new RegExp(String.raw`^(${ID})\s*\[(.*)\]$`, 'su').exec(rest))) {
    const label = normalizeLabel(m[2]);
    return { id: m[1], title: label.text, markdown: label.markdown };
  }
  if (new RegExp(String.raw`^${ID}$`, 'u').test(rest)) return { id: rest, title: rest, markdown: false };
  const label = normalizeLabel(rest);
  return { title: label.text, markdown: label.markdown };
}

function parseGraphStatement(st: Statement, diagnostics: Diagnostic[]): GraphStatement | undefined {
  const lexed = flowLexer.tokenize(st.text);
  if (lexed.errors.length > 0) {
    const e = lexed.errors[0];
    diagnostics.push({
      severity: 'warning',
      code: 'flowchart.syntax',
      message: `Cannot read \`${st.text.slice(e.offset, e.offset + Math.max(e.length, 1))}\` in \`${firstLine(st.text)}\`; statement skipped.`,
      ...position(st, e.line, e.column),
    });
    return undefined;
  }
  flowGrammar.input = lexed.tokens;
  const result = flowGrammar.graphStatement();
  if (flowGrammar.errors.length > 0) {
    const tok: IToken = flowGrammar.errors[0].token;
    const pos = errorPosition(st, tok, lexed.tokens);
    diagnostics.push({
      severity: 'warning',
      code: 'flowchart.syntax',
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

const SHAPE_BY_BRACKETS: Record<string, FlowShape> = {
  '(((|)))': 'double-circle',
  '((|))': 'circle',
  '([|])': 'stadium',
  '[[|]]': 'subroutine',
  '[(|)]': 'cylinder',
  '[/|/]': 'lean-right',
  '[\\|\\]': 'lean-left',
  '[/|\\]': 'trapezoid',
  '[\\|/]': 'inv-trapezoid',
  '{{|}}': 'hexagon',
  '(|)': 'round',
  '[|]': 'rect',
  '{|}': 'diamond',
  '>|]': 'asymmetric',
};

export function parseShapeToken(raw: string): { shape: FlowShape; label: ReturnType<typeof normalizeLabel> } {
  for (const key of Object.keys(SHAPE_BY_BRACKETS)) {
    const [open, close] = key.split('|');
    if (raw.startsWith(open) && raw.endsWith(close) && raw.length >= open.length + close.length) {
      return { shape: SHAPE_BY_BRACKETS[key], label: normalizeLabel(raw.slice(open.length, raw.length - close.length)) };
    }
  }
  return { shape: 'rect', label: normalizeLabel(raw) };
}

/** Mermaid v11 `@{ shape: … }` names (and aliases) we can draw. */
const SHAPE_NAMES: Record<string, FlowShape> = {
  rect: 'rect',
  rectangle: 'rect',
  proc: 'rect',
  process: 'rect',
  rounded: 'round',
  event: 'round',
  stadium: 'stadium',
  pill: 'stadium',
  terminal: 'stadium',
  'fr-rect': 'subroutine',
  subprocess: 'subroutine',
  subroutine: 'subroutine',
  'framed-rectangle': 'subroutine',
  cyl: 'cylinder',
  cylinder: 'cylinder',
  database: 'cylinder',
  db: 'cylinder',
  circle: 'circle',
  circ: 'circle',
  'dbl-circ': 'double-circle',
  'double-circle': 'double-circle',
  'sm-circ': 'small-circle',
  'small-circle': 'small-circle',
  start: 'small-circle',
  'f-circ': 'filled-circle',
  'filled-circle': 'filled-circle',
  junction: 'filled-circle',
  diam: 'diamond',
  diamond: 'diamond',
  decision: 'diamond',
  question: 'diamond',
  hex: 'hexagon',
  hexagon: 'hexagon',
  prepare: 'hexagon',
  'lean-r': 'lean-right',
  'lean-right': 'lean-right',
  'in-out': 'lean-right',
  'lean-l': 'lean-left',
  'lean-left': 'lean-left',
  'out-in': 'lean-left',
  'trap-b': 'trapezoid',
  trapezoid: 'trapezoid',
  priority: 'trapezoid',
  'trapezoid-bottom': 'trapezoid',
  'trap-t': 'inv-trapezoid',
  'inv-trapezoid': 'inv-trapezoid',
  manual: 'inv-trapezoid',
  'trapezoid-top': 'inv-trapezoid',
  odd: 'asymmetric',
  text: 'text',
  fork: 'fork',
  join: 'fork',
};

function parseProps(raw: string): Record<string, string> {
  const inner = raw.replace(/^@\{/, '').replace(/\}$/, '');
  const out: Record<string, string> = {};
  let buf = '';
  let inQuote = false;
  const flush = () => {
    const idx = buf.indexOf(':');
    if (idx > 0) out[buf.slice(0, idx).trim()] = buf.slice(idx + 1).trim();
    buf = '';
  };
  for (const ch of inner) {
    if (ch === '"') inQuote = !inQuote;
    if ((ch === ',' || ch === '\n') && !inQuote) flush();
    else buf += ch;
  }
  flush();
  return out;
}

function applyProps(n: FlowNode, raw: string, st: Statement, diagnostics: Diagnostic[]) {
  const props = parseProps(raw);
  if (props.shape) {
    const shape = SHAPE_NAMES[props.shape];
    if (shape) n.shape = shape;
    else {
      n.shape = 'rect';
      diagnostics.push({
        severity: 'info',
        code: 'flowchart.unsupported-shape',
        message: `Shape \`${props.shape}\` is drawn as a rectangle.`,
        line: st.line,
      });
    }
  }
  if (props.label !== undefined) {
    const label = normalizeLabel(props.label);
    n.label = label.text;
    // Mermaid treats @{ label } as markdown.
    n.markdown = true;
  }
  for (const key of ['icon', 'img']) {
    if (props[key] !== undefined) {
      diagnostics.push({
        severity: 'info',
        code: 'flowchart.unsupported-prop',
        message: `\`${key}\` in \`@{ }\` is not drawn on the canvas.`,
        line: st.line,
      });
    }
  }
}

function applyEdgeProps(link: FlowLink, raw: string, st: Statement, diagnostics: Diagnostic[]) {
  const props = parseProps(`@${raw}`);
  if (props.animate !== undefined) link.animate = props.animate === 'true';
  if (props.animation !== undefined) link.animate = props.animation !== 'none';
  const unknown = Object.keys(props).filter((k) => !['animate', 'animation', 'curve'].includes(k));
  if (unknown.length > 0) {
    diagnostics.push({
      severity: 'info',
      code: 'flowchart.unsupported-prop',
      message: `Edge properties ${unknown.map((k) => `\`${k}\``).join(', ')} are ignored.`,
      line: st.line,
    });
  }
}

export function parseLinkToken(raw: string): {
  start: ArrowHead;
  end: ArrowHead;
  stroke: LinkStroke;
  length: number;
  text?: ReturnType<typeof normalizeLabel>;
} {
  let text: ReturnType<typeof normalizeLabel> | undefined;
  let core = raw;
  // For text forms the length comes from the closing part only (`-- t -->` = 1).
  let lengthPart: string | undefined;
  const tm = /^([<ox]?)(--|-\.|==)(?![-.=>])([\s\S]*?)\s*(-{2,}[>ox]|-{3,}|\.+-[>ox]?|={2,}[>ox]|={3,})$/.exec(raw);
  if (tm) {
    text = normalizeLabel(tm[3]);
    core = tm[1] + tm[2] + tm[4];
    lengthPart = tm[4];
  }
  const head = (c: string): ArrowHead => (c === '>' || c === '<' ? 'arrow' : c === 'o' ? 'circle' : c === 'x' ? 'cross' : 'none');
  const first = core[0];
  const last = core[core.length - 1];
  const start = first === '<' || first === 'o' || first === 'x' ? head(first) : 'none';
  const end = head(last);
  const stroke: LinkStroke = core.includes('~') ? 'invisible' : core.includes('=') ? 'thick' : core.includes('.') ? 'dotted' : 'normal';
  const bodyChars = (lengthPart ?? core.replace(/^[<ox]/, '')).replace(/[>ox]$/, '');
  let length: number;
  if (stroke === 'dotted') length = (bodyChars.match(/\./g) ?? []).length;
  else {
    const n = bodyChars.length;
    length = end === 'none' ? Math.max(1, n - 2) : Math.max(1, n - 1);
  }
  return { start, end, stroke, length, text };
}

function applyLinkStyle(which: string, decl: string, links: FlowLink[], st: Statement, diagnostics: Diagnostic[]) {
  const style = parseStyleDeclarations(decl);
  if (which === 'default') {
    for (const l of links) l.style = { ...style, ...l.style };
    return;
  }
  for (const part of which.split(',')) {
    const i = Number(part);
    const link = Number.isInteger(i) ? links[i] : undefined;
    if (!link) {
      diagnostics.push({
        severity: 'warning',
        code: 'flowchart.linkstyle-index',
        message: `\`linkStyle ${part}\`: there is no link #${part} at this point.`,
        line: st.line,
      });
      continue;
    }
    link.style = { ...link.style, ...style };
  }
}

/**
 * Mermaid's edge ids: `L_<s>_<t>_0` for the first link between two nodes, then
 * `_<existing + 1>` (so the second one is `_2`). Matching them keeps
 * `%% @meta` and consumer lookups stable across renderers.
 */
function nextEdgeId(s: string, t: string, links: FlowLink[]): string {
  const existing = links.filter((l) => l.source === s && l.target === t).length;
  return `L_${s}_${t}_${existing === 0 ? 0 : existing + 1}`;
}

function splitIds(s: string): string[] {
  return s
    .split(',')
    .map((x) => unquote(x))
    .filter(Boolean);
}

function position(st: Statement, line: number | undefined, column: number | undefined) {
  const l = line ?? 1;
  return { line: st.line + l - 1, column: l === 1 ? st.column + (column ?? 1) - 1 : column };
}

function warn(diagnostics: Diagnostic[], st: Statement, code: string, message: string) {
  diagnostics.push({ severity: 'warning', code, message, line: st.line, column: st.column });
}

function firstLine(s: string): string {
  const l = s.split('\n')[0];
  return l.length > 60 ? `${l.slice(0, 57)}...` : l;
}
