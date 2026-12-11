import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
  type Ref,
  type RefObject,
} from 'react';
import {
  Background,
  Controls,
  MarkerType,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  getViewportForBounds,
  useEdgesState,
  useNodesInitialized,
  useNodesState,
  useReactFlow,
  type ColorMode,
  type EdgeTypes,
  type FitViewOptions,
  type NodeTypes,
  type Rect,
  type Viewport,
} from '@xyflow/react';
import {
  layoutGraph,
  parseDiagram,
  type CanvasEdge,
  type CanvasGraph,
  type CanvasNode,
  type Diagnostic,
  type DiagramDefinition,
  type LayoutOptions,
  type LayoutResult,
  type ParsedDiagram,
  type Size,
  type SwimlaneLayoutData,
} from '../core';
import { builtInDiagrams } from '../diagrams';
import { builtInComponents, StickyLaneHeaders } from './diagrams';
import { BendCommitContext, RoutedEdge, withBendHandle } from './edges';
import { DefaultFallback, DiagnosticList, type FallbackProps } from './Fallback';
import { LabelMeasurer, type LabelToMeasure } from './LabelMeasurer';
import { DefaultNode, GROUP_HEADER_HEIGHT, GroupNode, withHandles } from './nodes';
import type {
  CanvasComponents,
  EdgeComponents,
  EdgeOffsets,
  NodeComponents,
  NodePositions,
  RmcEdge,
  RmcNode,
} from './types';

const DEFAULT_NODE_TYPE = 'rmc:default';
const DEFAULT_GROUP_TYPE = 'rmc:group';
const DEFAULT_EDGE_TYPE = 'rmc:routed';

/**
 * Imperative API (via `ref`): primitives to fit, snapshot and restore the
 * view, e.g. for image export.
 */
export interface MermaidCanvasHandle {
  fitView: (options?: FitViewOptions) => Promise<boolean>;
  getViewport: () => Viewport;
  setViewport: (viewport: Viewport) => Promise<boolean>;
  getNodesBounds: () => Rect;
  getWrapperElement: () => HTMLDivElement | null;
  /** The `.react-flow__viewport` element (excludes controls/minimap). */
  getViewportElement: () => HTMLElement | null;
  /** Measure and lay out again (manual `positions` still win). */
  relayout: () => void;
}

export interface MermaidCanvasProps {
  /** Mermaid source. A surrounding ```mermaid fence is accepted. */
  source: string;
  /** Diagram definitions to use. Defaults to the built-in ones. Keep the array stable. */
  diagrams?: readonly DiagramDefinition<any>[];
  /**
   * Replace node / edge components by `CanvasNode.type` / `CanvasEdge.type`.
   * Keep the object stable (define it outside the component or memoise it).
   */
  components?: CanvasComponents;
  /** Layout options; override the diagram's defaults. */
  layout?: LayoutOptions;
  /** Manual positions (relative to parent group). Missing nodes use the automatic layout. */
  positions?: NodePositions;
  /** Called after a drag with the previous `positions` plus every moved node. */
  onPositionsChange?: (positions: NodePositions) => void;
  /**
   * Manual shifts of edges' middle segments (after nodes were moved). When
   * omitted, the canvas keeps them internally.
   */
  edgeOffsets?: EdgeOffsets;
  /** Called when the user drags an edge's middle segment. */
  onEdgeOffsetsChange?: (offsets: EdgeOffsets) => void;
  onNodeClick?: (node: CanvasNode, event: MouseEvent) => void;
  onEdgeClick?: (edge: CanvasEdge, event: MouseEvent) => void;
  /** Called whenever the source is parsed. */
  onDiagnostics?: (diagnostics: Diagnostic[], parsed: ParsedDiagram) => void;
  /** Called after each automatic layout. */
  onLayout?: (result: LayoutResult, graph: CanvasGraph) => void;
  /** Rendered instead of the canvas when the source cannot be drawn (unsupported kind, error, ...). */
  fallback?: (props: FallbackProps) => ReactNode;
  /** Show warnings/errors in a panel on the canvas. Default `false`. */
  showDiagnostics?: boolean;
  /** Show the diagram title (frontmatter `title`, or the diagram's own `title`). Default `true`. */
  showTitle?: boolean;
  /** Show zoom controls. Default `true`. */
  controls?: boolean;
  /** Show the dotted background. Default `true`. */
  background?: boolean;
  /** Fit the view after every automatic layout. Default `true`. */
  fitViewOnChange?: boolean;
  fitViewOptions?: FitViewOptions;
  /** Allow dragging nodes. Default `true`. */
  nodesDraggable?: boolean;
  colorMode?: ColorMode;
  className?: string;
  style?: CSSProperties;
  /** Extra React Flow children (MiniMap, Panel, ...). */
  children?: ReactNode;
}

