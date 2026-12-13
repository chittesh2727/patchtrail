import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout';
import { LoadingState, ToastContainer } from './components/ui/Common';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AnalysisHistoryPage } from './pages/AnalysisHistoryPage';
import { AuthPage } from './pages/AuthPage';
import { ChangeImpactPage } from './pages/ChangeImpactPage';
import { DependencyExplorerPage } from './pages/DependencyExplorerPage';
import { LandingPage } from './pages/LandingPage';
import { OverviewPage } from './pages/OverviewPage';
import { ReportDetailPage } from './pages/ReportDetailPage';
import { ReportsPage } from './pages/ReportsPage';
import { RepositoriesPage } from './pages/RepositoriesPage';
import { RepositoryIntelligencePage } from './pages/RepositoryIntelligencePage';
import { RiskIntelligencePage } from './pages/RiskIntelligencePage';
import { SettingsPage } from './pages/SettingsPage';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--bg-primary)] flex items-center justify-center">
        <LoadingState message="Restoring PatchTrail session..." />
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/auth" replace />;
  }
  return <>{children}</>;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/auth" element={<AuthPage />} />

          <Route
            path="/app"
            element={
              <ProtectedRoute>
                <AppLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/app/overview" replace />} />
            <Route path="overview" element={<OverviewPage />} />
            <Route path="repositories" element={<RepositoriesPage />} />
            <Route path="repositories/:id" element={<RepositoryIntelligencePage />} />
            <Route path="dependencies" element={<DependencyExplorerPage />} />
            <Route path="impact" element={<ChangeImpactPage />} />
            <Route path="risk" element={<RiskIntelligencePage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="reports/:id" element={<ReportDetailPage />} />
            <Route path="history" element={<AnalysisHistoryPage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
      <ToastContainer />
    </AuthProvider>
  );
}

export default App;
