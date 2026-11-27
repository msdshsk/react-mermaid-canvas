import type { ParseContext } from '../../core/diagram';
import { decodeEntities } from '../../core/syntax/text';
import type { Diagnostic } from '../../core/types';
import type { ArchEdge, ArchGroup, ArchJunction, ArchModel, ArchService, ArchSide } from './model';

const ID = String.raw`[\p{L}\p{N}_-]+`;
/** `id(icon)[Title] in parent` — icon and title optional. */
const DECL = new RegExp(String.raw`^(group|service)\s+(${ID})\s*(?:\(([^)]*)\))?\s*(?:\[([^\]]*)\])?\s*(?:in\s+(${ID}))?$`, 'u');
const JUNCTION = new RegExp(String.raw`^junction\s+(${ID})\s*(?:in\s+(${ID}))?$`, 'u');
/** `a{group}:R <-[label]-> L:b{group}` */
const EDGE = new RegExp(
  String.raw`^(${ID})(\{group\})?\s*:\s*([LRTB])\s*(<?)-(?:\[([^\]]*)\]-|-)(>?)\s*([LRTB])\s*:\s*(${ID})(\{group\})?$`,
  'u',
);

export function parseArchitecture(body: string, ctx: ParseContext): ArchModel {
  const { diagnostics } = ctx;
  const services: ArchService[] = [];
  const junctions: ArchJunction[] = [];
  const groups: ArchGroup[] = [];
  const edges: ArchEdge[] = [];

  body.split('\n').forEach((raw, i) => {
    const lineNo = i + 1;
    const t = raw.trim();
    if (!t || (lineNo === ctx.header.line && t.startsWith(ctx.header.keyword))) return;
    if (/^(accTitle|accDescr|title)\b/.test(t)) return;
    let m: RegExpExecArray | null;

    if ((m = DECL.exec(t))) {
      const [, kind, id, icon, title, parent] = m;
      const decoded = title !== undefined ? decodeEntities(title.replace(/^"|"$/g, '')) : undefined;
      if (kind === 'group') groups.push({ id, icon: icon || undefined, title: decoded, parent, line: lineNo });
      else services.push({ id, icon: icon || undefined, title: decoded, group: parent, line: lineNo });
      return;
    }
    if ((m = JUNCTION.exec(t))) {
      junctions.push({ id: m[1], group: m[2], line: lineNo });
      return;
    }
    if ((m = EDGE.exec(t))) {
      const [, a, aGroup, aSide, leftArrow, label, rightArrow, bSide, b, bGroup] = m;
      edges.push({
        id: `${a}:${aSide}-${bSide}:${b}#${edges.length}`,
        source: a,
        sourceSide: aSide as ArchSide,
        sourceArrow: leftArrow === '<',
        sourceGroup: aGroup !== undefined,
        target: b,
        targetSide: bSide as ArchSide,
        targetArrow: rightArrow === '>',
        targetGroup: bGroup !== undefined,
        label: label ? decodeEntities(label.replace(/^"|"$/g, '')) : undefined,
        line: lineNo,
      });
      return;
    }
    warn(diagnostics, lineNo, 'architecture.syntax', `Cannot parse \`${t.slice(0, 60)}\`; line skipped.`);
  });

  const known = new Set([...services.map((s) => s.id), ...junctions.map((j) => j.id)]);
  const groupIds = new Set(groups.map((g) => g.id));
  for (const x of [...services, ...junctions]) {
    if ('group' in x && x.group && !groupIds.has(x.group)) {
      warn(diagnostics, x.line, 'architecture.unknown-group', `\`in ${x.group}\`: no such group.`);
      x.group = undefined;
    }
  }
  for (const g of groups) {
    if (g.parent && !groupIds.has(g.parent)) {
      warn(diagnostics, g.line, 'architecture.unknown-group', `\`in ${g.parent}\`: no such group.`);
      g.parent = undefined;
    }
  }
  for (const e of edges) {
    for (const end of [e.source, e.target]) {
      if (!known.has(end)) warn(diagnostics, e.line, 'architecture.unknown-node', `\`${end}\` is not a declared service or junction.`);
    }
  }

  return { services, junctions, groups, edges };
}

function warn(diagnostics: Diagnostic[], line: number, code: string, message: string) {
  diagnostics.push({ severity: 'warning', code, message, line });
}
