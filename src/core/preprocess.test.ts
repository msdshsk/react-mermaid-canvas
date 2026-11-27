import { describe, expect, it } from 'vitest';
import { preprocess } from './preprocess';

describe('preprocess', () => {
  it('keeps the line count so parser line numbers stay valid', () => {
    const src = ['---', 'title: 受注', '---', '%% comment', 'flowchart LR', '  A --> B'].join('\n');
    const r = preprocess(src);
    expect(r.body.split('\n')).toHaveLength(6);
    expect(r.body.split('\n')[4]).toBe('flowchart LR');
  });

  it('reads frontmatter title and nested config', () => {
    const src = [
      '---',
      'title: "受注フロー"',
      'config:',
      '  theme: forest',
      '  flowchart:',
      '    curve: basis',
      '    nodeSpacing: 40',
      '---',
      'flowchart TD',
    ].join('\n');
    const r = preprocess(src);
    expect(r.frontmatter?.title).toBe('受注フロー');
    expect(r.config).toEqual({ theme: 'forest', flowchart: { curve: 'basis', nodeSpacing: 40 } });
    expect(r.diagnostics).toEqual([]);
  });

  it('reports unsupported YAML instead of failing', () => {
    const src = ['---', 'title: x', 'tags:', '  - a', '  - b', 'other: 1', '---', 'erDiagram'].join('\n');
    const r = preprocess(src);
    expect(r.frontmatter?.data).toMatchObject({ title: 'x', other: 1 });
    expect(r.diagnostics.map((d) => d.code)).toContain('frontmatter.unsupported-yaml');
  });

  it('reports an unterminated frontmatter', () => {
    const r = preprocess('---\ntitle: x\nflowchart TD');
    expect(r.diagnostics[0]).toMatchObject({ code: 'frontmatter.unterminated', line: 1 });
  });

  it('parses single-quoted, multi-line init directives and merges them after frontmatter config', () => {
    const src = [
      '---',
      'config:',
      '  theme: forest',
      '---',
      "%%{init: {'theme': 'dark',",
      "  'flowchart': { 'curve': 'linear' } }}%%",
      'flowchart TD',
    ].join('\n');
    const r = preprocess(src);
    expect(r.initDirectives).toHaveLength(1);
    expect(r.initDirectives[0].line).toBe(5);
    expect(r.config).toEqual({ theme: 'dark', flowchart: { curve: 'linear' } });
    expect(r.body.split('\n')[6]).toBe('flowchart TD');
  });

  it('collects extension directives and blanks all comments', () => {
    const src = ['erDiagram', '%% @group sales', '  A { int id PK }', '%% plain comment', '%% @endgroup'].join('\n');
    const r = preprocess(src);
    expect(r.directives).toEqual([
      { name: 'group', args: 'sales', line: 2 },
      { name: 'endgroup', args: '', line: 5 },
    ]);
    expect(r.body).toBe(['erDiagram', '', '  A { int id PK }', '', ''].join('\n'));
  });

  it('strips a surrounding ```mermaid fence', () => {
    const r = preprocess('```mermaid\nflowchart LR\n  A-->B\n```\n');
    expect(r.body.split('\n')).toEqual(['', 'flowchart LR', '  A-->B', '', '']);
  });

  it('normalises CRLF and BOM', () => {
    const r = preprocess('﻿flowchart LR\r\n  A-->B\r\n');
    expect(r.body).toBe('flowchart LR\n  A-->B\n');
  });
});
