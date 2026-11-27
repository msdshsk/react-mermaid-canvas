import type { ParseContext } from '../../core/diagram';
import { parseLooseJson } from '../../core/preprocess';
import { splitStatements, type Statement } from '../../core/syntax/statements';
import { decodeEntities, unquote } from '../../core/syntax/text';
import type { Diagnostic } from '../../core/types';
import type {
  BlockKind,
  MessageHead,
  Participant,
  ParticipantKind,
  SequenceBox,
  SequenceEvent,
  SequenceModel,
} from './model';

/** Participant ids cannot contain these (Mermaid's ACTOR token). */
const ACTOR = String.raw`[^\s+<>:,;\-][^\s+<>:,;]*?`;
const ARROWS = ['<<-->>', '<<->>', '-->>', '->>', '--x', '-x', '--)', '-)', '-->', '->'];
const MESSAGE = new RegExp(
  String.raw`^(${ACTOR})\s*(${ARROWS.map((a) => a.replace(/[()]/g, '\\$&')).join('|')})\s*([+-]?)\s*(${ACTOR})\s*(?::(.*))?$`,
  'u',
);
const KINDS: readonly ParticipantKind[] = ['participant', 'actor', 'boundary', 'control', 'entity', 'database', 'collections', 'queue'];
const BLOCKS: Record<string, BlockKind> = {
  loop: 'loop',
  alt: 'alt',
  opt: 'opt',
  par: 'par',
  par_over: 'par',
  critical: 'critical',
  break: 'break',
  rect: 'rect',
};
const DIVIDERS: Record<string, BlockKind[]> = { else: ['alt'], and: ['par'], option: ['critical'] };

