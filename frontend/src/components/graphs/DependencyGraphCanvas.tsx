import { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  Background,
  Controls,
  Edge,
  Handle,
  MarkerType,
  MiniMap,
  Node,
  NodeProps,
  Panel,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Maximize2 } from 'lucide-react';
import { GraphEdgeData, GraphNodeData } from '../../types';

export type NodeVisualStatus = 'modified' | 'direct' | 'transitive' | 'test' | 'normal';

interface CustomFileNodeData extends Record<string, unknown> {
  label: string;
  fullPath: string;
  dir: string;
  role: string;
  linesOfCode: number;
  status: NodeVisualStatus;
  selected: boolean;
  dimmed: boolean;
}

function FileGraphNode({ data }: NodeProps<Node<CustomFileNodeData>>) {
  const statusRing: Record<NodeVisualStatus, string> = {
    modified: 'border-violet-500 bg-violet-950/70 shadow-[0_0_22px_rgba(124,58,237,0.4)]',
    direct: 'border-amber-400 bg-amber-950/50 shadow-[0_0_16px_rgba(251,191,36,0.25)]',
    transitive: 'border-cyan-400 bg-cyan-950/50 shadow-[0_0_16px_rgba(6,182,212,0.25)]',
    test: 'border-emerald-500/75 border-dashed bg-emerald-950/30',
    normal: 'border-[var(--border-strong)] bg-[var(--bg-secondary)]',
  };

  const statusTag: Record<NodeVisualStatus, { text: string; cls: string } | null> = {
    modified: { text: 'CHANGED', cls: 'bg-violet-500 text-white' },
    direct: { text: 'DIRECT', cls: 'bg-amber-500/20 text-amber-300 border border-amber-500/40' },
    transitive: { text: 'TRANSITIVE', cls: 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40' },
    test: { text: 'TEST', cls: 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' },
    normal: null,
  };

  const tag = statusTag[data.status];

  return (
    <div
      title={`${data.fullPath} (${data.role} · ${data.linesOfCode} LOC)`}
      className={`w-[232px] rounded-xl border px-3.5 py-2.5 transition-all ${statusRing[data.status]} ${
        data.selected ? 'ring-2 ring-white/85' : ''
      } ${data.dimmed ? 'opacity-45' : 'opacity-100'}`}
    >
      <Handle type="target" position={Position.Top} className="!w-2.5 !h-2.5 !bg-blue-400 !border-none" />
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-secondary)]">
          {data.role}
        </span>
        {tag && (
          <span className={`px-1.5 py-0.5 rounded text-[9px] font-semibold tracking-wide ${tag.cls}`}>
            {tag.text}
          </span>
        )}
      </div>
      <div className="text-[13px] font-mono font-semibold text-[var(--text-primary)] truncate leading-snug">
        {data.label}
      </div>
      <div className="text-[11px] font-mono text-[var(--text-muted)] truncate mt-0.5">
        {data.dir || '/'} · {data.linesOfCode} LOC
      </div>
      <Handle type="source" position={Position.Bottom} className="!w-2.5 !h-2.5 !bg-violet-400 !border-none" />
    </div>
  );
}

const nodeTypes = { fileNode: FileGraphNode };

const ROLE_TIER: Record<string, number> = {
  entrypoint: 0,
  route: 1,
  controller: 2,
  middleware: 2,
  component: 2,
  hook: 3,
  service: 3,
  auth: 3,
  module: 3,
  model: 4,
  utility: 4,
  config: 4,
  test: 5,
};

function orderNodesByConnectivity(
  tierNodes: GraphNodeData[],
  adjacency: Map<string, Set<string>>,
  placedX: Map<string, number>
): GraphNodeData[] {
  return [...tierNodes].sort((a, b) => {
    const aNeighbors = Array.from(adjacency.get(a.path) || []).filter((id) => placedX.has(id));
    const bNeighbors = Array.from(adjacency.get(b.path) || []).filter((id) => placedX.has(id));

    if (aNeighbors.length > 0 && bNeighbors.length > 0) {
      const aMean = aNeighbors.reduce((sum, id) => sum + (placedX.get(id) || 0), 0) / aNeighbors.length;
      const bMean = bNeighbors.reduce((sum, id) => sum + (placedX.get(id) || 0), 0) / bNeighbors.length;
      if (Math.abs(aMean - bMean) > 1) return aMean - bMean;
    } else if (aNeighbors.length !== bNeighbors.length) {
      return bNeighbors.length - aNeighbors.length;
    }

    const degDiff = (adjacency.get(b.path)?.size || 0) - (adjacency.get(a.path)?.size || 0);
    if (degDiff !== 0) return degDiff;
    return a.path.localeCompare(b.path);
  });
}

