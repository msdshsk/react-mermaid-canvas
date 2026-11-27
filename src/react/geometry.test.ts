import { describe, expect, it } from 'vitest';
import {
  clipEndToOutline,
  elbowRoute,
  endDirection,
  polylineMidpoint,
  rectBorderPoint,
  roundedPolylinePath,
  spreadFraction,
} from './geometry';

describe('elbowRoute', () => {
  const a = { x: 0, y: 0, width: 100, height: 40 };
  it('bends halfway between side-by-side nodes', () => {
    expect(elbowRoute(a, { x: 300, y: 100, width: 100, height: 40 })).toEqual([
      { x: 100, y: 20 },
      { x: 200, y: 20 },
      { x: 200, y: 120 },
      { x: 300, y: 120 },
    ]);
  });
  it('goes bottom → top when the target is mostly below', () => {
    expect(elbowRoute(a, { x: 60, y: 200, width: 100, height: 40 })).toEqual([
      { x: 50, y: 40 },
      { x: 50, y: 120 },
      { x: 110, y: 120 },
      { x: 110, y: 200 },
    ]);
  });
  it('is a straight segment when aligned', () => {
    expect(elbowRoute(a, { x: 0, y: 200, width: 100, height: 40 })).toEqual([
      { x: 50, y: 40 },
      { x: 50, y: 200 },
    ]);
  });
});

describe('elbowRoute options', () => {
  const a = { x: 0, y: 0, width: 100, height: 40 };
  const b = { x: 300, y: 100, width: 100, height: 40 };
  it('attaches at the given fractions of the sides', () => {
    const pts = elbowRoute(a, b, { sourceFraction: 0.25, targetFraction: 0.75 });
    expect(pts[0]).toEqual({ x: 100, y: 10 });
    expect(pts[pts.length - 1]).toEqual({ x: 300, y: 130 });
  });
  it('shifts the middle segment by the offset', () => {
    const pts = elbowRoute(a, b, { offset: -40 });
    expect(pts[1].x).toBe(160);
    expect(pts[2].x).toBe(160);
  });
  it('keeps a bend when aligned but offset', () => {
    const c = { x: 300, y: 0, width: 100, height: 40 };
    expect(elbowRoute(a, c)).toHaveLength(2);
    expect(elbowRoute(a, c, { offset: 30 })).toHaveLength(4);
  });
});

describe('spreadFraction', () => {
  it('centres a single edge and spreads several within the middle 80%', () => {
    expect(spreadFraction(0, 1)).toBe(0.5);
    const two = [0, 1].map((i) => spreadFraction(i, 2));
    expect(two[0]).toBeCloseTo(0.3667, 3);
    expect(two[1]).toBeCloseTo(0.6333, 3);
    expect(spreadFraction(2, 3)).toBeLessThan(0.9);
  });
});

describe('clipEndToOutline', () => {
  const rect = { x: 0, y: 0, width: 100, height: 100 };
  it('extends a vertical end to the diamond edge', () => {
    // Entering from the top at x=75: the diamond edge there is at y=25.
    const pts = clipEndToOutline(
      [
        { x: 75, y: -50 },
        { x: 75, y: 0 },
      ],
      'target',
      rect,
      'diamond',
    );
    expect(pts[1].x).toBe(75);
    expect(pts[1].y).toBeCloseTo(25, 1);
  });
  it('reaches the circle at the side centre', () => {
    const pts = clipEndToOutline(
      [
        { x: 100, y: 50 },
        { x: 200, y: 50 },
      ],
      'source',
      rect,
      'ellipse',
    );
    expect(pts[0].x).toBeCloseTo(100, 1);
  });
  it('leaves rectangles and misses alone', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 0, y: -40 },
    ];
    expect(clipEndToOutline(pts, 'source', rect, 'rect')).toEqual(pts);
    // Along the left border the ray meets the diamond's left tip.
    expect(clipEndToOutline(pts, 'source', rect, 'diamond')[0].y).toBeCloseTo(50, 1);
    // A segment pointing away from the shape never reaches it.
    const away = [
      { x: 0, y: 0 },
      { x: 40, y: 40 },
    ];
    expect(clipEndToOutline(away, 'source', rect, 'diamond')).toEqual(away);
  });
});

describe('endDirection', () => {
  const pts = [
    { x: 0, y: 0 },
    { x: 0, y: 10 },
    { x: 20, y: 10 },
  ];
  it('points away from each node along the route', () => {
    expect(endDirection(pts, 'source')).toEqual({ x: 0, y: 1 });
    expect(endDirection(pts, 'target')).toEqual({ x: -1, y: 0 });
  });
});

describe('roundedPolylinePath', () => {
  it('draws a straight line for two points', () => {
    expect(roundedPolylinePath([{ x: 0, y: 0 }, { x: 10, y: 0 }])).toBe('M 0 0 L 10 0');
  });

  it('rounds inner corners with a quadratic curve', () => {
    const d = roundedPolylinePath(
      [
        { x: 0, y: 0 },
        { x: 0, y: 20 },
        { x: 20, y: 20 },
      ],
      5,
    );
    expect(d).toBe('M 0 0 L 0 15 Q 0 20 5 20 L 20 20');
  });
});

describe('polylineMidpoint', () => {
  it('finds the halfway point by length', () => {
    expect(
      polylineMidpoint([
        { x: 0, y: 0 },
        { x: 0, y: 10 },
        { x: 30, y: 10 },
      ]),
    ).toEqual({ x: 10, y: 10 });
  });
});

describe('rectBorderPoint', () => {
  const rect = { x: 0, y: 0, width: 100, height: 40 };
  it('exits through the right side', () => {
    expect(rectBorderPoint(rect, { x: 300, y: 20 })).toEqual({ x: 100, y: 20 });
  });
  it('exits through the bottom when the target is below', () => {
    expect(rectBorderPoint(rect, { x: 50, y: 500 })).toEqual({ x: 50, y: 40 });
  });
});
