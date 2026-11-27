import { describe, expect, it } from 'vitest';
import { parseMetaDirectives, tokenizeDirectiveArgs } from './directives';
import type { Diagnostic } from './types';

describe('tokenizeDirectiveArgs', () => {
  it('keeps quoted values together', () => {
    expect(tokenizeDirectiveArgs('"受注 明細" spec=SPEC-1 title="a b"')).toEqual([
      '"受注 明細"',
      'spec=SPEC-1',
      'title="a b"',
    ]);
  });
});

describe('parseMetaDirectives', () => {
  it('merges repeated directives for the same node', () => {
    const diagnostics: Diagnostic[] = [];
    const metas = parseMetaDirectives(
      [
        { name: 'meta', args: 'orders spec=SPEC-012 owner=sales', line: 3 },
        { name: 'meta', args: 'orders owner="販売 チーム"', line: 4 },
        { name: 'group', args: 'x', line: 5 },
      ],
      diagnostics,
    );
    expect(metas.get('orders')?.values).toEqual({ spec: 'SPEC-012', owner: '販売 チーム' });
    expect(diagnostics).toEqual([]);
  });

  it('reports malformed directives', () => {
    const diagnostics: Diagnostic[] = [];
    parseMetaDirectives(
      [
        { name: 'meta', args: '', line: 1 },
        { name: 'meta', args: 'A novalue', line: 2 },
      ],
      diagnostics,
    );
    expect(diagnostics.map((d) => d.code)).toEqual(['meta.missing-node', 'meta.invalid-pair']);
  });
});
