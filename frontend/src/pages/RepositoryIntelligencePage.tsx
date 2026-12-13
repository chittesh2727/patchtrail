import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Code2,
  FileCode,
  Folder,
  Loader2,
  Play,
  Search,
} from 'lucide-react';
import { extractErrorMessage, repoApi } from '../api/client';
import { ConfidenceBadge, DemoBadge, RoleBadge, StatusBadge } from '../components/ui/Badges';
import { Card, LoadingState } from '../components/ui/Common';
import { useAuth } from '../context/AuthContext';
import { FileTreeEntry, ParsedFile, Repository } from '../types';

interface FolderNode {
  name: string;
  path: string;
  children: Map<string, FolderNode>;
  files: FileTreeEntry[];
}

function buildHierarchy(entries: FileTreeEntry[]): FolderNode {
  const root: FolderNode = { name: '', path: '', children: new Map(), files: [] };
  for (const entry of entries) {
    if (entry.type !== 'blob') continue;
    const parts = entry.path.split('/');
    let curr = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const seg = parts[i];
      if (!curr.children.has(seg)) {
        curr.children.set(seg, {
          name: seg,
          path: parts.slice(0, i + 1).join('/'),
          children: new Map(),
          files: [],
        });
      }
      curr = curr.children.get(seg)!;
    }
    curr.files.push(entry);
  }
  return root;
}

