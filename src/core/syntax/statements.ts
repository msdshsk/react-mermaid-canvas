/**
 * Split a Mermaid body into statements so each one can be parsed — and fail —
 * on its own. A broken statement becomes a diagnostic; the rest still renders.
 */
export interface Statement {
  text: string;
  /** 1-based line / column of the first character of `text`. */
  line: number;
  column: number;
}

export interface SplitOptions {
  /** Treat `;` as a statement separator (flowchart). */
  semicolons?: boolean;
  /**
   * Openers of blocks that may span lines, e.g. `{` for ER entity blocks or
   * `@{` for flowchart shape properties. The block ends at the matching `}`.
   */
  multilineOpeners?: readonly string[];
  /** Veto an opener match at `index` (e.g. `{` inside ER's `o{` symbol). */
  isOpener?: (body: string, index: number) => boolean;
}

export function splitStatements(body: string, options: SplitOptions = {}): Statement[] {
  const { semicolons = false, multilineOpeners = [], isOpener } = options;
  const statements: Statement[] = [];
  let buf = '';
  let startLine = 1;
  let startCol = 1;
  let line = 1;
  let col = 1;
  let inQuote = false;
  let blockDepth = 0; // multi-line blocks
  let bracketDepth = 0; // single-line brackets, reset at newline

  const flush = () => {
    const trimmed = buf.trim();
    if (trimmed) {
      const lead = buf.length - buf.trimStart().length;
      // Recompute the start position past leading whitespace.
      let l = startLine;
      let c = startCol;
      for (let i = 0; i < lead; i++) {
        if (buf[i] === '\n') {
          l++;
          c = 1;
        } else c++;
      }
      statements.push({ text: trimmed, line: l, column: c });
    }
    buf = '';
    startLine = line;
    startCol = col;
  };

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];

    if (ch === '\n') {
      if (blockDepth > 0) {
        buf += ch;
        line++;
        col = 1;
        continue;
      }
      inQuote = false;
      bracketDepth = 0;
      line++;
      col = 1;
      flush();
      continue;
    }

    if (ch === '"') {
      inQuote = !inQuote;
    } else if (!inQuote) {
      const opener = multilineOpeners.find((o) => body.startsWith(o, i) && (!isOpener || isOpener(body, i)));
      if (opener) {
        blockDepth++;
        buf += opener;
        i += opener.length - 1;
        col += opener.length;
        continue;
      }
      if (ch === '}' && blockDepth > 0) blockDepth--;
      else if (ch === '[' || ch === '(' || ch === '{') bracketDepth++;
      else if ((ch === ']' || ch === ')' || ch === '}') && bracketDepth > 0) bracketDepth--;
      else if (ch === ';' && semicolons && blockDepth === 0 && bracketDepth === 0) {
        col++;
        flush();
        continue;
      }
    }
    buf += ch;
    col++;
  }
  flush();
  return statements;
}
