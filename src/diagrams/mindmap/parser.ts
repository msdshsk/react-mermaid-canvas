import type { ParseContext } from '../../core/diagram';
import { normalizeLabel } from '../../core/syntax/text';
import type { MindmapModel, MindmapNode, MindmapShape } from './model';

/** Opener → closer → shape, longest openers first (Mermaid mindmap syntax). */
const SHAPES: ReadonlyArray<readonly [string, string, MindmapShape]> = [
  ['((', '))', 'circle'],
  ['))', '((', 'bang'],
  ['{{', '}}', 'hexagon'],
  ['(', ')', 'rounded'],
  [')', '(', 'cloud'],
  ['[', ']', 'rect'],
];

export function parseNodeText(raw: string): { nodeId: string; text: string; markdown: boolean; shape: MindmapShape } {
  const t = raw.trim();
  for (const [open, close, shape] of SHAPES) {
    const idx = t.indexOf(open);
    if (idx < 0 || !t.endsWith(close) || t.length < idx + open.length + close.length) continue;
    // The opener must be the first bracket-like character.
    if (/[([{)]/.test(t.slice(0, idx))) continue;
    const label = normalizeLabel(t.slice(idx + open.length, t.length - close.length));
    const nodeId = t.slice(0, idx).trim() || label.text;
    return { nodeId, text: label.text, markdown: label.markdown, shape };
  }
  // Without brackets Mermaid shows the text as written (no quote/markdown handling).
  return { nodeId: t, text: t, markdown: false, shape: 'default' };
}

/**
 * Indentation defines the tree: a node's parent is the nearest previous node
 * with a smaller indent. `::icon(...)` and `:::classes` lines decorate the
 * previous node.
 */
export function parseMindmap(body: string, ctx: ParseContext): MindmapModel {
  const { diagnostics } = ctx;
  const nodes: MindmapNode[] = [];
  const stack: Array<{ indent: number; node: MindmapNode }> = [];
  const idCount = new Map<string, number>();
  let topLevel = 0;

  body.split('\n').forEach((raw, i) => {
    const lineNo = i + 1;
    if (!raw.trim() || (lineNo === ctx.header.line && raw.trim().startsWith(ctx.header.keyword))) return;
    const indent = raw.length - raw.trimStart().length;
    const t = raw.trim();
    const last = nodes[nodes.length - 1];

    let m: RegExpExecArray | null;
    if ((m = /^::icon\((.*)\)$/.exec(t))) {
      if (last) last.icon = m[1].trim();
      return;
    }
    if ((m = /^:::(.*)$/.exec(t))) {
      if (last) last.classes.push(...m[1].trim().split(/\s+/).filter(Boolean));
      return;
    }

    while (stack.length > 0 && stack[stack.length - 1].indent >= indent) stack.pop();
    const parent = stack[stack.length - 1]?.node;
    if (!parent && nodes.length > 0) {
      diagnostics.push({
        severity: 'warning',
        code: 'mindmap.multiple-roots',
        message: `\`${t}\` is not indented under the root; attached to the root.`,
        line: lineNo,
      });
    }
    const attachTo = parent ?? nodes[0];
    const parsed = parseNodeText(t);
    const n = (idCount.get(parsed.nodeId) ?? 0) + 1;
    idCount.set(parsed.nodeId, n);
    const depth = attachTo ? attachTo.depth + 1 : 0;
    const node: MindmapNode = {
      id: n === 1 ? parsed.nodeId : `${parsed.nodeId}#${n}`,
      nodeId: parsed.nodeId,
      text: parsed.text,
      markdown: parsed.markdown,
      shape: parsed.shape,
      classes: [],
      parent: attachTo?.id,
      depth,
      branch: depth === 0 ? -1 : depth === 1 ? topLevel++ : attachTo!.branch,
      line: lineNo,
    };
    nodes.push(node);
    stack.push({ indent, node });
  });

  return { nodes };
}
