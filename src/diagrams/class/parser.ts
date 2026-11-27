import type { ParseContext } from '../../core/diagram';
import { splitStatements, type Statement } from '../../core/syntax/statements';
import { parseStyleDeclarations, type StyleDeclarations } from '../../core/syntax/style';
import { decodeEntities, unquote } from '../../core/syntax/text';
import { normalizeDirection, type Diagnostic, type Direction } from '../../core/types';
import type {
  ClassAttribute,
  ClassDef,
  ClassMethod,
  ClassModel,
  ClassNamespace,
  ClassNote,
  ClassRelation,
  Classifier,
  RelationHead,
  Visibility,
} from './model';

/** Class name: `` `any text` `` or letters/digits/_/- in any script. */
// Plain string: String.raw would keep `\`` escapes, which are invalid with the `u` flag.
const NAME = '(?:`[^`]+`|[\\p{L}\\p{N}_-]+)';
const GENERIC = String.raw`(?:~([^~]+)~)?`;
const REL = String.raw`(<\||\*|o|<|\(\))?(--|\.\.)(\|>|\*|o|>|\(\))?`;

const RELATION = new RegExp(
  String.raw`^(${NAME})${GENERIC}\s*(?:"([^"]*)"\s*)?${REL}\s*(?:"([^"]*)"\s*)?(${NAME})${GENERIC}\s*(?::\s*(.*))?$`,
  'u',
);
const CLASS_DECL = new RegExp(
  String.raw`^class\s+(${NAME})${GENERIC}(?:\s*\[\s*"([^"]*)"\s*\])?((?:\s*:::[\p{L}\p{N}_-]+)*)\s*(\{[\s\S]*\})?$`,
  'u',
);
const ANNOTATION = new RegExp(String.raw`^<<(.+?)>>\s*(${NAME})$`, 'u');
const MEMBER = new RegExp(String.raw`^(${NAME})\s*:\s*(.+)$`, 'u');
const NAMESPACE = new RegExp(String.raw`^namespace\s+(${NAME})\s*(\{[\s\S]*\})$`, 'u');

const LEFT_HEAD: Record<string, RelationHead> = {
  '<|': 'extension',
  '*': 'composition',
  o: 'aggregation',
  '<': 'dependency',
  '()': 'lollipop',
};
const RIGHT_HEAD: Record<string, RelationHead> = {
  '|>': 'extension',
  '*': 'composition',
  o: 'aggregation',
  '>': 'dependency',
  '()': 'lollipop',
};