export const MermaidCanvas = forwardRef<MermaidCanvasHandle, MermaidCanvasProps>(function MermaidCanvas(
  props,
  ref,
) {
  const { source, diagrams = builtInDiagrams, onDiagnostics, fallback, className, style } = props;
  const parsed = useMemo(() => parseDiagram(source, { diagrams }), [source, diagrams]);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const onDiagnosticsRef = useRef(onDiagnostics);
  onDiagnosticsRef.current = onDiagnostics;
  useEffect(() => {
    onDiagnosticsRef.current?.(parsed.diagnostics, parsed);
  }, [parsed]);

  const rootClass = ['rmc-root', className].filter(Boolean).join(' ');

  if (parsed.status !== 'ok' || !parsed.graph || !parsed.definition) {
    return (
      <div ref={wrapperRef} className={rootClass} style={style}>
        {fallback ? fallback({ source, parsed }) : <DefaultFallback source={source} parsed={parsed} />}
      </div>
    );
  }

  return (
    <div ref={wrapperRef} className={rootClass} style={style}>
      <ReactFlowProvider>
        <CanvasInner
          {...props}
          graph={parsed.graph}
          definition={parsed.definition}
          diagnostics={parsed.diagnostics}
          apiRef={ref}
          wrapperRef={wrapperRef}
        />
      </ReactFlowProvider>
    </div>
  );
});

interface CanvasInnerProps extends MermaidCanvasProps {
  graph: CanvasGraph;
  definition: DiagramDefinition;
  diagnostics: Diagnostic[];
  apiRef: Ref<MermaidCanvasHandle> | undefined;
  wrapperRef: RefObject<HTMLDivElement | null>;
}

