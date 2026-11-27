import { describe, expect, it } from 'vitest';
import { parseStyleDeclarations, resolveStyle } from './style';
import { normalizeLabel } from './text';

describe('normalizeLabel', () => {
  it('handles quotes, markdown strings, <br> and entity codes', () => {
    expect(normalizeLabel('"a #quot;b#quot;"')).toEqual({ text: 'a "b"', markdown: false });
    expect(normalizeLabel('"`**md** text`"')).toEqual({ text: '**md** text', markdown: true });
    expect(normalizeLabel('line1<br/>line2<BR>3')).toEqual({ text: 'line1\nline2\n3', markdown: false });
    expect(normalizeLabel('#35;1')).toEqual({ text: '#1', markdown: false });
  });
});

describe('style declarations', () => {
  it('parses key/value pairs, keeping commas inside parentheses', () => {
    expect(parseStyleDeclarations('fill:rgb(1, 2, 3),stroke:#333, stroke-width:4px !important')).toEqual({
      fill: 'rgb(1, 2, 3)',
      stroke: '#333',
      'stroke-width': '4px',
    });
  });

  it('applies default, classes in order, then inline', () => {
    const classDefs = new Map<string, Record<string, string>>([
      ['default', { fill: '#fff', color: '#000' }],
      ['a', { fill: '#f00' }],
      ['b', { fill: '#0f0', stroke: '#111' }],
    ]);
    expect(resolveStyle(['a', 'b'], { stroke: '#222' }, { classDefs })).toEqual({
      fill: '#0f0',
      color: '#000',
      stroke: '#222',
    });
  });
});
