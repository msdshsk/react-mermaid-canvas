/**
 * Label text as written in Mermaid: plain, "quoted", or a markdown string
 * "`**bold** text`". HTML line breaks and `#…;` entity codes are decoded.
 */
export interface LabelText {
  text: string;
  markdown: boolean;
}

const NAMED_ENTITIES: Record<string, string> = {
  quot: '"',
  amp: '&',
  lt: '<',
  gt: '>',
  nbsp: ' ',
  apos: "'",
};

export function decodeEntities(s: string): string {
  return s.replace(/#(\w+);/g, (m, code: string) => {
    if (/^\d+$/.test(code)) return String.fromCodePoint(Number(code));
    return NAMED_ENTITIES[code] ?? m;
  });
}

export function normalizeLabel(raw: string): LabelText {
  let s = raw.trim();
  let markdown = false;
  if (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) s = s.slice(1, -1);
  if (s.length >= 2 && s.startsWith('`') && s.endsWith('`')) {
    s = s.slice(1, -1);
    markdown = true;
  }
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = decodeEntities(s);
  return { text: s, markdown };
}

/** Strip surrounding double quotes, if any. */
export function unquote(s: string): string {
  const t = s.trim();
  return t.length >= 2 && t.startsWith('"') && t.endsWith('"') ? t.slice(1, -1) : t;
}