export function parseClassDiagram(body: string, ctx: ParseContext): ClassModel {
  const { diagnostics } = ctx;
  const classes = new Map<string, ClassDef>();
  const relations: ClassRelation[] = [];
  const interfaces: ClassModel['interfaces'] = [];
  const notes: ClassNote[] = [];
  const namespaces: ClassNamespace[] = [];
  const classDefs = new Map<string, StyleDeclarations>();
  let direction: Direction = 'TB';
  let clickReported = false;

  const ensure = (rawName: string, line: number, namespace?: string): ClassDef => {
    const id = className(rawName);
    let c = classes.get(id);
    if (!c) {
      c = { id, label: id, annotations: [], attributes: [], methods: [], classes: [], line };
      classes.set(id, c);
    }
    if (namespace && !c.namespace) c.namespace = namespace;
    return c;
  };

  const addMember = (c: ClassDef, text: string, st: Statement) => {
    const t = text.trim();
    if (!t) return;
    const ann = /^<<(.+)>>$/.exec(t);
    if (ann) {
      c.annotations.push(ann[1].trim());
      return;
    }
    const member = parseMember(t);
    if (!member) {
      warn(diagnostics, st, 'class.member', `Cannot read member \`${t}\`.`);
      return;
    }
    if ('name' in member) c.methods.push(member);
    else c.attributes.push(member);
  };

  const run = (statements: Statement[], namespace: string | undefined) => {
    for (const st of statements) {
      const t = st.text;
      if (namespace === undefined && st.line === ctx.header.line && t.startsWith(ctx.header.keyword)) continue;
      let m: RegExpExecArray | null;

      if ((m = /^direction\s+(\S+)$/.exec(t))) {
        const d = normalizeDirection(m[1]);
        if (d) direction = d;
        else warn(diagnostics, st, 'class.invalid-direction', `Unknown direction \`${m[1]}\`.`);
        continue;
      }
      if ((m = NAMESPACE.exec(t))) {
        const name = className(m[1]);
        if (!namespaces.some((n) => n.name === name)) namespaces.push({ name, parent: namespace });
        run(innerStatements(st, m[2]), name);
        continue;
      }
      if ((m = CLASS_DECL.exec(t))) {
        const c = ensure(m[1], st.line, namespace);
        if (m[2]) c.generic = m[2];
        if (m[3] !== undefined) c.label = decodeEntities(m[3]);
        for (const cls of (m[4] ?? '').split(':::').map((s) => s.trim()).filter(Boolean)) {
          if (!c.classes.includes(cls)) c.classes.push(cls);
        }
        if (m[5]) {
          const inner = m[5].slice(1, -1);
          const offset = t.slice(0, t.indexOf('{') + 1).split('\n').length - 1;
          inner.split('\n').forEach((line, i) => {
            addMember(c, line, { text: line.trim(), line: st.line + offset + i, column: 1 });
          });
        }
        continue;
      }
      if ((m = ANNOTATION.exec(t))) {
        ensure(m[2], st.line, namespace).annotations.push(m[1].trim());
        continue;
      }
      if ((m = /^note\s+for\s+(\S+)\s+"([\s\S]*)"$/u.exec(t))) {
        const target = className(m[1]);
        ensure(target, st.line, namespace);
        notes.push({ id: `note${notes.length}`, text: noteText(m[2]), for: target });
        continue;
      }
      if ((m = /^note\s+"([\s\S]*)"$/u.exec(t))) {
        notes.push({ id: `note${notes.length}`, text: noteText(m[1]) });
        continue;
      }
      if ((m = /^cssClass\s+"([^"]*)"\s+(\S+)$/.exec(t))) {
        for (const id of m[1].split(',').map((s) => s.trim()).filter(Boolean)) {
          const c = ensure(id, st.line);
          if (!c.classes.includes(m[2])) c.classes.push(m[2]);
        }
        continue;
      }
      if ((m = /^classDef\s+(\S+)\s+(.+)$/s.exec(t))) {
        const decl = parseStyleDeclarations(m[2]);
        for (const name of m[1].split(',')) classDefs.set(name.trim(), { ...classDefs.get(name.trim()), ...decl });
        continue;
      }
      if ((m = new RegExp(String.raw`^style\s+(${NAME})\s+(.+)$`, 'su').exec(t))) {
        const c = ensure(m[1], st.line);
        c.style = { ...c.style, ...parseStyleDeclarations(m[2]) };
        continue;
      }
      if (/^(click|callback|link)\s/.test(t)) {
        if (!clickReported) {
          diagnostics.push({
            severity: 'info',
            code: 'class.click-ignored',
            message: '`click` / `link` / `callback` are ignored on the canvas; use `onNodeClick` (and `%% @meta`).',
            line: st.line,
          });
          clickReported = true;
        }
        continue;
      }
      if (/^(accTitle|accDescr)\b/.test(t)) continue;

      if ((m = RELATION.exec(t))) {
        const [, a, aGeneric, cardA, leftHead, lineType, rightHead, cardB, b, bGeneric, label] = m;
        const fromHead = leftHead ? LEFT_HEAD[leftHead] : 'none';
        const toHead = rightHead ? RIGHT_HEAD[rightHead] : 'none';
        const counter = relations.length + 1;
        let from = className(a);
        let to = className(b);
        // Lollipop: the name on the `()` side is an interface, not a class.
        if (toHead === 'lollipop') {
          to = `interface${interfaces.length}`;
          interfaces.push({ id: to, label: className(b) });
          ensure(a, st.line, namespace);
        } else if (fromHead === 'lollipop') {
          from = `interface${interfaces.length}`;
          interfaces.push({ id: from, label: className(a) });
          ensure(b, st.line, namespace);
        } else {
          const ca = ensure(a, st.line, namespace);
          const cb = ensure(b, st.line, namespace);
          if (aGeneric) ca.generic = aGeneric;
          if (bGeneric) cb.generic = bGeneric;
        }
        relations.push({
          id: `id_${from}_${to}_${counter}`,
          from,
          to,
          fromHead: fromHead === 'lollipop' ? 'none' : fromHead,
          toHead: toHead === 'lollipop' ? 'none' : toHead,
          line: lineType === '..' ? 'dashed' : 'solid',
          label: label?.trim() ? decodeEntities(unquote(label.trim())) : undefined,
          fromCardinality: cardA,
          toCardinality: cardB,
          lineNumber: st.line,
        });
        continue;
      }
      if ((m = MEMBER.exec(t))) {
        addMember(ensure(m[1], st.line, namespace), m[2], st);
        continue;
      }
      if (new RegExp(String.raw`^${NAME}$`, 'u').test(t)) {
        ensure(t, st.line, namespace);
        continue;
      }
      warn(diagnostics, st, 'class.syntax', `Cannot parse \`${firstLine(t)}\`; statement skipped.`);
    }
  };

  run(statements(body), undefined);
  return { direction, classes: [...classes.values()], relations, interfaces, notes, namespaces, classDefs };
}

