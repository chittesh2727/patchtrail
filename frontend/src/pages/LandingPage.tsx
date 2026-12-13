import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  FileCheck2,
  GitBranch,
  GitPullRequestDraft,
  Lock,
  Network,
  ShieldAlert,
  Sparkles,
  Terminal,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { repoApi } from '../api/client';
import { Logo } from '../components/ui/Logo';

export function LandingPage() {
  const { user, loginDemo, notify } = useAuth();
  const navigate = useNavigate();
  const [launchingDemo, setLaunchingDemo] = useState(false);

  const handleAnalyzeRepoCta = () => {
    navigate(user ? '/app/repositories' : '/auth');
  };

  const handleLaunchDemo = async () => {
    setLaunchingDemo(true);
    try {
      if (!user) {
        await loginDemo();
      }
      await repoApi.createDemo();
      navigate('/app/overview');
    } catch {
      notify('error', 'Could not launch demo workspace. Please check API connection.');
    } finally {
      setLaunchingDemo(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-zinc-800/80 bg-[#09090B]/85 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link to="/">
            <Logo size="md" />
          </Link>
          <nav className="hidden md:flex items-center gap-7 text-sm text-zinc-400">
            <a href="#features" className="hover:text-white transition-colors">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-white transition-colors">
              How It Works
            </a>
            <a href="#benefits" className="hover:text-white transition-colors">
              Developer Benefits
            </a>
          </nav>
          <div className="flex items-center gap-3">
            {user ? (
              <Link
                to="/app/overview"
                className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-sm font-medium text-white transition-colors"
              >
                Open Dashboard
              </Link>
            ) : (
              <>
                <Link
                  to="/auth"
                  className="px-3.5 py-2 rounded-lg text-sm font-medium text-zinc-300 hover:text-white transition-colors"
                >
                  Sign In
                </Link>
                <button
                  onClick={handleLaunchDemo}
                  disabled={launchingDemo}
                  className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-60 text-sm font-medium text-white transition-colors"
                >
                  {launchingDemo ? 'Starting Demo...' : 'Try Demo'}
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden pt-16 pb-20 sm:pt-24 sm:pb-28">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[720px] h-[360px] bg-violet-600/15 blur-[130px] rounded-full" />
          <div className="absolute top-28 right-1/4 w-[380px] h-[260px] bg-cyan-500/10 blur-[120px] rounded-full" />
        </div>

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-zinc-900 border border-zinc-800 text-xs text-zinc-300 mb-6">
            <span className="w-2 h-2 rounded-full bg-cyan-400" />
            <span>Static AST Dependency Graph + Pull Request Blast Radius</span>
          </div>

          <h1 className="text-4xl sm:text-6xl font-bold tracking-tight text-white max-w-4xl mx-auto leading-[1.08]">
            Know What Your Code Change{' '}
            <span className="bg-gradient-to-r from-violet-400 via-blue-400 to-cyan-400 bg-clip-text text-transparent">
              Can Break.
            </span>
          </h1>

          <p className="mt-6 text-base sm:text-lg text-zinc-400 max-w-2xl mx-auto leading-relaxed">
            PatchTrail analyzes GitHub repositories using real AST parsing to uncover direct and
            transitive module dependencies, estimate pull request risk, and issue verifiable{' '}
            <span className="text-zinc-200 font-medium">Change Impact Passports</span> before you merge.
          </p>

          <div className="mt-9 flex flex-wrap items-center justify-center gap-3.5">
            <button
              onClick={handleAnalyzeRepoCta}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-medium text-sm shadow-lg shadow-violet-600/25 transition-all"
            >
              Analyze Your Repository
              <ArrowRight className="w-4 h-4" />
            </button>
            <a
              href="#features"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 font-medium text-sm transition-colors"
            >
              Explore Features
            </a>
            <button
              onClick={handleLaunchDemo}
              disabled={launchingDemo}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 font-medium text-sm transition-colors"
            >
              <Zap className="w-4 h-4" />
              {launchingDemo ? 'Provisioning Demo...' : 'Launch Interactive Demo'}
            </button>
          </div>

          {/* Product Dashboard Preview */}
          <div className="mt-16 max-w-5xl mx-auto rounded-2xl border border-zinc-800 bg-[#0F1015] shadow-2xl overflow-hidden text-left">
            <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between bg-[#12141C]">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500/70" />
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500/70" />
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/70" />
                <span className="ml-3 text-xs font-mono text-zinc-400">
                  patchtrail.dev / impact / PR #42 — authService.ts
                </span>
              </div>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-orange-500/15 text-orange-300 border border-orange-500/30">
                Risk Score: 71 / 100 (High)
              </span>
            </div>

            <div className="grid md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-zinc-800">
              {/* Simulated Dependency Tree */}
              <div className="md:col-span-7 p-6 bg-[#0B0C10]">
                <p className="text-xs font-mono uppercase tracking-wider text-zinc-500 mb-4">
                  Verified Static Impact Map
                </p>
                <div className="space-y-3 font-mono text-xs">
                  <div className="p-3 rounded-lg border border-violet-500/60 bg-violet-950/30 flex items-center justify-between">
                    <div>
                      <span className="text-violet-300 font-semibold">src/services/authService.ts</span>
                      <span className="ml-2 text-zinc-400">modified (+24 / -9)</span>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-violet-600 text-white text-[10px]">
                      CHANGED
                    </span>
                  </div>

                  <div className="pl-6 border-l border-zinc-800 space-y-2.5">
                    {[
                      {
                        file: 'src/controllers/authController.ts',
                        depth: 'Direct (d=1)',
                        role: 'controller',
                      },
                      {
                        file: 'src/services/userService.ts',
                        depth: 'Direct (d=1)',
                        role: 'service',
                      },
                      {
                        file: 'src/controllers/profileController.ts',
                        depth: 'Transitive (d=2)',
                        role: 'controller',
                      },
                      {
                        file: 'src/services/cartService.ts',
                        depth: 'Transitive (d=2)',
                        role: 'service',
                      },
                      {
                        file: 'src/controllers/orderController.ts',
                        depth: 'Transitive (d=3)',
                        role: 'controller',
                      },
                    ].map((node) => (
                      <div
                        key={node.file}
                        className="p-2.5 rounded-lg border border-zinc-800 bg-zinc-900/70 flex items-center justify-between"
                      >
                        <span className="text-zinc-200">{node.file}</span>
                        <div className="flex items-center gap-2">
                          <span className="text-zinc-500">{node.role}</span>
                          <span className="px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/25 text-[10px]">
                            {node.depth}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Risk Breakdown & Passport */}
              <div className="md:col-span-5 p-6 space-y-5">
                <div>
                  <p className="text-xs font-mono uppercase tracking-wider text-zinc-500 mb-3">
                    Explainable Risk Breakdown
                  </p>
                  <div className="space-y-3">
                    {[
                      { name: 'Dependency Impact (35%)', score: 78, bar: 'bg-violet-500' },
                      { name: 'Module Criticality (30%)', score: 86, bar: 'bg-blue-500' },
                      { name: 'Test Coverage (20% · Unknown)', score: 45, bar: 'bg-amber-500' },
                      { name: 'Code Complexity (15%)', score: 52, bar: 'bg-cyan-500' },
                    ].map((item) => (
                      <div key={item.name}>
                        <div className="flex justify-between text-xs mb-1">
                          <span className="text-zinc-300">{item.name}</span>
                          <span className="font-mono text-zinc-400">{item.score}/100</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                          <div className={`h-full rounded-full ${item.bar}`} style={{ width: `${item.score}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="p-3.5 rounded-lg bg-zinc-900/80 border border-zinc-800 text-xs space-y-2">
                  <div className="flex items-center gap-2 text-cyan-400 font-medium">
                    <FileCheck2 className="w-4 h-4" />
                    Change Impact Passport Ready
                  </div>
                  <p className="text-zinc-400 leading-relaxed">
                    2 linked tests detected (`authService.test.ts`, `orderFlow.test.ts`). Grounded
                    reviewer checklist & PDF export generated.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="py-20 border-t border-zinc-900 bg-[#0B0C10]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-mono uppercase tracking-widest text-violet-400">
              Platform Capabilities
            </p>
            <h2 className="mt-2 text-3xl font-bold text-white">
              Built for high-confidence pull request reviews
            </h2>
            <p className="mt-3 text-zinc-400 text-sm sm:text-base">
              Every insight is anchored in verifiable AST static analysis — never guessed dependencies or fabricated coverage numbers.
            </p>
          </div>

          <div className="mt-12 grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[
              {
                icon: Network,
                title: 'Interactive Dependency Graph',
                desc: 'Explore verified file-to-file imports, re-exports, and path aliases on an interactive React Flow canvas.',
              },
              {
                icon: GitPullRequestDraft,
                title: 'PR & Branch Blast Radius',
                desc: 'Select any GitHub Pull Request or branch diff to trace direct and transitive downstream callers.',
              },
              {
                icon: ShieldAlert,
                title: 'Explainable Risk Scoring',
                desc: 'Weighted 0–100 model across Dependency Impact, Module Criticality, Test Signals, and Complexity.',
              },
              {
                icon: Sparkles,
                title: 'Grounded AI Explainer',
                desc: 'Plain-English risk explanations and reviewer checklists strictly constrained to verified static findings.',
              },
              {
                icon: FileCheck2,
                title: 'Change Impact Passports',
                desc: 'Downloadable PDF & web reports capturing modified files, impact paths, tests, and sign-off checklists.',
              },
              {
                icon: Lock,
                title: 'Zero-Execution Security',
                desc: 'Untrusted repository code is parsed statically via TypeScript AST APIs and never executed on the server.',
              },
            ].map((f) => {
              const Icon = f.icon;
              return (
                <div
                  key={f.title}
                  className="p-6 rounded-xl bg-[#0F1015] border border-zinc-800/90 hover:border-violet-500/40 transition-colors"
                >
                  <div className="w-10 h-10 rounded-lg bg-violet-500/10 border border-violet-500/25 flex items-center justify-center text-violet-400 mb-4">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-base font-semibold text-white">{f.title}</h3>
                  <p className="mt-2 text-sm text-zinc-400 leading-relaxed">{f.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="py-20 border-t border-zinc-900">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto">
            <p className="text-xs font-mono uppercase tracking-widest text-cyan-400">Workflow</p>
            <h2 className="mt-2 text-3xl font-bold text-white">How PatchTrail Works</h2>
          </div>

          <div className="mt-12 grid md:grid-cols-4 gap-5">
            {[
              {
                step: '01',
                title: 'Connect Repository',
                desc: 'Paste any public GitHub URL or configure an encrypted personal token for private access.',
              },
              {
                step: '02',
                title: 'Parse Source AST',
                desc: 'PatchTrail scans JS/TS source files, resolves relative & tsconfig paths, and builds a verified graph.',
              },
              {
                step: '03',
                title: 'Analyze PR / Diff',
                desc: 'Select a Pull Request or branch comparison to calculate direct, transitive, and test impacts.',
              },
              {
                step: '04',
                title: 'Export Passport',
                desc: 'Review the explainable risk score, run suggested tests, and export the Change Impact Passport PDF.',
              },
            ].map((item) => (
              <div key={item.step} className="p-5 rounded-xl bg-[#0F1015] border border-zinc-800">
                <span className="text-xs font-mono text-violet-400 font-semibold">{item.step}</span>
                <h3 className="mt-2 text-base font-semibold text-white">{item.title}</h3>
                <p className="mt-2 text-sm text-zinc-400 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Developer Benefits */}
      <section id="benefits" className="py-20 border-t border-zinc-900 bg-[#0B0C10]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid lg:grid-cols-2 gap-10 items-center">
          <div>
            <p className="text-xs font-mono uppercase tracking-widest text-blue-400">
              Engineering Velocity
            </p>
            <h2 className="mt-2 text-3xl font-bold text-white">
              Ship faster without silent regressions
            </h2>
            <p className="mt-4 text-zinc-400 text-sm sm:text-base leading-relaxed">
              Onboard onto unfamiliar codebases in minutes, spot cross-module coupling before code review, and document change safety with zero manual diagramming.
            </p>
            <ul className="mt-6 space-y-3 text-sm text-zinc-300">
              {[
                'Distinguishes confirmed static imports from inferred aliases',
                'Never fabricates test coverage — clearly surfaces unknowns',
                'Works with or without an external AI key via Rule-Based Mode',
                'Compares historical Change Impact Passports across commits',
              ].map((benefit) => (
                <li key={benefit} className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                  <span>{benefit}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="p-6 rounded-2xl border border-zinc-800 bg-[#0F1015] space-y-4">
            <div className="flex items-center gap-2 text-xs font-mono text-zinc-400">
              <Terminal className="w-4 h-4 text-violet-400" />
              <span>patchtrail-analyzer · verified-output</span>
            </div>
            <pre className="text-xs font-mono text-zinc-300 overflow-x-auto leading-relaxed bg-[#09090B] p-4 rounded-xl border border-zinc-800/80">
{`{
  "pullRequest": "#42 feat/session-claims-v2",
  "modified": ["src/services/authService.ts"],
  "directImpact": ["authController.ts", "userService.ts"],
  "transitiveImpact": ["profileController.ts", "cartService.ts", "orderController.ts"],
  "relatedTests": ["tests/authService.test.ts", "tests/orderFlow.test.ts"],
  "riskScore": 71,
  "severity": "High",
  "coverageStatus": "unknown (static test links only)"
}`}
            </pre>
            <div className="flex items-center justify-between pt-2">
              <span className="text-xs text-zinc-500 flex items-center gap-1.5">
                <GitBranch className="w-3.5 h-3.5" /> Real AST analysis · TypeScript Compiler API
              </span>
              <button
                onClick={handleAnalyzeRepoCta}
                className="text-xs font-medium text-violet-400 hover:text-violet-300"
              >
                Start analyzing →
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-zinc-900 py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500">
          <div className="flex items-center gap-3">
            <Logo size="sm" />
            <span>· Know What Your Code Change Can Break.</span>
          </div>
          <p>© {new Date().getFullYear()} PatchTrail Platform. Static Analysis & Impact Intelligence.</p>
        </div>
      </footer>
    </div>
  );
}
