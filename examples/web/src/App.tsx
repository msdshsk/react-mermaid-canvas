import { useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentType } from 'react';
import {
  ClassNode,
  EntityNode,
  FlowNode,
  StateNode,
  MermaidCanvas,
  type CanvasComponents,
  type CanvasNode,
  type Diagnostic,
  type EdgeOffsets,
  type MermaidCanvasHandle,
  type NodePositions,
  type RmcNodeProps,
} from '@msdshsk/react-mermaid-canvas';
import { SAMPLES } from './samples';

/**
 * Wraps a built-in node component and adds a spec badge from `%% @meta`.
 * The badge is absolutely positioned so it does not change the measured size.
 */
function withSpecBadge(Inner: ComponentType<RmcNodeProps>) {
  return function SpecBadgeNode(props: RmcNodeProps) {
    const spec = props.data.node.meta?.spec;
    return (
      <div style={{ position: 'relative' }}>
        <Inner {...props} />
        {spec ? (
          <span
            style={{
              position: 'absolute',
              top: -10,
              right: -10,
              padding: '1px 6px',
              borderRadius: 8,
              background: '#2563eb',
              color: '#fff',
              fontSize: 10,
              whiteSpace: 'nowrap',
            }}
          >
            📄 {spec}
          </span>
        ) : null}
      </div>
    );
  };
}

const components: CanvasComponents = {
  nodes: {
    'flowchart.node': withSpecBadge(FlowNode),
    'er.entity': withSpecBadge(EntityNode),
    'class.class': withSpecBadge(ClassNode),
    'state.state': withSpecBadge(StateNode),
  },
};

const POSITIONS_KEY = 'rmc-example-positions';

export function App() {
  const [sampleKey, setSampleKey] = useState(Object.keys(SAMPLES)[0]);
  const [source, setSource] = useState(SAMPLES[sampleKey]);
  const [debounced, setDebounced] = useState(source);
  const [useCustomNode, setUseCustomNode] = useState(true);
  const [clicked, setClicked] = useState<CanvasNode | null>(null);
  const [diagnostics, setDiagnostics] = useState<Diagnostic[]>([]);
  const [positions, setPositions] = useState<NodePositions>(() => loadPositions(sampleKey));
  const [offsets, setOffsets] = useState<EdgeOffsets>(() => loadOffsets(sampleKey));
  const canvasRef = useRef<MermaidCanvasHandle>(null);

  useEffect(() => {
    const id = setTimeout(() => setDebounced(source), 300);
    return () => clearTimeout(id);
  }, [source]);

  const selectSample = (key: string) => {
    setSampleKey(key);
    setSource(SAMPLES[key]);
    setDebounced(SAMPLES[key]);
    setPositions(loadPositions(key));
    setOffsets(loadOffsets(key));
    setClicked(null);
  };

  const savePositions = (next: NodePositions) => {
    setPositions(next);
    localStorage.setItem(`${POSITIONS_KEY}:${sampleKey}`, JSON.stringify(next));
  };

  const saveOffsets = (next: EdgeOffsets) => {
    setOffsets(next);
    localStorage.setItem(`${OFFSETS_KEY}:${sampleKey}`, JSON.stringify(next));
  };

  const resetPositions = () => {
    localStorage.removeItem(`${POSITIONS_KEY}:${sampleKey}`);
    localStorage.removeItem(`${OFFSETS_KEY}:${sampleKey}`);
    setPositions({});
    setOffsets({});
  };

  const activeComponents = useMemo(() => (useCustomNode ? components : undefined), [useCustomNode]);

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '380px 1fr', height: '100vh', fontFamily: 'system-ui' }}>
      <aside style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 12, borderRight: '1px solid #e2e8f0' }}>
        <select value={sampleKey} onChange={(e) => selectSample(e.target.value)}>
          {Object.keys(SAMPLES).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <textarea
          value={source}
          onChange={(e) => setSource(e.target.value)}
          spellCheck={false}
          style={{ flex: 1, fontFamily: 'ui-monospace, monospace', fontSize: 12 }}
        />
        <label style={{ fontSize: 13 }}>
          <input type="checkbox" checked={useCustomNode} onChange={(e) => setUseCustomNode(e.target.checked)} />{' '}
          spec badge (custom component)
        </label>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={resetPositions}>reset positions</button>
          <button onClick={() => canvasRef.current?.relayout()}>relayout</button>
          <button onClick={() => void canvasRef.current?.fitView()}>fit</button>
        </div>
        <section style={{ fontSize: 12 }}>
          <strong>clicked:</strong>{' '}
          <span data-testid="clicked">{clicked ? `${clicked.id} ${JSON.stringify(clicked.meta ?? {})}` : '-'}</span>
        </section>
        <section style={{ fontSize: 12 }}>
          <strong>diagnostics ({diagnostics.length})</strong>
          <ul data-testid="diagnostics" style={{ margin: 0, paddingLeft: 16 }}>
            {diagnostics.map((d, i) => (
              <li key={i}>
                [{d.severity}] {d.line ? `L${d.line} ` : ''}
                {d.message}
              </li>
            ))}
          </ul>
        </section>
      </aside>
      <main>
        <MermaidCanvas
          ref={canvasRef}
          source={debounced}
          components={activeComponents}
          positions={positions}
          onPositionsChange={savePositions}
          edgeOffsets={offsets}
          onEdgeOffsetsChange={saveOffsets}
          onNodeClick={(node) => setClicked(node)}
          onDiagnostics={setDiagnostics}
          showDiagnostics
        />
      </main>
    </div>
  );
}

const OFFSETS_KEY = 'rmc-example-edge-offsets';

function loadOffsets(sampleKey: string): EdgeOffsets {
  try {
    return JSON.parse(localStorage.getItem(`${OFFSETS_KEY}:${sampleKey}`) ?? '{}') as EdgeOffsets;
  } catch {
    return {};
  }
}

function loadPositions(sampleKey: string): NodePositions {
  try {
    return JSON.parse(localStorage.getItem(`${POSITIONS_KEY}:${sampleKey}`) ?? '{}') as NodePositions;
  } catch {
    return {};
  }
}
