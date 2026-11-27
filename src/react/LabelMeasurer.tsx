import { useLayoutEffect, useRef } from 'react';
import type { Size } from '../core';

export interface LabelToMeasure {
  id: string;
  text: string;
}

/**
 * Renders edge labels off-screen with the same class as the real labels and
 * reports their sizes, so the layout can reserve room for them.
 */
export function LabelMeasurer({
  labels,
  onMeasured,
}: {
  labels: readonly LabelToMeasure[];
  onMeasured: (sizes: Map<string, Size>) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const callback = useRef(onMeasured);
  callback.current = onMeasured;

  useLayoutEffect(() => {
    const sizes = new Map<string, Size>();
    const el = container.current;
    if (el) {
      for (const child of Array.from(el.children) as HTMLElement[]) {
        const id = child.dataset.labelId;
        if (!id) continue;
        const rect = child.getBoundingClientRect();
        sizes.set(id, { width: Math.ceil(rect.width), height: Math.ceil(rect.height) });
      }
    }
    callback.current(sizes);
  }, [labels]);

  return (
    <div ref={container} className="rmc-measure-layer" aria-hidden>
      {labels.map((l) => (
        <div key={l.id} data-label-id={l.id} className="rmc-edge-label">
          {l.text}
        </div>
      ))}
    </div>
  );
}
