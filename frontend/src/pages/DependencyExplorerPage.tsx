import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FolderGit2, Network, Search } from 'lucide-react';
import { extractErrorMessage, repoApi } from '../api/client';
import { DependencyGraphCanvas } from '../components/graphs/DependencyGraphCanvas';
import { ConfidenceBadge, DemoBadge, RoleBadge } from '../components/ui/Badges';
import { Card, EmptyState, LoadingState } from '../components/ui/Common';
import { useAuth } from '../context/AuthContext';
import { GraphEdgeData, GraphNodeData, Repository } from '../types';

export function DependencyExplorerPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { notify } = useAuth();
  const [repos, setRepos] = useState<Repository[]>([]);
  const [selectedRepoId, setSelectedRepoId] = useState<string>(searchParams.get('repo') || '');
  const [nodes, setNodes] = useState<GraphNodeData[]>([]);
  const [edges, setEdges] = useState<GraphEdgeData[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [filterText, setFilterText] = useState('');
  const [loading, setLoading] = useState(true);
  const [graphLoading, setGraphLoading] = useState(false);

  useEffect(() => {
    repoApi
      .list()
      .then((list) => {
        setRepos(list);
        if (!selectedRepoId && list.length > 0) {
          const scanned = list.find((r) => r.scannedFileCount > 0) || list[0];
          setSelectedRepoId(scanned._id);
        }
      })
      .catch((err) => notify('error', extractErrorMessage(err, 'Failed to load repositories')))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedRepoId) return;
    setSearchParams({ repo: selectedRepoId }, { replace: true });
    setGraphLoading(true);
    setSelectedNodeId(null);
    repoApi
      .graph(selectedRepoId)
      .then((res) => {
        setNodes(res.nodes);
        setEdges(res.edges);
      })
      .catch((err) => notify('error', extractErrorMessage(err, 'Failed to load dependency graph')))
      .finally(() => setGraphLoading(false));
  }, [selectedRepoId]);

  const filteredNodes = useMemo(() => {
    if (!filterText.trim()) return nodes;
    const q = filterText.toLowerCase();
    return nodes.filter((n) => n.path.toLowerCase().includes(q));
  }, [nodes, filterText]);

  const filteredNodeSet = useMemo(() => new Set(filteredNodes.map((n) => n.path)), [filteredNodes]);

  const filteredEdges = useMemo(
    () => edges.filter((e) => filteredNodeSet.has(e.source) && filteredNodeSet.has(e.target)),
    [edges, filteredNodeSet]
  );

  // Highlight direct & transitive dependents when a node is clicked
  const { directDependents, transitiveDependents, outgoingDeps } = useMemo(() => {
    if (!selectedNodeId) {
      return { directDependents: [], transitiveDependents: [], outgoingDeps: [] };
    }

    const outgoing = edges.filter((e) => e.source === selectedNodeId).map((e) => e.target);
    const revAdj = new Map<string, string[]>();
    for (const e of edges) {
      const list = revAdj.get(e.target) || [];
      list.push(e.source);
      revAdj.set(e.target, list);
    }

    const direct = Array.from(new Set(revAdj.get(selectedNodeId) || []));
    const seen = new Set<string>([selectedNodeId, ...direct]);
    const queue = [...direct];
    const transitive: string[] = [];

    while (queue.length > 0) {
      const curr = queue.shift()!;
      for (const next of revAdj.get(curr) || []) {
        if (!seen.has(next)) {
          seen.add(next);
          transitive.push(next);
          queue.push(next);
        }
      }
    }

    return {
      directDependents: direct,
      transitiveDependents: transitive,
      outgoingDeps: Array.from(new Set(outgoing)),
    };
  }, [selectedNodeId, edges]);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.path === selectedNodeId) || null,
    [nodes, selectedNodeId]
  );

  const activeRepo = repos.find((r) => r._id === selectedRepoId);

  if (loading) return <LoadingState message="Loading Dependency Explorer..." />;

  if (repos.length === 0) {
    return (
      <EmptyState
        icon={<FolderGit2 className="w-6 h-6" />}
        title="No repositories connected"
        description="Connect and scan a GitHub repository (or load the Demo Repository) to explore its verified dependency graph."
        action={
          <Link
            to="/app/repositories"
            className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium"
          >
            Go to Repositories
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Dependency Explorer
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Click any module node to trace direct importers, transitive dependents, and verified imports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedRepoId}
            onChange={(e) => setSelectedRepoId(e.target.value)}
            className="px-3 py-2 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)]"
          >
            {repos.map((r) => (
              <option key={r._id} value={r._id}>
                {r.fullName} {r.isDemo ? '(Demo)' : ''} — {r.scannedFileCount} files
              </option>
            ))}
          </select>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filter nodes by path..."
              className="pl-8 pr-3 py-2 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-xs focus:border-violet-500 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-secondary)]">
        {activeRepo?.isDemo && <DemoBadge />}
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm border border-violet-500 bg-violet-500/30" />
          Selected / Focal Module
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm border border-amber-400 bg-amber-400/30" />
          Direct Dependent (1-hop)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm border border-cyan-400 bg-cyan-400/30" />
          Transitive Dependent (N-hop)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 border-t-2 border-violet-400" />
          Confirmed Edge
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 border-t-2 border-dashed border-cyan-400" />
          Inferred Alias / Dynamic Edge
        </span>
      </div>

      {graphLoading ? (
        <LoadingState message="Building interactive dependency graph..." />
      ) : nodes.length === 0 ? (
        <EmptyState
          icon={<Network className="w-6 h-6" />}
          title="No parsed modules yet"
          description="This repository has not been scanned yet. Scan it in Repositories to generate its AST dependency graph."
          action={
            <Link
              to="/app/repositories"
              className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium"
            >
              Scan Repository
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <div className="xl:col-span-8">
            {filteredNodes.length === 0 ? (
              <Card className="h-[420px] flex flex-col items-center justify-center text-center p-6">
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  No modules match "{filterText}"
                </p>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  Try clearing the search filter to view all {nodes.length} parsed modules.
                </p>
                <button
                  type="button"
                  onClick={() => setFilterText('')}
                  className="mt-4 px-3.5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium"
                >
                  Clear Filter
                </button>
              </Card>
            ) : (
              <DependencyGraphCanvas
                nodes={filteredNodes}
                edges={filteredEdges}
                modifiedPaths={selectedNodeId ? [selectedNodeId] : []}
                directPaths={directDependents}
                transitivePaths={transitiveDependents}
                selectedNodeId={selectedNodeId}
                onSelectNode={(nodeId) =>
                  setSelectedNodeId((prev) => (prev === nodeId ? null : nodeId))
                }
                height="clamp(380px, 64vh, 620px)"
              />
            )}
          </div>

          <Card className="xl:col-span-4 p-5 flex flex-col max-h-[620px] overflow-y-auto">
            {!selectedNode ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-12">
                <Network className="w-8 h-8 text-violet-400 mb-3" />
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Select a Module Node
                </h3>
                <p className="text-xs text-[var(--text-muted)] mt-1 max-w-xs">
                  Click any node on the graph to highlight its direct and transitive dependents and inspect exported symbols.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <RoleBadge role={selectedNode.moduleRole} />
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-[var(--text-muted)]">
                        {selectedNode.linesOfCode} LOC · Complexity {selectedNode.complexity}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedNodeId(null)}
                        className="text-[11px] text-violet-400 hover:text-violet-300 underline"
                      >
                        Reset
                      </button>
                    </div>
                  </div>
                  <h3 className="mt-2 text-sm font-mono font-semibold text-[var(--text-primary)] break-all">
                    {selectedNode.path}
                  </h3>
                </div>

                <div className="border-t border-[var(--border-subtle)] pt-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-amber-300 mb-2">
                    Direct Dependents ({directDependents.length})
                  </h4>
                  {directDependents.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)]">No internal modules import this file.</p>
                  ) : (
                    <div className="space-y-1">
                      {directDependents.map((p) => (
                        <button
                          key={p}
                          onClick={() => setSelectedNodeId(p)}
                          className="w-full text-left px-2.5 py-1.5 rounded bg-[var(--bg-tertiary)] hover:bg-amber-500/10 text-xs font-mono text-[var(--text-primary)] truncate"
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="border-t border-[var(--border-subtle)] pt-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-cyan-300 mb-2">
                    Transitive Dependents ({transitiveDependents.length})
                  </h4>
                  {transitiveDependents.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)]">No transitive downstream callers.</p>
                  ) : (
                    <div className="space-y-1 max-h-32 overflow-y-auto">
                      {transitiveDependents.map((p) => (
                        <button
                          key={p}
                          onClick={() => setSelectedNodeId(p)}
                          className="w-full text-left px-2.5 py-1.5 rounded bg-[var(--bg-tertiary)] hover:bg-cyan-500/10 text-xs font-mono text-[var(--text-secondary)] truncate"
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="border-t border-[var(--border-subtle)] pt-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-violet-300 mb-2">
                    Imports Used ({outgoingDeps.length})
                  </h4>
                  {outgoingDeps.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)]">No internal imports.</p>
                  ) : (
                    <div className="space-y-1">
                      {outgoingDeps.map((p) => {
                        const edge = edges.find((e) => e.source === selectedNode.path && e.target === p);
                        return (
                          <div
                            key={p}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[var(--bg-tertiary)] text-xs"
                          >
                            <button
                              onClick={() => setSelectedNodeId(p)}
                              className="font-mono text-cyan-300 hover:underline truncate"
                            >
                              {p}
                            </button>
                            {edge && <ConfidenceBadge confidence={edge.confidence} />}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="border-t border-[var(--border-subtle)] pt-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2">
                    Exported Symbols ({selectedNode.exports.length})
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedNode.exports.length === 0 ? (
                      <span className="text-xs text-[var(--text-muted)]">None</span>
                    ) : (
                      selectedNode.exports.map((sym) => (
                        <span
                          key={sym}
                          className="px-2 py-0.5 rounded bg-violet-500/10 border border-violet-500/25 text-violet-300 text-xs font-mono"
                        >
                          {sym}
                        </span>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