function statements(body: string): Statement[] {
  return splitStatements(body, { multilineOpeners: ['{'] });
}

/** Statements inside a `{ ... }` block, with line numbers relative to the source. */
function innerStatements(st: Statement, block: string): Statement[] {
  const before = st.text.slice(0, st.text.indexOf(block));
  const offset = before.split('\n').length - 1;
  return statements(block.slice(1, -1)).map((s) => ({
    ...s,
    line: st.line + offset + s.line - 1,
  }));
}

function className(raw: string): string {
  const t = raw.trim();
  return t.startsWith('`') && t.endsWith('`') ? t.slice(1, -1) : t;
}

function noteText(raw: string): string {
  return decodeEntities(raw.replace(/\\n/g, '\n').replace(/<br\s*\/?>/gi, '\n'));
}

export function parseMember(text: string): ClassAttribute | ClassMethod | undefined {
  let t = text.trim();
  let visibility: Visibility | undefined;
  if ('+-#~'.includes(t[0]) && t.length > 1) {
    visibility = t[0] as Visibility;
    t = t.slice(1).trim();
  }
  const paren = t.indexOf('(');
  if (paren > 0) {
    const close = t.indexOf(')', paren);
    if (close < 0) return undefined;
    const name = t.slice(0, paren).trim();
    const parameters = t.slice(paren + 1, close).trim();
    let rest = t.slice(close + 1).trim();
    let classifier: Classifier | undefined;
    if (rest.startsWith('$') || rest.startsWith('*')) {
      classifier = rest[0] as Classifier;
      rest = rest.slice(1).trim();
    }
    if (rest.endsWith('$') || rest.endsWith('*')) {
      classifier = rest[rest.length - 1] as Classifier;
      rest = rest.slice(0, -1).trim();
    }
    return { visibility, name, parameters, returnType: rest || undefined, classifier };
  }
  let classifier: Classifier | undefined;
  if (t.endsWith('$') || t.endsWith('*')) {
    classifier = t[t.length - 1] as Classifier;
    t = t.slice(0, -1).trim();
  }
  if (!t) return undefined;
  return { visibility, text: t, classifier };
}

function warn(diagnostics: Diagnostic[], st: Statement, code: string, message: string) {
  diagnostics.push({ severity: 'warning', code, message, line: st.line, column: st.column });
}

function firstLine(s: string): string {
  const l = s.split('\n')[0];
  return l.length > 60 ? `${l.slice(0, 57)}...` : l;
}