export function parseSequence(body: string, ctx: ParseContext): SequenceModel {
  const { diagnostics } = ctx;
  const participants = new Map<string, Participant>();
  const boxes: SequenceBox[] = [];
  const events: SequenceEvent[] = [];
  const blockStack: Array<{ id: string; kind: BlockKind }> = [];
  const activations = new Map<string, string[]>();
  const pendingCreate = new Set<string>();
  const pendingDestroy = new Set<string>();
  let currentBox: SequenceBox | undefined;
  let autonumber: { next: number; step: number } | undefined;
  let title: string | undefined;
  let counter = 0;
  let ignoredReported = false;
  const nextId = (prefix: string) => `${prefix}${counter++}`;

  const ensure = (id: string, line: number): Participant => {
    let p = participants.get(id);
    if (!p) {
      p = { id, label: id, kind: 'participant', created: false, destroyed: false, line };
      participants.set(id, p);
    }
    return p;
  };

  const activate = (actor: string, line: number) => {
    const id = nextId('act');
    const stack = activations.get(actor) ?? [];
    stack.push(id);
    activations.set(actor, stack);
    events.push({ type: 'activate', id, actor, line });
  };
  const deactivate = (actor: string, st: Statement) => {
    const id = activations.get(actor)?.pop();
    if (!id) {
      warn(diagnostics, st, 'sequence.inactive', `\`${actor}\` is not active; deactivation ignored.`);
      return;
    }
    events.push({ type: 'deactivate', id, actor, line: st.line });
  };

  for (const st of splitStatements(body, { semicolons: true })) {
    const t = st.text;
    if (st.line === ctx.header.line && t.startsWith(ctx.header.keyword)) continue;
    let m: RegExpExecArray | null;

    // participant / actor (optionally `create`, `as Alias`, `@{ "type": ... }`)
    if ((m = new RegExp(String.raw`^(create\s+)?(participant|actor)\s+(${ACTOR})(?:\s*@(\{.*\}))?(?:\s+as\s+(.+))?$`, 'u').exec(t))) {
      const [, create, keyword, id, props, alias] = m;
      const p = ensure(id, st.line);
      p.kind = keyword as ParticipantKind;
      if (props) {
        const conf = parseLooseJson(props) as { type?: string; alias?: string } | undefined;
        if (conf?.type && (KINDS as readonly string[]).includes(conf.type)) p.kind = conf.type as ParticipantKind;
        if (conf?.alias) p.label = decodeEntities(conf.alias);
      }
      if (alias) p.label = decodeEntities(unquote(alias.trim()));
      if (currentBox && !currentBox.participants.includes(id)) {
        currentBox.participants.push(id);
        p.box = boxes.indexOf(currentBox);
      }
      if (create) {
        p.created = true;
        pendingCreate.add(id);
      }
      continue;
    }
    if ((m = new RegExp(String.raw`^destroy\s+(${ACTOR})$`, 'u').exec(t))) {
      ensure(m[1], st.line).destroyed = true;
      pendingDestroy.add(m[1]);
      continue;
    }
    if ((m = /^box(?:\s+(.*))?$/.exec(t))) {
      const { color, title } = splitBoxHeader(m[1]?.trim() ?? '');
      currentBox = { title, color, participants: [] };
      boxes.push(currentBox);
      continue;
    }
    if ((m = /^autonumber(?:\s+(.*))?$/.exec(t))) {
      const args = (m[1] ?? '').trim();
      if (args === 'off') autonumber = undefined;
      else {
        // `autonumber` alone starts at 1 (an empty string must not become 0).
        const [start, step] = args.split(/\s+/).filter(Boolean).map(Number);
        autonumber = {
          next: start !== undefined && Number.isFinite(start) ? start : 1,
          step: step !== undefined && Number.isFinite(step) ? step : 1,
        };
      }
      continue;
    }
    if ((m = new RegExp(String.raw`^(activate|deactivate)\s+(${ACTOR})$`, 'u').exec(t))) {
      ensure(m[2], st.line);
      if (m[1] === 'activate') activate(m[2], st.line);
      else deactivate(m[2], st);
      continue;
    }
    if ((m = /^note\s+(left of|right of|over)\s+([^:]+?)\s*:\s*(.*)$/i.exec(t))) {
      const actors = m[2].split(',').map((s) => s.trim()).filter(Boolean);
      for (const a of actors) ensure(a, st.line);
      const placement = m[1].toLowerCase().startsWith('left') ? 'left' : m[1].toLowerCase().startsWith('right') ? 'right' : 'over';
      events.push({ type: 'note', id: nextId('note'), placement, actors, text: text(m[3]), line: st.line });
      continue;
    }
    if (t === 'end') {
      if (blockStack.length > 0) {
        events.push({ type: 'block-end', id: blockStack.pop()!.id, line: st.line });
      } else if (currentBox) {
        currentBox = undefined;
      } else {
        warn(diagnostics, st, 'sequence.unmatched-end', '`end` without an open block or box.');
      }
      continue;
    }
    if ((m = /^(loop|alt|opt|par_over|par|critical|break|rect)\b\s*(.*)$/.exec(t))) {
      const id = nextId('block');
      blockStack.push({ id, kind: BLOCKS[m[1]] });
      events.push({ type: 'block-start', id, kind: BLOCKS[m[1]], label: text(m[2]), line: st.line });
      continue;
    }
    if ((m = /^(else|and|option)\b\s*(.*)$/.exec(t))) {
      const block = blockStack[blockStack.length - 1];
      if (!block || !DIVIDERS[m[1]].includes(block.kind)) {
        warn(diagnostics, st, 'sequence.misplaced-divider', `\`${m[1]}\` outside a matching block.`);
        continue;
      }
      events.push({ type: 'block-divider', id: nextId('div'), block: block.id, label: text(m[2]), line: st.line });
      continue;
    }
    if ((m = /^title\s*:?\s*(.*)$/.exec(t))) {
      title = text(m[1]);
      continue;
    }
    if (/^(accTitle|accDescr)\b/.test(t)) continue;
    if (/^(links?|properties|details)\s/.test(t)) {
      if (!ignoredReported) {
        diagnostics.push({ severity: 'info', code: 'sequence.ignored', message: '`link` / `links` / `properties` / `details` are ignored on the canvas.', line: st.line });
        ignoredReported = true;
      }
      continue;
    }
    if ((m = MESSAGE.exec(t))) {
      const [, from, arrow, mod, to, rawText] = m;
      ensure(from, st.line);
      ensure(to, st.line);
      for (const a of [from, to]) {
        if (pendingCreate.has(a)) {
          events.push({ type: 'create', actor: a, line: st.line });
          pendingCreate.delete(a);
        }
      }
      const dotted = arrow.includes('--');
      const bidirectional = arrow.startsWith('<<');
      const head: MessageHead = arrow.endsWith('>>') ? 'arrow' : arrow.endsWith('x') ? 'cross' : arrow.endsWith(')') ? 'async' : 'none';
      events.push({
        type: 'message',
        id: nextId('msg'),
        from,
        to,
        text: text(rawText ?? ''),
        dotted,
        head,
        bidirectional,
        number: autonumber ? autonumber.next : undefined,
        line: st.line,
      });
      if (autonumber) autonumber.next += autonumber.step;
      // `A->>+B` activates the receiver, `B-->>-A` deactivates the sender.
      if (mod === '+') activate(to, st.line);
      if (mod === '-') deactivate(from, st);
      for (const a of [from, to]) {
        if (pendingDestroy.has(a)) {
          events.push({ type: 'destroy', actor: a, line: st.line });
          pendingDestroy.delete(a);
        }
      }
      continue;
    }
    warn(diagnostics, st, 'sequence.syntax', `Cannot parse \`${t.slice(0, 60)}\`; statement skipped.`);
  }

  while (blockStack.length > 0) {
    const b = blockStack.pop()!;
    diagnostics.push({ severity: 'warning', code: 'sequence.unclosed-block', message: `A \`${b.kind}\` block has no \`end\`.` });
    events.push({ type: 'block-end', id: b.id, line: 0 });
  }

  return { title, participants: [...participants.values()], boxes, events };
}

function text(raw: string): string {
  return decodeEntities(raw.trim().replace(/<br\s*\/?>/gi, '\n'));
}

// CSS named colours, so `box Aqua Team` splits into colour + title like Mermaid does in browsers.
const NAMED_COLORS = new Set(
  'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen transparent'.split(' '),
);

export function splitBoxHeader(raw: string): { color?: string; title?: string } {
  const m = /^(rgba?\([^)]*\)|hsla?\([^)]*\)|#[0-9a-fA-F]{3,8}|[A-Za-z]+)(?:\s+(.*))?$/.exec(raw);
  if (m && (m[1].includes('(') || m[1].startsWith('#') || NAMED_COLORS.has(m[1].toLowerCase()))) {
    return { color: m[1], title: m[2] ? decodeEntities(m[2].trim()) : undefined };
  }
  return { title: raw ? decodeEntities(raw) : undefined };
}

function warn(diagnostics: Diagnostic[], st: Statement, code: string, message: string) {
  diagnostics.push({ severity: 'warning', code, message, line: st.line, column: st.column });
}
