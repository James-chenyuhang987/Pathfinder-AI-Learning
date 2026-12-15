import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { Component, lazy, Suspense } from "react";
import { HashRouter as Router, Navigate, Route, Routes } from 'react-router-dom';
import AuthGuard from "@/components/AuthGuard";
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import { LanguageProvider, useLanguage } from '@/lib/LanguageContext';

// Split authenticated pages from the sign-in screen. Vite discovers the same
// page files as the generated registry without eagerly loading each module.
const Layout = lazy(() => import("./Layout"));
const pages = /** @type {Record<string, () => Promise<{default: import("react").ComponentType}>>} */ (
  import.meta.glob("./pages/*.jsx")
);
const routes = Object.entries(pages).map(([path, load]) => ({
  page: path.slice("./pages/".length, -".jsx".length),
  Page: lazy(load),
}));
const studentPages = new Set(["Dashboard", "Setup", "PlanView", "DailyCheckIn", "KnowledgeGraph", "ErrorBook", "TodayReview", "Practice", "SocraticChat", "RewardShop"]);

function LoadingScreen() {
  const { t } = useLanguage();
  return (
    <div role="status" aria-label={t("common.loading")} className="fixed inset-0 flex items-center justify-center bg-slate-50">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-emerald-800" />
    </div>
  );
}

function PageFailure() {
  const { t } = useLanguage();
  return (
    <main className="grid min-h-dvh place-content-center gap-4 p-6 text-center">
      <p role="alert">{t("page.loadFailed")}</p>
      <button className="rounded-xl bg-emerald-900 p-3 text-white" onClick={() => window.location.reload()}>{t("page.reload")}</button>
    </main>
  );
}

class PageBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <PageFailure /> : this.props.children; }
}

function AppRoutes() {
  const { user } = useAuth();
  const teacher = user.app_role === "teacher";
  const home = teacher ? "/TeacherDashboard" : "/Dashboard";

  function canOpen(page) {
    if (page === "AdminPanel") return user.role === "admin";
    if (page === "TeacherDashboard") return teacher || user.role === "admin";
    return !teacher || !studentPages.has(page);
  }

  return (
    <Routes>
      <Route path="/" element={<Navigate to={home} replace />} />
      {routes.map(({ page, Page }) => (
        <Route key={page} path={`/${page}`} element={
          canOpen(page)
            ? <Layout currentPageName={page}><Page /></Layout>
            : <Navigate to={home} replace />
        } />
      ))}
      <Route path="*" element={<PageNotFound />} />
    </Routes>
  );
}

const AuthenticatedApp = () => {
  const { user, isLoadingAuth, isLoadingPublicSettings, authError, checkAppState, logout } = useAuth();
  const { t } = useLanguage();

  if (isLoadingPublicSettings || isLoadingAuth) return <LoadingScreen />;

  if (authError) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-slate-50 p-6">
        <div className="max-w-lg rounded-2xl border border-red-100 bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-bold text-slate-800">{t(authError.type === "configuration" ? "app.configurationRequired" : "auth.loadFailed")}</h1>
          <p role="alert" className="mt-2 text-sm text-slate-500">
            {authError.type === "configuration" ? authError.message : t("auth.loadFailedHint")}
          </p>
          {authError.type !== "configuration" && (
            <div className="mt-5 flex justify-center gap-3">
              <button type="button" className="rounded-lg bg-slate-800 px-4 py-2 text-sm text-white" onClick={() => void checkAppState()}>{t("auth.retry")}</button>
              <button type="button" className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700" onClick={() => void logout()}>{t("auth.returnToSignIn")}</button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <AuthGuard key={user?.id ?? "guest"}>
      <PageBoundary>
        <Suspense fallback={<LoadingScreen />}>
          <AppRoutes />
        </Suspense>
      </PageBoundary>
    </AuthGuard>
  );
};

function App() {

  return (
    <LanguageProvider>
      <AuthProvider>
        <QueryClientProvider client={queryClientInstance}>
          <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <AuthenticatedApp />
          </Router>
          <Toaster />
        </QueryClientProvider>
      </AuthProvider>
    </LanguageProvider>
  )
}

export default App
