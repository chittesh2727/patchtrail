import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeftRight, Download, FileCheck2, Loader2 } from 'lucide-react';
import { extractErrorMessage, reportApi } from '../api/client';
import { DemoBadge, SeverityBadge } from '../components/ui/Badges';
import { Card, EmptyState, LoadingState } from '../components/ui/Common';
import { useAuth } from '../context/AuthContext';
import { Report } from '../types';

export function ReportsPage() {
  const { notify } = useAuth();
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [compareA, setCompareA] = useState<string>('');
  const [compareB, setCompareB] = useState<string>('');

  useEffect(() => {
    reportApi
      .list()
      .then((list) => {
        setReports(list);
        if (list.length >= 2) {
          setCompareA(list[0]._id);
          setCompareB(list[1]._id);
        }
      })
      .catch((err) => notify('error', extractErrorMessage(err, 'Failed to fetch reports')))
      .finally(() => setLoading(false));
  }, []);

  const handleDownloadPdf = async (report: Report) => {
    setDownloadingId(report._id);
    try {
      await reportApi.downloadPdf(report._id, `PatchTrail-Passport-${report._id.slice(-6)}.pdf`);
      notify('success', 'Change Impact Passport PDF downloaded');
    } catch (err) {
      notify('error', extractErrorMessage(err, 'Failed to download PDF'));
    } finally {
      setDownloadingId(null);
    }
  };

  if (loading) return <LoadingState message="Loading Change Impact Passports..." />;

  if (reports.length === 0) {
    return (
      <EmptyState
        icon={<FileCheck2 className="w-6 h-6" />}
        title="No Change Impact Passports generated yet"
        description="Run a Pull Request or branch comparison analysis in Change Impact Explorer to create a downloadable Passport."
        action={
          <Link
            to="/app/impact"
            className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium"
          >
            Analyze Pull Request
          </Link>
        }
      />
    );
  }

  const repA = reports.find((r) => r._id === compareA);
  const repB = reports.find((r) => r._id === compareB);
  const analysisA = repA && typeof repA.analysisId === 'object' ? repA.analysisId : null;
  const analysisB = repB && typeof repB.analysisId === 'object' ? repB.analysisId : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          Safety Reports — Change Impact Passports
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1">
          View, export as PDF, and compare historical Change Impact Passports across pull requests and commits.
        </p>
      </div>

      {/* Compare Two Passports */}
      {reports.length >= 2 && (
        <Card className="p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
            <ArrowLeftRight className="w-4 h-4 text-cyan-400" />
            Compare Two Analysis Reports
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <select
              value={compareA}
              onChange={(e) => setCompareA(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-xs"
            >
              {reports.map((r) => (
                <option key={r._id} value={r._id}>
                  A: {r.title} ({new Date(r.createdAt).toLocaleDateString()})
                </option>
              ))}
            </select>
            <select
              value={compareB}
              onChange={(e) => setCompareB(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-xs"
            >
              {reports.map((r) => (
                <option key={r._id} value={r._id}>
                  B: {r.title} ({new Date(r.createdAt).toLocaleDateString()})
                </option>
              ))}
            </select>
          </div>

          {analysisA && analysisB && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 text-xs">
              <div className="p-3 rounded-lg bg-[var(--bg-tertiary)] border border-[var(--border-subtle)]">
                <span className="text-[var(--text-muted)]">Risk Score Delta</span>
                <p className="mt-1 text-base font-bold text-[var(--text-primary)]">
                  {analysisA.riskScore ?? 0} vs {analysisB.riskScore ?? 0}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[var(--bg-tertiary)] border border-[var(--border-subtle)]">
                <span className="text-[var(--text-muted)]">Modified Files</span>
                <p className="mt-1 text-base font-bold text-[var(--text-primary)]">
                  {analysisA.modifiedFiles?.length ?? 0} vs {analysisB.modifiedFiles?.length ?? 0}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[var(--bg-tertiary)] border border-[var(--border-subtle)]">
                <span className="text-[var(--text-muted)]">Affected Modules</span>
                <p className="mt-1 text-base font-bold text-[var(--text-primary)]">
                  {analysisA.affectedFiles?.length ?? 0} vs {analysisB.affectedFiles?.length ?? 0}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[var(--bg-tertiary)] border border-[var(--border-subtle)]">
                <span className="text-[var(--text-muted)]">Severity</span>
                <p className="mt-1 text-sm font-semibold text-violet-300">
                  {analysisA.severity} vs {analysisB.severity}
                </p>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* Report Cards */}
      <div className="grid grid-cols-1 gap-4">
        {reports.map((rep) => {
          const analysis = typeof rep.analysisId === 'object' ? rep.analysisId : null;
          const repo = typeof rep.repositoryId === 'object' ? rep.repositoryId : null;
          const checkedCount = rep.testChecklist.filter((c) => c.checked).length;

          return (
            <Card key={rep._id} className="p-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Link
                      to={`/app/reports/${rep._id}`}
                      className="text-base font-semibold text-[var(--text-primary)] hover:text-violet-400 transition-colors"
                    >
                      {rep.title}
                    </Link>
                    {analysis?.severity && <SeverityBadge severity={analysis.severity} />}
                    {repo?.isDemo && <DemoBadge />}
                  </div>

                  <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
                    {rep.summary}
                  </p>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-muted)] pt-1">
                    <span>Risk: {analysis?.riskScore ?? '--'}/100</span>
                    <span>Modified: {analysis?.modifiedFiles?.length ?? 0}</span>
                    <span>Affected: {analysis?.affectedFiles?.length ?? 0}</span>
                    <span>
                      Checklist: {checkedCount}/{rep.testChecklist.length} verified
                    </span>
                    <span>Explainer: {rep.aiMode}</span>
                    <span>{new Date(rep.createdAt).toLocaleString()}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Link
                    to={`/app/reports/${rep._id}`}
                    className="px-3.5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium"
                  >
                    Open Passport
                  </Link>
                  <button
                    onClick={() => handleDownloadPdf(rep)}
                    disabled={downloadingId === rep._id}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--border-strong)] hover:bg-[var(--bg-tertiary)] text-xs font-medium text-[var(--text-primary)]"
                  >
                    {downloadingId === rep._id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5 text-cyan-400" />
                    )}
                    PDF
                  </button>
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
