import type { ParseContext } from '../../core/diagram';
import { parseStyleDeclarations, type StyleDeclarations } from '../../core/syntax/style';
import { decodeEntities, unquote } from '../../core/syntax/text';
import { normalizeDirection, type Diagnostic, type Direction } from '../../core/types';
import type { StateKind, StateModel, StateNode, StateNoteLink, StateTransition } from './model';

const ID = String.raw`[\p{L}\p{N}_.-]+`;
/** A state reference in a transition: `[*]`, or an id with optional `:::cls`. */
const REF = String.raw`(\[\*\]|${ID})((?::::[\p{L}\p{N}_-]+)*)`;
const TRANSITION = new RegExp(String.raw`^${REF}\s*-->\s*${REF}\s*(?::\s*(.*))?$`, 'u');

interface Scope {
  /** Composite id, or undefined at the root. */
  composite?: string;
  /** Group nodes are created in (composite, or its current region). */
  group?: string;
  regions: number;
}

/**
 * Line-based recursive parser: composite blocks `state X { … }` nest, notes
 * can span lines (`note left of X` … `end note`).
 */
export function parseStateDiagram(body: string, ctx: ParseContext): StateModel {
  const { diagnostics } = ctx;
  const lines = body.split('\n');
  const states = new Map<string, StateNode>();
  const aliases = new Map<string, string>();
  const descriptions = new Map<string, string[]>();
  const transitions: StateTransition[] = [];
  const noteLinks: StateNoteLink[] = [];
  const classDefs = new Map<string, StyleDeclarations>();
  const pendingClasses: Array<[string, string]> = [];
  const pendingStyles: Array<[string, StyleDeclarations]> = [];
  let direction: Direction = 'TB';
  let noteCount = 0;

  const ensure = (id: string, line: number, scope: Scope, kind: StateKind = 'state'): StateNode => {
    let s = states.get(id);
    if (!s) {
      s = { id, kind, label: id, descriptions: [], parent: scope.group, classes: [], line };
      states.set(id, s);
      return s;
    }
    if (kind !== 'state') s.kind = kind;
    // A state mentioned inside a composite block belongs to it (Mermaid).
    if (s.parent === undefined && scope.group !== undefined && id !== scope.composite) s.parent = scope.group;
    return s;
  };

  const resolveRef = (raw: string, role: 'source' | 'target', line: number, scope: Scope): string => {
    if (raw === '[*]') {
      const base = scope.group ?? 'root';
      const id = `${base}_${role === 'source' ? 'start' : 'end'}`;
      ensure(id, line, scope, role === 'source' ? 'start' : 'end');
      return id;
    }
    ensure(raw, line, scope);
    return raw;
  };

  /** Mermaid's state lexer rejects non-ASCII ids / class names in these statements (`A:::cls` is fine). */
  const nonAscii = (text: string, line: number, keyword: string) => {
    if (/[^\x20-\x7e]/.test(text)) {
      diagnostics.push({
        severity: 'warning',
        code: 'state.non-ascii-statement',
        message: `Standard Mermaid rejects non-ASCII names in \`${keyword}\`; use ASCII names, or \`State:::class\` on a transition.`,
        line,
      });
    }
  };

  const addClasses = (id: string, raw: string) => {
    for (const c of raw.split(':::').map((s) => s.trim()).filter(Boolean)) pendingClasses.push([id, c]);
  };

  const parseBlock = (start: number, scope: Scope): number => {
    for (let i = start; i < lines.length; i++) {
      const lineNo = i + 1;
      const t = lines[i].trim();
      if (!t) continue;
      if (lineNo === ctx.header.line && t.startsWith(ctx.header.keyword)) continue;
      let m: RegExpExecArray | null;

      if (t === '}') {
        if (scope.composite !== undefined) return i;
        warn(diagnostics, lineNo, 'state.unmatched-brace', '`}` without a matching `state … {`.');
        continue;
      }
      if (t === '--') {
        if (scope.composite === undefined) {
          warn(diagnostics, lineNo, 'state.concurrency-at-root', '`--` is only valid inside a composite state.');
          continue;
        }
        if (scope.regions === 0) {
          // Move everything so far into the first region.
          const first = regionId(scope.composite, 0);
          states.set(first, regionNode(first, scope.composite, lineNo));
          for (const s of states.values()) if (s.parent === scope.composite && s.id !== first) s.parent = first;
          scope.regions = 1;
        }
        const next = regionId(scope.composite, scope.regions);
        states.set(next, regionNode(next, scope.composite, lineNo));
        scope.regions++;
        scope.group = next;
        continue;
      }
      const composite =
        new RegExp(String.raw`^state\s+"([^"]*)"\s+as\s+(${ID})\s*\{$`, 'u').exec(t) ??
        new RegExp(String.raw`^state\s+()(${ID})\s*\{$`, 'u').exec(t);
      if (composite) {
        const [, alias, id] = composite;
        ensure(id, lineNo, scope, 'composite');
        if (alias) aliases.set(id, decodeEntities(alias));
        const end = parseBlock(i + 1, { composite: id, group: id, regions: 0 });
        if (end >= lines.length) {
          warn(diagnostics, lineNo, 'state.unclosed-composite', `\`state ${id} {\` is not closed by \`}\`.`);
        }
        i = end;
        continue;
      }
      if ((m = new RegExp(String.raw`^state\s+"([^"]*)"\s+as\s+(${ID})((?::::[\p{L}\p{N}_-]+)*)$`, 'u').exec(t))) {
        ensure(m[2], lineNo, scope);
        aliases.set(m[2], decodeEntities(m[1]));
        addClasses(m[2], m[3]);
        continue;
      }
      if ((m = new RegExp(String.raw`^state\s+(${ID})\s*<<(fork|join|choice)>>$`, 'u').exec(t))) {
        ensure(m[1], lineNo, scope, m[2] as StateKind);
        continue;
      }
      // `A : description` (but not `A:::cls`).
      if ((m = new RegExp(String.raw`^(?:state\s+)?(${ID})\s*:(?!::)\s*(.+)$`, 'u').exec(t)) && !t.includes('-->')) {
        ensure(m[1], lineNo, scope);
        const list = descriptions.get(m[1]) ?? [];
        list.push(decodeEntities(m[2].trim()));
        descriptions.set(m[1], list);
        continue;
      }
      if ((m = new RegExp(String.raw`^note\s+(left|right)\s+of\s+(${ID})\s*(?::\s*(.*))?$`, 'u').exec(t))) {
        let text = m[3];
        if (text === undefined) {
          const body: string[] = [];
          let j = i + 1;
          for (; j < lines.length && lines[j].trim() !== 'end note'; j++) body.push(lines[j].trim());
          if (j >= lines.length) warn(diagnostics, lineNo, 'state.unclosed-note', '`note` is not closed by `end note`.');
          text = body.join('\n');
          i = j;
        }
        ensure(m[2], lineNo, scope);
        const id = `note-${noteCount++}`;
        states.set(id, {
          id,
          kind: 'note',
          label: decodeEntities(text.replace(/<br\s*\/?>/gi, '\n')),
          descriptions: [],
          parent: scope.group,
          classes: [],
          line: lineNo,
        });
        noteLinks.push({ note: id, state: m[2], position: m[1] as 'left' | 'right' });
        continue;
      }
      if ((m = /^direction\s+(\S+)$/.exec(t))) {
        const d = normalizeDirection(m[1]);
        if (!d) warn(diagnostics, lineNo, 'state.invalid-direction', `Unknown direction \`${m[1]}\`.`);
        else if (scope.composite !== undefined) states.get(scope.composite)!.direction = d;
        else direction = d;
        continue;
      }
      if ((m = /^classDef\s+(\S+)\s+(.+)$/.exec(t))) {
        const decl = parseStyleDeclarations(m[2]);
        nonAscii(m[1], lineNo, 'classDef');
        for (const name of m[1].split(',')) classDefs.set(name.trim(), { ...classDefs.get(name.trim()), ...decl });
        continue;
      }
      if ((m = /^class\s+(.+?)\s+(\S+)$/.exec(t))) {
        nonAscii(`${m[1]} ${m[2]}`, lineNo, 'class');
        for (const id of m[1].split(',').map((s) => unquote(s)).filter(Boolean)) pendingClasses.push([id, m[2]]);
        continue;
      }
      if ((m = new RegExp(String.raw`^style\s+(${ID}(?:\s*,\s*${ID})*)\s+(.+)$`, 'u').exec(t))) {
        nonAscii(m[1], lineNo, 'style');
        const decl = parseStyleDeclarations(m[2]);
        for (const id of m[1].split(',').map((s) => s.trim())) pendingStyles.push([id, decl]);
        continue;
      }
      if ((m = TRANSITION.exec(t))) {
        const source = resolveRef(m[1], 'source', lineNo, scope);
        const target = resolveRef(m[3], 'target', lineNo, scope);
        if (m[2]) addClasses(source, m[2]);
        if (m[4]) addClasses(target, m[4]);
        transitions.push({
          id: `edge${transitions.length}`,
          source,
          target,
          label: m[5]?.trim() ? decodeEntities(m[5].trim()) : undefined,
          line: lineNo,
        });
        continue;
      }
      if ((m = new RegExp(String.raw`^(?:state\s+)?(${ID})((?::::[\p{L}\p{N}_-]+)*)$`, 'u').exec(t))) {
        ensure(m[1], lineNo, scope);
        addClasses(m[1], m[2]);
        continue;
      }
      if (/^(hide empty description|scale\s|accTitle|accDescr)/.test(t)) continue;
      warn(diagnostics, lineNo, 'state.syntax', `Cannot parse \`${t.length > 60 ? `${t.slice(0, 57)}...` : t}\`; line skipped.`);
    }
    return lines.length;
  };

  parseBlock(0, { regions: 0 });

  // Title / descriptions (Mermaid: alias, else the first description becomes the title).
  for (const s of states.values()) {
    if (s.kind === 'note' || s.kind === 'region') continue;
    const desc = descriptions.get(s.id) ?? [];
    const alias = aliases.get(s.id);
    if (alias !== undefined) {
      s.label = alias;
      s.descriptions = desc;
    } else if (desc.length > 0) {
      s.label = desc[0];
      s.descriptions = desc.slice(1);
    }
  }
  for (const [id, c] of pendingClasses) {
    const s = states.get(id);
    if (s && !s.classes.includes(c)) s.classes.push(c);
  }
  for (const [id, decl] of pendingStyles) {
    const s = states.get(id);
    if (s) s.style = { ...s.style, ...decl };
  }

  return { direction, states: [...states.values()], transitions, noteLinks, classDefs };
}

function regionId(composite: string, index: number): string {
  return `${composite}_region${index}`;
}

function regionNode(id: string, parent: string, line: number): StateNode {
  return { id, kind: 'region', label: '', descriptions: [], parent, classes: [], line };
}

function warn(diagnostics: Diagnostic[], line: number, code: string, message: string) {
  diagnostics.push({ severity: 'warning', code, message, line });
}
