import { EmbeddedActionsParser, Lexer, createToken, type IToken } from 'chevrotain';
import { regexToken } from '../../core/syntax/tokens';

// ---------------------------------------------------------------- custom matchers

type Match = RegExpExecArray | null;

function asMatch(text: string, offset: number, length: number): RegExpExecArray {
  const m = [text.slice(offset, offset + length)] as unknown as RegExpExecArray;
  m.index = offset;
  m.input = text;
  return m;
}

/** Opener → possible closers. Longest openers first. */
const SHAPE_OPENERS: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['(((', [')))']],
  ['((', ['))']],
  ['([', ['])']],
  ['[[', [']]']],
  ['[(', [')]']],
  ['[/', ['/]', '\\]']],
  ['[\\', ['\\]', '/]']],
  ['{{', ['}}']],
  ['(', [')']],
  ['[', [']']],
  ['{', ['}']],
  ['>', [']']],
];

/** `[text]`, `((text))`, `{text}`, ... — the whole bracketed text as one token. */
function matchShape(text: string, offset: number): Match {
  for (const [open, closers] of SHAPE_OPENERS) {
    if (!text.startsWith(open, offset)) continue;
    let inQuote = false;
    for (let i = offset + open.length; i < text.length; i++) {
      const ch = text[i];
      if (ch === '"') inQuote = !inQuote;
      if (inQuote) continue;
      const closer = closers.find((c) => text.startsWith(c, i));
      if (closer) return asMatch(text, offset, i + closer.length - offset);
    }
    return null;
  }
  return null;
}

/** `@{ shape: rect, label: "x" }` */
function matchProps(text: string, offset: number): Match {
  if (!text.startsWith('@{', offset)) return null;
  let inQuote = false;
  for (let i = offset + 2; i < text.length; i++) {
    if (text[i] === '"') inQuote = !inQuote;
    else if (text[i] === '}' && !inQuote) return asMatch(text, offset, i + 1 - offset);
  }
  return null;
}

const PLAIN_LINK = /(?:-{2,}[>ox]|-{3,}|-\.+-[>ox]?|={2,}[>ox]|={3,}|~{3,})/y;
const TEXT_LINK_OPEN = /(--|-\.|==)(?![-.=>])/y;
const TEXT_LINK_CLOSE: Record<string, RegExp> = {
  '--': /\s*(-{2,}[>ox]|-{3,})/y,
  '-.': /\s*(\.+-[>ox]?)/y,
  '==': /\s*(={2,}[>ox]|={3,})/y,
};

/**
 * Links: `-->`, `---`, `-.->`, `==>`, `~~~`, `--o`, `--x`, `<-->`, `o--o`, and
 * the text forms `-- text -->`, `-. text .->`, `== text ==>`.
 */
function matchLink(text: string, offset: number): Match {
  const first = text[offset];
  // Bidirectional links: `<-->` needs `>` at the end, `o--o` / `x--x` need a
  // circle/cross end (otherwise `o` / `x` is a node id) and a preceding space.
  const startMarker =
    first === '<' ? '>' : (first === 'o' || first === 'x') && (offset === 0 || /\s/.test(text[offset - 1])) ? 'ox' : '';
  const candidates = startMarker ? [offset + 1, offset] : [offset];

  for (const pos of candidates) {
    const m = matchLinkBody(text, pos);
    if (!m) continue;
    if (pos > offset && !startMarker.includes(text[pos + m - 1])) continue;
    return asMatch(text, offset, pos + m - offset);
  }
  return null;
}

/** Length of the link starting at `pos` (without a start marker), or 0. */
function matchLinkBody(text: string, pos: number): number {
  PLAIN_LINK.lastIndex = pos;
  const plain = PLAIN_LINK.exec(text);
  if (plain) return plain[0].length;

  TEXT_LINK_OPEN.lastIndex = pos;
  const open = TEXT_LINK_OPEN.exec(text);
  if (!open) return 0;
  const close = TEXT_LINK_CLOSE[open[1]];
  // The label is everything up to the closing part.
  let inQuote = false;
  for (let i = pos + open[1].length + 1; i < text.length; i++) {
    if (text[i] === '"') inQuote = !inQuote;
    if (inQuote) continue;
    close.lastIndex = i;
    const m = close.exec(text);
    if (m) return i + m[0].length - pos;
  }
  return 0;
}

