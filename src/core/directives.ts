import type { ExtensionDirective } from './preprocess';
import type { Diagnostic } from './types';

/**
 * Split directive arguments into tokens. Double-quoted tokens may contain
 * spaces (`"受注 明細"`); `key="a b"` keeps the quotes on the value part only.
 */
export function tokenizeDirectiveArgs(args: string): string[] {
  const tokens: string[] = [];
  const re = /(?:[^\s"]+="(?:[^"\\]|\\.)*")|(?:"(?:[^"\\]|\\.)*")|\S+/g;
  for (const m of args.matchAll(re)) tokens.push(m[0]);
  return tokens;
}

function unquote(s: string): string {
  if (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) {
    return s.slice(1, -1).replace(/\\(.)/g, '$1');
  }
  return s;
}

export interface MetaDirective {
  nodeId: string;
  values: Record<string, string>;
  line: number;
}

/**
 * `%% @meta <nodeId> key=value key2="value with spaces"`
 *
 * Attaches free-form metadata (e.g. a spec document id) to a node. Repeated
 * directives for the same node are merged; later keys win.
 */
export function parseMetaDirectives(
  directives: readonly ExtensionDirective[],
  diagnostics: Diagnostic[],
): Map<string, MetaDirective> {
  const result = new Map<string, MetaDirective>();
  for (const d of directives) {
    if (d.name !== 'meta') continue;
    const [rawId, ...pairs] = tokenizeDirectiveArgs(d.args);
    if (!rawId) {
      diagnostics.push({
        severity: 'warning',
        code: 'meta.missing-node',
        message: '`%% @meta` needs a node id: `%% @meta <nodeId> key=value`.',
        line: d.line,
      });
      continue;
    }
    const nodeId = unquote(rawId);
    const entry = result.get(nodeId) ?? { nodeId, values: {}, line: d.line };
    for (const pair of pairs) {
      const eq = pair.indexOf('=');
      if (eq <= 0) {
        diagnostics.push({
          severity: 'warning',
          code: 'meta.invalid-pair',
          message: `\`%% @meta\` expects key=value pairs, got \`${pair}\`.`,
          line: d.line,
        });
        continue;
      }
      entry.values[pair.slice(0, eq)] = unquote(pair.slice(eq + 1));
    }
    result.set(nodeId, entry);
  }
  return result;
}
