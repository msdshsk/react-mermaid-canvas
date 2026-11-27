// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { builtInDiagrams, parseDiagram } from '../../src/core';
import { SAMPLES } from '../../examples/web/src/samples';
import { mermaidParse } from './mermaid-oracle';

/**
 * The demo samples double as realistic fixtures: Mermaid must accept every
 * one of them and we must parse them without warnings (except the samples
 * that exist to show the fallback and diagnostics).
 */
const EXPECTED_BROKEN = new Set(['broken lines (diagnostics)']);

describe('demo samples', () => {
  it.each(Object.entries(SAMPLES).filter(([name]) => !EXPECTED_BROKEN.has(name)))('%s', async (_name, src) => {
    const m = await mermaidParse(src);
    expect(m.ok, m.ok ? '' : m.error).toBe(true);
    const ours = parseDiagram(src, { diagrams: builtInDiagrams });
    expect(ours.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
  });
});