// ---------------------------------------------------------------- tokens

const WhiteSpace = createToken({ name: 'WhiteSpace', pattern: /[ \t\r\n]+/, group: Lexer.SKIPPED });
export const Link = createToken({ name: 'Link', pattern: { exec: matchLink }, line_breaks: true });
const EdgeIdPrefix = regexToken('EdgeIdPrefix', /[\p{L}\p{N}_-]+@(?=\s*[-=.~<])/u);
export const Props = createToken({ name: 'Props', pattern: { exec: matchProps }, line_breaks: true });
export const Shape = createToken({ name: 'Shape', pattern: { exec: matchShape }, line_breaks: true });
const Amp = createToken({ name: 'Amp', pattern: /&/ });
const ClassShort = regexToken('ClassShort', /:::[\p{L}\p{N}_-]+/u);
const PipeText = createToken({ name: 'PipeText', pattern: /\|[^|\n]*\|/ });
const Id = regexToken('Id', /[\p{L}\p{N}_]+(?:-(?=[\p{L}\p{N}_])[\p{L}\p{N}_]+)*/u);

const allTokens = [WhiteSpace, Link, EdgeIdPrefix, Props, Shape, Amp, ClassShort, PipeText, Id];

export const flowLexer = new Lexer(allTokens, { positionTracking: 'full', ensureOptimizations: false });

// ---------------------------------------------------------------- results

export interface VertexRef {
  id: string;
  /** Raw `[text]` / `((text))` / ... token, if any. */
  shape?: string;
  /** Raw `@{ ... }` token, if any. */
  props?: string;
  classes: string[];
  token: IToken;
}

export interface LinkRef {
  edgeId?: string;
  /** Raw link token, e.g. `-- text -->`. */
  link: string;
  /** `|text|` after the link, without the pipes. */
  pipeText?: string;
}

export interface GraphStatement {
  groups: VertexRef[][];
  links: LinkRef[];
}

/** Stateless statement grammar: `A & B -->|x| C[text]:::cls --> D`. */
class FlowGrammar extends EmbeddedActionsParser {
  constructor() {
    super(allTokens, { recoveryEnabled: false });
    this.performSelfAnalysis();
  }

  private vertex = this.RULE('vertex', (): VertexRef => {
    const token = this.CONSUME(Id);
    let shape: string | undefined;
    let props: string | undefined;
    this.OPTION(() => {
      this.OR([
        { ALT: () => (shape = this.CONSUME(Shape).image) },
        { ALT: () => (props = this.CONSUME(Props).image) },
      ]);
    });
    const classes: string[] = [];
    this.MANY(() => classes.push(this.CONSUME(ClassShort).image.slice(3)));
    return { id: token.image, shape, props, classes, token };
  });

  private group = this.RULE('group', (): VertexRef[] => {
    const vs = [this.SUBRULE(this.vertex)];
    this.MANY(() => {
      this.CONSUME(Amp);
      vs.push(this.SUBRULE2(this.vertex));
    });
    return vs;
  });

  public graphStatement = this.RULE('graphStatement', (): GraphStatement => {
    const groups = [this.SUBRULE(this.group)];
    const links: LinkRef[] = [];
    this.MANY(() => {
      let edgeId: string | undefined;
      this.OPTION(() => (edgeId = this.CONSUME(EdgeIdPrefix).image.slice(0, -1)));
      const link = this.CONSUME(Link).image;
      let pipeText: string | undefined;
      this.OPTION2(() => (pipeText = this.CONSUME(PipeText).image.slice(1, -1)));
      groups.push(this.SUBRULE2(this.group));
      links.push({ edgeId, link, pipeText });
    });
    return { groups, links };
  });
}

export const flowGrammar = new FlowGrammar();