function GraphViewportController({
  layoutSignature,
  containerRef,
}: {
  layoutSignature: string;
  containerRef: React.RefObject<HTMLDivElement | null>;
}) {
  const { fitView } = useReactFlow();

  const triggerFit = useCallback(
    (duration = 280) => {
      window.requestAnimationFrame(() => {
        fitView({ padding: 0.16, duration, maxZoom: 1.1 });
      });
    },
    [fitView]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => triggerFit(260), 40);
    return () => window.clearTimeout(timer);
  }, [layoutSignature, triggerFit]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      triggerFit(0);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [containerRef, triggerFit]);

  return (
    <Panel position="top-right">
      <button
        type="button"
        onClick={() => triggerFit(300)}
        title="Fit entire dependency graph to screen"
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--bg-secondary)]/95 hover:bg-[var(--bg-tertiary)] border border-[var(--border-strong)] text-[11px] font-medium text-[var(--text-primary)] shadow-sm backdrop-blur-sm transition-colors"
      >
        <Maximize2 className="w-3.5 h-3.5 text-cyan-400" />
        Fit to Screen
      </button>
    </Panel>
  );
}

export function DependencyGraphCanvas({
  nodes,
  edges,
  modifiedPaths = [],
  directPaths = [],
  transitivePaths = [],
  selectedNodeId,
  onSelectNode,
  height = '560px',
}: {
  nodes: GraphNodeData[];
  edges: GraphEdgeData[];
  modifiedPaths?: string[];
  directPaths?: string[];
  transitivePaths?: string[];
  selectedNodeId?: string | null;
  onSelectNode?: (nodeId: string) => void;
  height?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  const { flowNodes, flowEdges, layoutSignature } = useMemo(() => {
    const modSet = new Set(modifiedPaths);
    const directSet = new Set(directPaths);
    const transSet = new Set(transitivePaths);

    const adjacency = new Map<string, Set<string>>();
    for (const n of nodes) {
      adjacency.set(n.path, new Set());
    }
    for (const e of edges) {
      adjacency.get(e.source)?.add(e.target);
      adjacency.get(e.target)?.add(e.source);
    }

    const activeFocusSet = selectedNodeId
      ? new Set([selectedNodeId, ...(adjacency.get(selectedNodeId) || [])])
      : null;

    // Group nodes into architectural tiers and wrap wide tiers into balanced sub-rows
    const tiers = new Map<number, GraphNodeData[]>();
    for (const n of nodes) {
      const tier = ROLE_TIER[n.moduleRole] ?? 3;
      const list = tiers.get(tier) || [];
      list.push(n);
      tiers.set(tier, list);
    }

    const sortedTiers = Array.from(tiers.keys()).sort((a, b) => a - b);
    const maxPerRow = Math.max(3, Math.min(6, Math.ceil(Math.sqrt(Math.max(nodes.length, 1)) * 1.25)));
    const spacingX = 292;
    const subRowGapY = 142;
    const tierGapY = 58;

    const placedX = new Map<string, number>();
    const builtNodes: Node<CustomFileNodeData>[] = [];
    let currentY = 0;

    sortedTiers.forEach((tier, tierIdx) => {
      if (tierIdx > 0) {
        currentY += tierGapY;
      }
      const ordered = orderNodesByConnectivity(tiers.get(tier) || [], adjacency, placedX);
      const subRowCount = Math.max(1, Math.ceil(ordered.length / maxPerRow));
      const balancedChunkSize = Math.ceil(ordered.length / subRowCount);

      for (let subIdx = 0; subIdx < subRowCount; subIdx++) {
        const chunk = ordered.slice(subIdx * balancedChunkSize, (subIdx + 1) * balancedChunkSize);
        const staggerX = subRowCount > 1 && subIdx % 2 === 1 ? spacingX * 0.32 : 0;
        const startX = -((chunk.length - 1) * spacingX) / 2 + staggerX;

        chunk.forEach((n, colIdx) => {
          const x = startX + colIdx * spacingX;
          const y = currentY;
          placedX.set(n.path, x);

          let status: NodeVisualStatus = 'normal';
          if (modSet.has(n.path)) status = 'modified';
          else if (directSet.has(n.path)) status = 'direct';
          else if (transSet.has(n.path)) status = 'transitive';
          else if (n.isTest) status = 'test';

          const parts = n.path.split('/');
          const dir = parts.length > 1 ? parts.slice(0, -1).join('/') : '';

          builtNodes.push({
            id: n.path,
            type: 'fileNode',
            position: { x, y },
            data: {
              label: n.name,
              fullPath: n.path,
              dir,
              role: n.moduleRole,
              linesOfCode: n.linesOfCode,
              status,
              selected: selectedNodeId === n.path,
              dimmed: Boolean(activeFocusSet && !activeFocusSet.has(n.path)),
            },
          });
        });

        currentY += subRowGapY;
      }
    });

    const seenEdgeIds = new Set<string>();
    const builtEdges: Edge[] = [];
    for (const e of edges) {
      const dedupKey = `${e.source}->${e.target}`;
      if (seenEdgeIds.has(dedupKey)) continue;
      seenEdgeIds.add(dedupKey);

      const touchesSelected = selectedNodeId
        ? e.source === selectedNodeId || e.target === selectedNodeId
        : false;
      const touchesChanged = modSet.has(e.target) || touchesSelected;
      const touchesAffected = directSet.has(e.source) || transSet.has(e.source);

      let stroke = '#52525b';
      let strokeWidth = 1.5;
      let animated = false;
      let opacity = selectedNodeId ? 0.25 : 0.78;

      if (touchesChanged) {
        stroke = '#8B5CF6';
        strokeWidth = 2.4;
        animated = true;
        opacity = 1;
      } else if (touchesAffected) {
        stroke = '#06B6D4';
        strokeWidth = 2;
        opacity = 0.95;
      }

      builtEdges.push({
        id: dedupKey,
        source: e.source,
        target: e.target,
        type: 'default',
        animated,
        style: {
          stroke,
          strokeWidth,
          opacity,
          strokeDasharray: e.confidence === 'inferred' ? '5 4' : undefined,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: stroke,
          width: 15,
          height: 15,
        },
      });
    }

    const sig = `${nodes.map((n) => n.path).sort().join('|')}::${edges.length}`;
    return { flowNodes: builtNodes, flowEdges: builtEdges, layoutSignature: sig };
  }, [nodes, edges, modifiedPaths, directPaths, transitivePaths, selectedNodeId]);

  return (
    <div
      ref={containerRef}
      style={{ height }}
      className="w-full min-h-[380px] rounded-xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-primary)] relative"
    >
      <ReactFlowProvider>
        <ReactFlow
          nodes={flowNodes}
          edges={flowEdges}
          nodeTypes={nodeTypes}
          onNodeClick={(_, node) => onSelectNode?.(node.id)}
          fitView
          fitViewOptions={{ padding: 0.16, maxZoom: 1.1 }}
          minZoom={0.12}
          maxZoom={2.2}
          panOnDrag
          zoomOnScroll
        >
          <Background color="#1e2230" gap={22} size={1} />
          <Controls showInteractive={false} />
          <MiniMap
            pannable
            zoomable
            nodeColor={(n) => {
              const st = (n.data as CustomFileNodeData | undefined)?.status;
              if (st === 'modified') return '#8B5CF6';
              if (st === 'direct') return '#F59E0B';
              if (st === 'transitive') return '#06B6D4';
              if (st === 'test') return '#10B981';
              return '#52525b';
            }}
          />
          <GraphViewportController layoutSignature={layoutSignature} containerRef={containerRef} />
        </ReactFlow>
      </ReactFlowProvider>
    </div>
  );
}
