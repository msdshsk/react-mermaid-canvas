import { EmbeddedActionsParser, Lexer, createToken, type IToken } from 'chevrotain';
import { regexToken } from '../../core/syntax/tokens';
import type { ErAttribute, ErAttributeKey, ErCardinality } from './model';

// ---------------------------------------------------------------- tokens

const WhiteSpace = createToken({ name: 'WhiteSpace', pattern: /[ \t\r\n]+/, group: Lexer.SKIPPED });
const StringLiteral = createToken({ name: 'StringLiteral', pattern: /"[^"]*"/ });
const ClassShort = regexToken('ClassShort', /:::[\p{L}\p{N}_-]+/u);
const Colon = createToken({ name: 'Colon', pattern: /:/ });
const Comma = createToken({ name: 'Comma', pattern: /,/ });
const LBracket = createToken({ name: 'LBracket', pattern: /\[/ });
const RBracket = createToken({ name: 'RBracket', pattern: /\]/ });
const RelSymbol = createToken({
  name: 'RelSymbol',
  pattern: /(?:\|o|\|\||\}o|\}\|)(?:--|\.\.)(?:o\||\|\||o\{|\|\{)/,
});
const CardWord = regexToken(
  'CardWord',
  /(?:zero or more|zero or many|one or more|one or many|zero or one|one or zero|only one|many\(0\)|many\(1\)|0\+|1\+|1)(?![\p{L}\p{N}_])/iu,
);
const RelWord = regexToken('RelWord', /(?:optionally to|to)(?![\p{L}\p{N}_])/iu);
const Key = regexToken('Key', /(?:PK|FK|UK)(?![\p{L}\p{N}_])/u);
const Identifier = regexToken('Identifier', /[\p{L}\p{N}_*][\p{L}\p{N}_*-]*(?:\([^)\n]*\))?(?:\[\])?/u);

const allTokens = [
  WhiteSpace,
  StringLiteral,
  ClassShort,
  Colon,
  Comma,
  LBracket,
  RBracket,
  RelSymbol,
  CardWord,
  RelWord,
  Key,
  Identifier,
];

export const erLexer = new Lexer(allTokens, { positionTracking: 'full', ensureOptimizations: false });

// ---------------------------------------------------------------- results

export interface EntityRef {
  name: string;
  classes: string[];
  alias?: string;
}

export interface RelationshipStatement {
  from: EntityRef;
  to: EntityRef;
  fromCardinality: ErCardinality;
  toCardinality: ErCardinality;
  identifying: boolean;
  label?: string;
}

const LEFT_SYMBOL: Record<string, ErCardinality> = {
  '||': 'one',
  '|o': 'zero-or-one',
  '}|': 'one-or-many',
  '}o': 'zero-or-many',
};
const RIGHT_SYMBOL: Record<string, ErCardinality> = {
  '||': 'one',
  'o|': 'zero-or-one',
  '|{': 'one-or-many',
  'o{': 'zero-or-many',
};

function cardinalityWord(word: string): ErCardinality {
  const w = word.toLowerCase();
  if (w === 'only one' || w === '1') return 'one';
  if (w === 'zero or one' || w === 'one or zero') return 'zero-or-one';
  if (w === 'one or more' || w === 'one or many' || w === 'many(1)' || w === '1+') return 'one-or-many';
  return 'zero-or-many';
}

function text(tok: IToken): string {
  return tok.tokenType === StringLiteral ? tok.image.slice(1, -1) : tok.image;
}

// ---------------------------------------------------------------- parser

/**
 * Statement-level ER grammar. Holds no domain state: every rule returns its
 * result, so the single instance can be reused by concurrent parses.
 */
class ErGrammar extends EmbeddedActionsParser {
  constructor() {
    super(allTokens, { recoveryEnabled: false });
    this.performSelfAnalysis();
  }

  public entityRef = this.RULE('entityRef', (): EntityRef => {
    const tok = this.OR([
      { ALT: () => this.CONSUME(Identifier) },
      { ALT: () => this.CONSUME(StringLiteral) },
    ]);
    let alias: string | undefined;
    this.OPTION(() => {
      this.CONSUME(LBracket);
      const a = this.OR2([
        { ALT: () => this.CONSUME2(Identifier) },
        { ALT: () => this.CONSUME2(StringLiteral) },
      ]);
      this.CONSUME(RBracket);
      alias = text(a);
    });
    const classes: string[] = [];
    this.MANY(() => {
      classes.push(this.CONSUME(ClassShort).image.slice(3));
    });
    return { name: text(tok), alias, classes };
  });

  /** `A ||--o{ B : label` or `A only one to zero or more B : label`. */
  public relationship = this.RULE('relationship', (): RelationshipStatement => {
    const from = this.SUBRULE(this.entityRef);
    let fromCardinality: ErCardinality = 'one';
    let toCardinality: ErCardinality = 'one';
    let identifying = true;
    this.OR([
      {
        ALT: () => {
          const sym = this.CONSUME(RelSymbol).image;
          this.ACTION(() => {
            identifying = sym.includes('--');
            const [l, r] = sym.split(identifying ? '--' : '..');
            fromCardinality = LEFT_SYMBOL[l];
            toCardinality = RIGHT_SYMBOL[r];
          });
        },
      },
      {
        ALT: () => {
          const l = this.CONSUME(CardWord).image;
          const rel = this.CONSUME(RelWord).image;
          const r = this.CONSUME2(CardWord).image;
          this.ACTION(() => {
            fromCardinality = cardinalityWord(l);
            toCardinality = cardinalityWord(r);
            identifying = !/^optionally/i.test(rel);
          });
        },
      },
    ]);
    const to = this.SUBRULE2(this.entityRef);
    let label: string | undefined;
    this.OPTION(() => {
      this.CONSUME(Colon);
      const parts: string[] = [];
      this.AT_LEAST_ONE(() => {
        const t = this.OR3([
          { ALT: () => this.CONSUME3(StringLiteral) },
          { ALT: () => this.CONSUME3(Identifier) },
          { ALT: () => this.CONSUME(Key) },
          { ALT: () => this.CONSUME3(CardWord) },
          { ALT: () => this.CONSUME2(RelWord) },
        ]);
        parts.push(text(t));
      });
      label = parts.join(' ');
    });
    return { from, to, fromCardinality, toCardinality, identifying, label };
  });

  /** `type name PK, FK "comment"` — one attribute line inside an entity block. */
  public attribute = this.RULE('attribute', (): ErAttribute => {
    const type = this.CONSUME(Identifier).image;
    // Words that are keywords elsewhere (`to`, `PK`, `1`) are valid attribute names.
    const name = this.OR([
      { ALT: () => this.CONSUME2(Identifier) },
      { ALT: () => this.CONSUME(Key) },
      { ALT: () => this.CONSUME(RelWord) },
      { ALT: () => this.CONSUME(CardWord) },
    ]).image;
    const keys: ErAttributeKey[] = [];
    this.OPTION(() => {
      keys.push(this.CONSUME2(Key).image.toUpperCase() as ErAttributeKey);
      // `PK, FK` (Mermaid) and also `PK FK` (lenient extension).
      this.MANY(() => {
        this.OPTION3(() => this.CONSUME(Comma));
        keys.push(this.CONSUME3(Key).image.toUpperCase() as ErAttributeKey);
      });
    });
    let comment: string | undefined;
    this.OPTION2(() => {
      comment = text(this.CONSUME(StringLiteral));
    });
    return { type, name, keys, comment };
  });
}

export const erGrammar = new ErGrammar();
export const erTokens = { RelSymbol, CardWord };