function CanvasInner({
  graph,
  definition,
  diagnostics,
  apiRef,
  wrapperRef,
  components,
  layout,
  positions,
  onPositionsChange,
  edgeOffsets,
  onEdgeOffsetsChange,
  onNodeClick,
  onEdgeClick,
  onLayout,
  showDiagnostics = false,
  showTitle = true,
  controls = true,
  background = true,
  fitViewOnChange = true,
  fitViewOptions,
  nodesDraggable = true,
  colorMode,
  children,
}: CanvasInnerProps) {
  const rf = useReactFlow<RmcNode, RmcEdge>();
  const [nodes, setNodes, onNodesChange] = useNodesState<RmcNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<RmcEdge>([]);
  const nodesInitialized = useNodesInitialized();

  const nodeTypes = useMemo(() => buildNodeTypes(components?.nodes), [components?.nodes]);
  const edgeTypes = useMemo(() => buildEdgeTypes(components?.edges), [components?.edges]);

  // Edge middle-segment offsets: controlled by `edgeOffsets` when given, internal otherwise.
  const [internalOffsets, setInternalOffsets] = useState<EdgeOffsets>({});
  const offsets = edgeOffsets ?? internalOffsets;
  const commitBend = useCallback(
    (edgeId: string, offset: number) => {
      const next = { ...offsets, [edgeId]: offset };
      if (edgeOffsets === undefined) setInternalOffsets(next);
      onEdgeOffsetsChange?.(next);
    },
    [offsets, edgeOffsets, onEdgeOffsetsChange],
  );

  const layoutKey = JSON.stringify(layout ?? {});
  const [relayoutTick, setRelayoutTick] = useState(0);
  const [layoutState, setLayoutState] = useState<{ graph: CanvasGraph; result: LayoutResult } | null>(null);
  const ready = layoutState?.graph === graph ? layoutState : null;

  const labels = useMemo<LabelToMeasure[]>(
    () => graph.edges.filter((e) => e.label).map((e) => ({ id: e.id, text: e.label! })),
    [graph],
  );
  const [labelSizes, setLabelSizes] = useState<{ labels: LabelToMeasure[]; sizes: Map<string, Size> } | null>(null);
  const handleLabelsMeasured = useCallback((sizes: Map<string, Size>) => setLabelSizes({ labels, sizes }), [labels]);

  // 1. New graph (or relayout): render every node hidden so React Flow measures it.
  useEffect(() => {
    setLayoutState(null);
    setEdges([]);
    setNodes(
      graph.nodes.map((n) => ({
        id: n.id,
        type: resolveNodeType(n, nodeTypes),
        parentId: n.parentId,
        position: { x: 0, y: 0 },
        data: { node: n, kind: graph.kind },
        className: 'rmc-measuring',
        draggable: false,
        selectable: false,
      })),
    );
  }, [graph, nodeTypes, layoutKey, relayoutTick, setNodes, setEdges]);

  // 2. Once measured, run the layout.
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  useEffect(() => {
    if (ready || !nodesInitialized || labelSizes?.labels !== labels) return;
    const own = new Set(graph.nodes);
    const current = rf.getNodes();
    if (current.length !== graph.nodes.length || !current.every((n) => own.has(n.data.node))) return;

    let cancelled = false;
    (async () => {
      // Web fonts change text metrics; wait so sizes are final.
      if (typeof document !== 'undefined' && document.fonts) await document.fonts.ready;
      if (cancelled) return;
      const nodeSizes = new Map<string, Size>();
      for (const n of rf.getNodes()) {
        const internal = rf.getInternalNode(n.id);
        nodeSizes.set(n.id, {
          width: internal?.measured.width ?? 0,
          height: internal?.measured.height ?? 0,
        });
      }
      const result = await layoutGraph(
        {
          graph,
          nodeSizes,
          edgeLabelSizes: labelSizes.sizes,
          groupHeaderHeight: GROUP_HEADER_HEIGHT,
          options: layoutRef.current,
        },
        definition.layout,
      );
      if (!cancelled) setLayoutState({ graph, result });
    })().catch((e: unknown) => {
      console.error('[react-mermaid-canvas] layout failed', e);
    });
    return () => {
      cancelled = true;
    };
  }, [ready, nodesInitialized, labelSizes, labels, graph, definition, rf]);

  // 3. Apply the layout (and manual positions) to nodes and edges.
  useEffect(() => {
    if (!ready) return;
    const { result } = ready;
    setNodes(
      graph.nodes.map((n) => {
        const p = result.nodes.get(n.id);
        const manual = positions?.[n.id];
        const measured = rf.getInternalNode(n.id)?.measured;
        // Backgrounds let pointer events through to the pane: React Flow puts
        // `pointer-events: all` on every node when `onNodeClick` is set, which
        // would stop panning over swimlane bands. `node.style` wins over it.
        const background = n.interactive === false;
        const base: RmcNode = {
          id: n.id,
          type: resolveNodeType(n, nodeTypes),
          parentId: n.parentId,
          position: manual ?? { x: p?.x ?? 0, y: p?.y ?? 0 },
          data: { node: n, kind: graph.kind },
          extent: n.parentId ? 'parent' : undefined,
          draggable: background ? false : (n.draggable ?? nodesDraggable),
          selectable: background ? false : n.selectable,
          focusable: background ? false : undefined,
          style: background ? { pointerEvents: 'none' } : undefined,
          zIndex: n.zIndex,
          measured,
        };
        if ((n.isGroup || n.sizedByLayout) && p) {
          return { ...base, width: p.width, height: p.height, measured: { width: p.width, height: p.height } };
        }
        return base;
      }),
    );
  }, [ready, positions, graph, nodeTypes, nodesDraggable, rf, setNodes]);

  // 3b. Edges, separately: changing an edge offset must not reset dragged nodes.
  useEffect(() => {
    if (!ready) return;
    const { result } = ready;
    setEdges(
      graph.edges.map((e) => {
        const r = result.edges.get(e.id);
        const s = result.nodes.get(e.source);
        const t = result.nodes.get(e.target);
        return {
          id: e.id,
          source: e.source,
          target: e.target,
          type: edgeTypes[e.type] ? e.type : DEFAULT_EDGE_TYPE,
          zIndex: e.zIndex,
          markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18 },
          data: {
            edge: e,
            route: r?.points,
            labelBox: r?.label,
            sourceAtLayout: s ? { x: s.absX, y: s.absY } : undefined,
            targetAtLayout: t ? { x: t.absX, y: t.absY } : undefined,
            bendOffset: offsets[e.id],
            adjustable: e.adjustable,
          },
        };
      }),
    );
  }, [ready, graph, edgeTypes, offsets, setEdges]);

  // 4. Notify once per layout, then fit once the laid-out nodes reached the store.
  const onLayoutRef = useRef(onLayout);
  onLayoutRef.current = onLayout;
  const fitViewOptionsRef = useRef(fitViewOptions);
  fitViewOptionsRef.current = fitViewOptions;
  const pendingFit = useRef(false);
  useEffect(() => {
    if (!ready) return;
    onLayoutRef.current?.(ready.result, ready.graph);
    pendingFit.current = fitViewOnChange;
  }, [ready, fitViewOnChange]);
  useEffect(() => {
    if (!pendingFit.current || !ready || !nodesInitialized) return;
    // React Flow (a child) syncs `nodes` into its store before this effect runs.
    if (nodes.length === 0 || nodes.some((n) => n.className === 'rmc-measuring')) return;
    pendingFit.current = false;
    const id = requestAnimationFrame(() => {
      // Fit nodes *and* edge routes: a route can run outside every node
      // (e.g. a back edge around a group). The ELK graph size covers routes.
      const el = wrapperRef.current;
      const opts = fitViewOptionsRef.current;
      if (!el) return;
      const nb = rf.getNodesBounds(rf.getNodes());
      const x0 = Math.min(nb.x, 0);
      const y0 = Math.min(nb.y, 0);
      const bounds = {
        x: x0,
        y: y0,
        width: Math.max(nb.x + nb.width, ready.result.width) - x0,
        height: Math.max(nb.y + nb.height, ready.result.height) - y0,
      };
      const padding = typeof opts?.padding === 'number' ? opts.padding : 0.1;
      // Cap the zoom so small diagrams are not blown up.
      const viewport = getViewportForBounds(
        bounds,
        el.clientWidth,
        el.clientHeight,
        opts?.minZoom ?? 0.05,
        opts?.maxZoom ?? 1.2,
        padding,
      );
      void rf.setViewport(viewport, { duration: opts?.duration });
    });
    return () => cancelAnimationFrame(id);
  }, [nodes, ready, nodesInitialized, rf, wrapperRef]);

  const handleNodeDragStop = useCallback(
    (_: unknown, _node: RmcNode, dragged: RmcNode[]) => {
      if (!onPositionsChange) return;
      const next: NodePositions = { ...positions };
      for (const n of dragged) next[n.id] = { x: n.position.x, y: n.position.y };
      onPositionsChange(next);
    },
    [positions, onPositionsChange],
  );

  const handleNodeClick = useCallback(
    (event: MouseEvent, node: RmcNode) => {
      // Backgrounds never reach the consumer, even if an event slips through.
      if (node.data.node.interactive === false) return;
      onNodeClick?.(node.data.node, event);
    },
    [onNodeClick],
  );
  const handleEdgeClick = useCallback(
    (event: MouseEvent, edge: RmcEdge) => {
      if (edge.data) onEdgeClick?.(edge.data.edge, event);
    },
    [onEdgeClick],
  );

  const visibleDiagnostics = useMemo(() => diagnostics.filter((d) => d.severity !== 'info'), [diagnostics]);
  const swimlanes = (graph.data as { swimlanes?: SwimlaneLayoutData } | undefined)?.swimlanes;

  return (
    <BendCommitContext.Provider value={commitBend}>
      <HandleBridge apiRef={apiRef} wrapperRef={wrapperRef} relayout={() => setRelayoutTick((t) => t + 1)} />
      <LabelMeasurer labels={labels} onMeasured={handleLabelsMeasured} />
      <ReactFlow<RmcNode, RmcEdge>
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodeDragStop={handleNodeDragStop}
        onNodeClick={handleNodeClick}
        onEdgeClick={handleEdgeClick}
        nodesConnectable={false}
        deleteKeyCode={null}
        minZoom={0.05}
        colorMode={colorMode}
      >
        {background ? <Background /> : null}
        {ready && swimlanes ? (
          // Pinned lane titles sit below the diagram title, if one is shown.
          <StickyLaneHeaders data={swimlanes} topOffset={showTitle && graph.title ? 40 : 0} />
        ) : null}
        {showTitle && graph.title ? (
          <Panel position="top-center" className="rmc-title">
            {graph.title}
          </Panel>
        ) : null}
        {controls ? <Controls showInteractive={false} /> : null}
        {showDiagnostics && visibleDiagnostics.length > 0 ? (
          <Panel position="bottom-right" className="rmc-diagnostics-panel">
            <DiagnosticList diagnostics={visibleDiagnostics} />
          </Panel>
        ) : null}
        {children}
      </ReactFlow>
    </BendCommitContext.Provider>
  );
}

