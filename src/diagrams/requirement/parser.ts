import type { ParseContext } from '../../core/diagram';
import { splitStatements, type Statement } from '../../core/syntax/statements';
import { parseStyleDeclarations, type StyleDeclarations } from '../../core/syntax/style';
import { decodeEntities, unquote } from '../../core/syntax/text';
import { normalizeDirection, type Diagnostic, type Direction } from '../../core/types';
import type {
  Requirement,
  RequirementElement,
  RequirementKind,
  RequirementModel,
  RequirementRelation,
  RequirementRelationType,
} from './model';

const KINDS: readonly RequirementKind[] = [
  'requirement',
  'functionalRequirement',
  'interfaceRequirement',
  'performanceRequirement',
  'physicalRequirement',
  'designConstraint',
];
const REL_TYPES = 'contains|copies|derives|satisfies|verifies|refines|traces';

/** `"quoted name"` or a bare name. */
const NAME = String.raw`(?:"[^"]+"|[\p{L}\p{N}_.\-]+)`;
const BLOCK = new RegExp(String.raw`^(${KINDS.join('|')}|element)\s+(${NAME})((?:\s*:::[\p{L}\p{N}_-]+)*)\s*(\{[\s\S]*\})?$`, 'u');
const FORWARD = new RegExp(String.raw`^(${NAME})\s*-\s*(${REL_TYPES})\s*->\s*(${NAME})$`, 'u');
const BACKWARD = new RegExp(String.raw`^(${NAME})\s*<-\s*(${REL_TYPES})\s*-\s*(${NAME})$`, 'u');

export function parseRequirementDiagram(body: string, ctx: ParseContext): RequirementModel {
  const { diagnostics } = ctx;
  const requirements = new Map<string, Requirement>();
  const elements = new Map<string, RequirementElement>();
  const relations: RequirementRelation[] = [];
  const classDefs = new Map<string, StyleDeclarations>();
  const pendingClasses: Array<[string, string]> = [];
  const pendingStyles: Array<[string, StyleDeclarations]> = [];
  let direction: Direction = 'TB';

  const name = (raw: string, st: Statement) => {
    const quoted = raw.startsWith('"');
    const n = unquote(raw);
    // Mermaid only accepts ASCII names unless they are quoted.
    if (!quoted && /[^\x20-\x7e]/.test(n)) {
      diagnostics.push({
        severity: 'warning',
        code: 'requirement.unquoted-name',
        message: `Name \`${n}\` contains non-ASCII characters; standard Mermaid needs it quoted: \`"${n}"\`.`,
        line: st.line,
      });
    }
    return n;
  };

  for (const st of splitStatements(body, { multilineOpeners: ['{'] })) {
    const t = st.text;
    if (st.line === ctx.header.line && t.startsWith(ctx.header.keyword)) continue;
    let m: RegExpExecArray | null;

    if ((m = /^direction\s+(\S+)$/.exec(t))) {
      const d = normalizeDirection(m[1]);
      if (d) direction = d;
      else warn(diagnostics, st, 'requirement.invalid-direction', `Unknown direction \`${m[1]}\`.`);
      continue;
    }
    if ((m = BLOCK.exec(t))) {
      const [, kind, rawName, classes, block] = m;
      const n = name(rawName, st);
      const fields = parseFields(block, st, diagnostics);
      if (kind === 'element') {
        elements.set(n, {
          name: n,
          type: fields.type,
          docRef: fields.docref,
          classes: [],
          line: st.line,
        });
      } else {
        requirements.set(n, {
          name: n,
          kind: kind as RequirementKind,
          reqId: fields.id,
          text: fields.text,
          risk: fields.risk,
          verifyMethod: fields.verifymethod,
          classes: [],
          line: st.line,
        });
      }
      for (const c of classes.split(':::').map((s) => s.trim()).filter(Boolean)) pendingClasses.push([n, c]);
      continue;
    }
    if ((m = FORWARD.exec(t)) || (m = BACKWARD.exec(t))) {
      const forward = t.includes('->');
      const [a, type, b] = [name(m[1], st), m[2] as RequirementRelationType, name(m[3], st)];
      // `a - type -> b` is a→b; `a <- type - b` is b→a.
      const [source, target] = forward ? [a, b] : [b, a];
      relations.push({ id: `${source}-${type}-${target}#${relations.length}`, source, target, type, line: st.line });
      continue;
    }
    if ((m = /^classDef\s+(\S+)\s+(.+)$/.exec(t))) {
      const decl = parseStyleDeclarations(m[2]);
      for (const n of m[1].split(',')) classDefs.set(n.trim(), { ...classDefs.get(n.trim()), ...decl });
      continue;
    }
    if ((m = /^class\s+(.+?)\s+(\S+)$/.exec(t))) {
      for (const n of m[1].split(',').map((s) => unquote(s)).filter(Boolean)) pendingClasses.push([n, m[2]]);
      continue;
    }
    if ((m = /^style\s+(.+?)\s+(\S*:.+)$/.exec(t))) {
      const decl = parseStyleDeclarations(m[2]);
      for (const n of m[1].split(',').map((s) => unquote(s)).filter(Boolean)) pendingStyles.push([n, decl]);
      continue;
    }
    if ((m = new RegExp(String.raw`^(${NAME}):::([\p{L}\p{N}_-]+)$`, 'u').exec(t))) {
      pendingClasses.push([unquote(m[1]), m[2]]);
      continue;
    }
    if (/^(accTitle|accDescr)\b/.test(t)) continue;
    warn(diagnostics, st, 'requirement.syntax', `Cannot parse \`${t.split('\n')[0].slice(0, 60)}\`; statement skipped.`);
  }

  // Relations to undeclared names are reported by sanitizeGraph (graph.dangling-edge).
  const target = (n: string) => requirements.get(n) ?? elements.get(n);
  for (const [n, c] of pendingClasses) {
    const x = target(n);
    if (x && !x.classes.includes(c)) x.classes.push(c);
  }
  for (const [n, decl] of pendingStyles) {
    const x = target(n);
    if (x) x.style = { ...x.style, ...decl };
  }

  return {
    direction,
    requirements: [...requirements.values()],
    elements: [...elements.values()],
    relations,
    classDefs,
  };
}

