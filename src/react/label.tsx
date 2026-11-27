import { Fragment, type ReactNode } from 'react';

/**
 * Render a label. Newlines become line breaks (via `white-space: pre-line` on
 * the container); markdown strings get **bold** and *italic* / _italic_.
 */
export function renderLabel(text: string, markdown: boolean): ReactNode {
  if (!markdown) return text;
  const parts: ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|\*(.+?)\*|_(.+?)_/g;
  let last = 0;
  let key = 0;
  for (const m of text.matchAll(re)) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    if (m[1] !== undefined) parts.push(<strong key={key++}>{m[1]}</strong>);
    else parts.push(<em key={key++}>{m[2] ?? m[3]}</em>);
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <Fragment>{parts}</Fragment>;
}
