import { createToken, type TokenType } from 'chevrotain';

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
