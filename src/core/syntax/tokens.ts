import { createToken, type IToken, type TokenType } from 'chevrotain';
import type { Statement } from './statements';

/**
 * Source position of a parse error inside a statement. Chevrotain reports a
 * missing token at the end of input with an EOF token whose position is NaN;
 * that case points just after the last real token instead.
 */
export function errorPosition(
  st: Statement,
  token: IToken | undefined,
  tokens: readonly IToken[],
): { line: number; column: number; atEnd: boolean } {
  let line = token?.startLine;
  let column = token?.startColumn;
  let atEnd = false;
  if (line === undefined || column === undefined || Number.isNaN(line) || Number.isNaN(column)) {
    atEnd = true;
    const last = tokens[tokens.length - 1];
    line = last?.endLine ?? 1;
    column = last?.endColumn !== undefined ? last.endColumn + 1 : 1;
    if (Number.isNaN(line) || Number.isNaN(column)) {
      line = 1;
      column = 1;
    }
  }
  // Token positions are relative to the statement text; the first line of a
  // statement starts at `st.column` in the source.
  return {
    line: st.line + line - 1,
    column: line === 1 ? st.column + column - 1 : column,
    atEnd,
  };
}

/**
 * Chevrotain token backed by a sticky regular expression. Chevrotain cannot
 * analyse Unicode property escapes (`\p{L}`), so identifiers that must accept
 * Japanese and other scripts are matched through a custom pattern instead.
 */
export function regexToken(
  name: string,
  regex: RegExp,
  extra: { longer_alt?: TokenType; categories?: TokenType[]; group?: string } = {},
): TokenType {
  const flags = regex.flags.includes('y') ? regex.flags : `${regex.flags}y`;
  const sticky = new RegExp(regex.source, flags);
  return createToken({
    name,
    pattern: {
      exec: (text: string, offset: number) => {
        sticky.lastIndex = offset;
        return sticky.exec(text);
      },
    },
    line_breaks: false,
    ...extra,
  });
}

/** Letters, digits and `_` in any script. */
export const WORD_CHAR = String.raw`[\p{L}\p{N}_]`;