export function RepositoryIntelligencePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { notify } = useAuth();
  const [repo, setRepo] = useState<Repository | null>(null);
  const [parsedFiles, setParsedFiles] = useState<ParsedFile[]>([]);
  const [selectedFile, setSelectedFile] = useState<ParsedFile | null>(null);
  const [loading, setLoading] = useState(true);
  const [fileLoading, setFileLoading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [search, setSearch] = useState('');
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set(['src', 'tests']));

  const loadAll = async () => {
    if (!id) return;
    setLoading(true);
    try {
      const [repoData, filesData] = await Promise.all([repoApi.get(id), repoApi.files(id)]);
      setRepo(repoData);
      setParsedFiles(filesData.parsedFiles);
      if (filesData.parsedFiles.length > 0 && !selectedFile) {
        selectParsedFile(id, filesData.parsedFiles[0].path);
      }
    } catch (err) {
      notify('error', extractErrorMessage(err, 'Failed to load repository intelligence'));
    } finally {
      setLoading(false);
    }
  };

  const selectParsedFile = async (repoId: string, filePath: string) => {
    setFileLoading(true);
    try {
      const detail = await repoApi.fileDetail(repoId, filePath);
      setSelectedFile(detail);
    } catch (err) {
      notify('error', extractErrorMessage(err, 'File preview unavailable (outside JS/TS scan scope)'));
    } finally {
      setFileLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [id]);

  const handleScan = async () => {
    if (!id) return;
    setScanning(true);
    try {
      await repoApi.analyze(id);
      notify('success', 'Repository scan completed');
      await loadAll();
    } catch (err) {
      notify('error', extractErrorMessage(err, 'Scan failed'));
    } finally {
      setScanning(false);
    }
  };

  const parsedMap = useMemo(
    () => new Map(parsedFiles.map((f) => [f.path, f])),
    [parsedFiles]
  );

  const filteredTreeEntries = useMemo(() => {
    const entries = repo?.fileTree || [];
    if (!search.trim()) return entries;
    const q = search.toLowerCase();
    return entries.filter((e) => e.type === 'blob' && e.path.toLowerCase().includes(q));
  }, [repo?.fileTree, search]);

  const hierarchy = useMemo(() => buildHierarchy(filteredTreeEntries), [filteredTreeEntries]);

  const toggleFolder = (folderPath: string) => {
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(folderPath)) next.delete(folderPath);
      else next.add(folderPath);
      return next;
    });
  };

  const renderFolder = (node: FolderNode, depth = 0) => {
    const folders = Array.from(node.children.values()).sort((a, b) => a.name.localeCompare(b.name));
    const files = [...node.files].sort((a, b) => a.name.localeCompare(b.name));

    return (
      <div className="space-y-0.5">
        {folders.map((folder) => {
          const isOpen = search.trim() ? true : expandedFolders.has(folder.path);
          return (
            <div key={folder.path}>
              <button
                onClick={() => toggleFolder(folder.path)}
                style={{ paddingLeft: `${depth * 12 + 8}px` }}
                className="w-full flex items-center gap-1.5 py-1.5 pr-2 rounded text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] text-left"
              >
                {isOpen ? (
                  <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                )}
                <Folder className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                <span className="truncate font-mono">{folder.name}</span>
              </button>
              {isOpen && renderFolder(folder, depth + 1)}
            </div>
          );
        })}

        {files.map((file) => {
          const isParsed = parsedMap.has(file.path);
          const isSelected = selectedFile?.path === file.path;
          return (
            <button
              key={file.path}
              onClick={() => id && isParsed && selectParsedFile(id, file.path)}
              disabled={!isParsed}
              style={{ paddingLeft: `${depth * 12 + 24}px` }}
              className={`w-full flex items-center justify-between gap-2 py-1.5 pr-2 rounded text-xs font-mono text-left transition-colors ${
                isSelected
                  ? 'bg-violet-600/20 text-violet-300 border border-violet-500/30'
                  : isParsed
                  ? 'text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)]'
                  : 'text-[var(--text-muted)] opacity-55 cursor-not-allowed'
              }`}
            >
              <span className="flex items-center gap-1.5 truncate">
                <FileCode className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span className="truncate">{file.name}</span>
              </span>
              {!isParsed && <span className="text-[10px]">unparsed</span>}
            </button>
          );
        })}
      </div>
    );
  };

  if (loading) return <LoadingState message="Loading Repository Intelligence..." />;
  if (!repo) return null;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <Link
            to="/app/repositories"
            className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Repositories
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold text-[var(--text-primary)]">{repo.fullName}</h1>
            <StatusBadge status={repo.analysisStatus} />
            {repo.isDemo && <DemoBadge />}
          </div>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Branch: <span className="font-mono">{repo.defaultBranch}</span> ·{' '}
            {repo.scannedFileCount} parsed modules · {repo.edgeCount} verified dependency edges
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleScan}
            disabled={scanning}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-60 text-white text-xs font-medium"
          >
            {scanning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            {repo.scannedFileCount > 0 ? 'Re-Scan AST' : 'Scan Repository'}
          </button>
          <button
            onClick={() => navigate(`/app/dependencies?repo=${repo._id}`)}
            className="px-3.5 py-2 rounded-lg border border-[var(--border-strong)] hover:bg-[var(--bg-tertiary)] text-xs font-medium"
          >
            Open Dependency Graph
          </button>
        </div>
      </div>

      {/* Languages & Summary */}
      {repo.languages && repo.languages.length > 0 && (
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-2.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Detected Languages
            </span>
            <div className="flex flex-wrap gap-3 text-xs">
              {repo.languages.map((l) => (
                <span key={l.language} className="text-[var(--text-secondary)]">
                  <strong className="text-[var(--text-primary)]">{l.language}</strong> {l.percentage}% ({l.files})
                </span>
              ))}
            </div>
          </div>
          <div className="h-2 w-full rounded-full bg-[var(--bg-tertiary)] overflow-hidden flex">
            {repo.languages.map((l, idx) => {
              const palette = ['bg-violet-500', 'bg-blue-500', 'bg-cyan-500', 'bg-emerald-500', 'bg-amber-500'];
              return (
                <div
                  key={l.language}
                  className={palette[idx % palette.length]}
                  style={{ width: `${Math.max(l.percentage, 3)}%` }}
                  title={`${l.language}: ${l.percentage}%`}
                />
              );
            })}
          </div>
        </Card>
      )}

      {/* Main Split: File Explorer + Source & AST Metadata */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-4 p-4 flex flex-col max-h-[680px]">
          <div className="relative mb-3">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter files..."
              className="w-full pl-8 pr-3 py-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-xs focus:border-violet-500 focus:outline-none"
            />
          </div>
          <div className="flex-1 overflow-y-auto pr-1">
            {filteredTreeEntries.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] text-center py-8">
                {repo.scannedFileCount === 0
                  ? 'Click "Scan Repository" above to load and parse the file tree.'
                  : 'No matching files found.'}
              </p>
            ) : (
              renderFolder(hierarchy)
            )}
          </div>
        </Card>

        <div className="lg:col-span-8 space-y-4">
          {fileLoading ? (
            <Card className="p-10">
              <LoadingState message="Loading file AST metadata..." />
            </Card>
          ) : !selectedFile ? (
            <Card className="p-10 text-center text-sm text-[var(--text-muted)]">
              Select a parsed JS/TS file from the explorer to view its source, imports, and exports.
            </Card>
          ) : (
            <>
              {/* Metadata & Imports/Exports */}
              <Card className="p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-mono font-semibold text-[var(--text-primary)]">
                      {selectedFile.path}
                    </h2>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      {selectedFile.language} · {selectedFile.linesOfCode} lines ·{' '}
                      {(selectedFile.size / 1024).toFixed(1)} KB · Cyclomatic complexity:{' '}
                      <strong className="text-[var(--text-primary)]">{selectedFile.complexity}</strong>
                    </p>
                  </div>
                  <RoleBadge role={selectedFile.moduleRole} />
                </div>

                <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-[var(--border-subtle)]">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2">
                      Exports ({selectedFile.exports.length})
                    </h3>
                    {selectedFile.exports.length === 0 ? (
                      <p className="text-xs text-[var(--text-muted)]">No explicit exports detected</p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {selectedFile.exports.map((exp) => (
                          <span
                            key={exp}
                            className="px-2 py-0.5 rounded bg-violet-500/10 border border-violet-500/25 text-violet-300 text-xs font-mono"
                          >
                            {exp}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2">
                      Imports ({selectedFile.imports.length})
                    </h3>
                    {selectedFile.imports.length === 0 ? (
                      <p className="text-xs text-[var(--text-muted)]">No imports detected</p>
                    ) : (
                      <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                        {selectedFile.imports.map((imp, idx) => (
                          <div
                            key={`${imp.specifier}-${idx}`}
                            className="flex items-center justify-between gap-2 text-xs p-1.5 rounded bg-[var(--bg-tertiary)]"
                          >
                            <button
                              type="button"
                              disabled={!imp.resolvedPath || !parsedMap.has(imp.resolvedPath)}
                              onClick={() =>
                                id && imp.resolvedPath && selectParsedFile(id, imp.resolvedPath)
                              }
                              className={`font-mono truncate text-left ${
                                imp.resolvedPath && parsedMap.has(imp.resolvedPath)
                                  ? 'text-cyan-300 hover:underline'
                                  : 'text-[var(--text-secondary)]'
                              }`}
                            >
                              {imp.resolvedPath || imp.specifier}
                            </button>
                            <ConfidenceBadge confidence={imp.confidence} />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </Card>

              {/* Read-Only Source Code Preview */}
              <Card className="overflow-hidden">
                <div className="px-4 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-tertiary)] flex items-center justify-between">
                  <span className="text-xs font-mono text-[var(--text-secondary)] flex items-center gap-1.5">
                    <Code2 className="w-3.5 h-3.5 text-violet-400" />
                    Read-Only Source Preview (Static Analysis Only)
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {selectedFile.linesOfCode} LOC
                  </span>
                </div>
                <pre className="p-4 text-xs font-mono text-zinc-200 bg-[#07080b] overflow-x-auto max-h-[420px] leading-relaxed">
                  {(selectedFile.content || '').split(/\r?\n/).map((line, i) => (
                    <div key={i} className="table-row">
                      <span className="table-cell select-none pr-4 text-right text-zinc-600 w-10">
                        {i + 1}
                      </span>
                      <span className="table-cell whitespace-pre">{line}</span>
                    </div>
                  ))}
                </pre>
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