const FIELDS = new Set(['id', 'text', 'risk', 'verifymethod', 'type', 'docref']);

function parseFields(block: string | undefined, st: Statement, diagnostics: Diagnostic[]): Record<string, string> {
  const out: Record<string, string> = {};
  if (!block) return out;
  const lines = block.slice(1, -1).split('\n');
  const offset = st.text.slice(0, st.text.indexOf('{')).split('\n').length - 1;
  lines.forEach((raw, i) => {
    const t = raw.trim();
    if (!t) return;
    const m = /^([A-Za-z]+)\s*:\s*(.*)$/.exec(t);
    const key = m?.[1].toLowerCase();
    if (!m || !key || !FIELDS.has(key)) {
      diagnostics.push({
        severity: 'warning',
        code: 'requirement.field',
        message: `Unknown field \`${t}\` (expected id, text, risk, verifymethod, type or docref).`,
        line: st.line + offset + i,
      });
      return;
    }
    const rawValue = m[2].trim();
    if (!rawValue.startsWith('"') && /[^\x20-\x7e]/.test(rawValue)) {
      diagnostics.push({
        severity: 'warning',
        code: 'requirement.unquoted-text',
        message: `Value \`${rawValue}\` contains non-ASCII characters; standard Mermaid needs it quoted.`,
        line: st.line + offset + i,
      });
    }
    let value = decodeEntities(unquote(rawValue));
    // Mermaid normalises the enum fields: `high` → `High`, `test` → `Test`.
    if (key === 'risk' || key === 'verifymethod') value = value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();
    out[key] = value;
  });
  return out;
}

function warn(diagnostics: Diagnostic[], st: Statement, code: string, message: string) {
  diagnostics.push({ severity: 'warning', code, message, line: st.line, column: st.column });
}