function HandleBridge({
  apiRef,
  wrapperRef,
  relayout,
}: {
  apiRef: Ref<MermaidCanvasHandle> | undefined;
  wrapperRef: RefObject<HTMLDivElement | null>;
  relayout: () => void;
}) {
  const rf = useReactFlow();
  const relayoutRef = useRef(relayout);
  relayoutRef.current = relayout;
  useImperativeHandle(
    apiRef,
    () => ({
      fitView: (options) => rf.fitView(options),
      getViewport: () => rf.getViewport(),
      setViewport: (viewport) => rf.setViewport(viewport),
      getNodesBounds: () => rf.getNodesBounds(rf.getNodes()),
      getWrapperElement: () => wrapperRef.current,
      getViewportElement: () => wrapperRef.current?.querySelector<HTMLElement>('.react-flow__viewport') ?? null,
      relayout: () => relayoutRef.current(),
    }),
    [rf, wrapperRef],
  );
  return null;
}

// nodeTypes / edgeTypes must keep their identity across remounts (StrictMode,
// fallback → canvas), or React Flow warns and remounts every node. Cache them
// per `components` object.
const NO_CUSTOM = {};
const nodeTypesCache = new WeakMap<object, NodeTypes>();
const edgeTypesCache = new WeakMap<object, EdgeTypes>();

function buildNodeTypes(custom: NodeComponents | undefined): NodeTypes {
  const key = custom ?? NO_CUSTOM;
  let types = nodeTypesCache.get(key);
  if (!types) {
    types = {
      [DEFAULT_NODE_TYPE]: withHandles(DefaultNode),
      [DEFAULT_GROUP_TYPE]: withHandles(GroupNode),
    };
    // Built-in diagram components first; the consumer's win by type.
    const merged: NodeComponents = { ...builtInComponents.nodes, ...custom };
    for (const [type, component] of Object.entries(merged)) types[type] = withHandles(component);
    nodeTypesCache.set(key, types);
  }
  return types;
}

function buildEdgeTypes(custom: EdgeComponents | undefined): EdgeTypes {
  const key = custom ?? NO_CUSTOM;
  let types = edgeTypesCache.get(key);
  if (!types) {
    // Every edge component gets the draggable middle segment (see withBendHandle).
    const merged: EdgeComponents = { [DEFAULT_EDGE_TYPE]: RoutedEdge, ...builtInComponents.edges, ...custom };
    types = Object.fromEntries(Object.entries(merged).map(([k, c]) => [k, withBendHandle(c)])) as EdgeTypes;
    edgeTypesCache.set(key, types);
  }
  return types;
}

function resolveNodeType(n: CanvasNode, nodeTypes: NodeTypes): string {
  if (nodeTypes[n.type]) return n.type;
  return n.isGroup ? DEFAULT_GROUP_TYPE : DEFAULT_NODE_TYPE;
}
