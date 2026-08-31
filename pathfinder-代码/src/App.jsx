import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { pagesConfig } from './pages.config'
import { HashRouter as Router, Navigate, Route, Routes } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import TeacherDashboard from './pages/TeacherDashboard';
import SocraticForum from './pages/SocraticForum';
import KnowledgeGraph from './pages/KnowledgeGraph';
import Profile from './pages/Profile';
import Settings from './pages/Settings';
import RewardShop from './pages/RewardShop';
import Messages from './pages/Messages';
import PublicProfile from './pages/PublicProfile';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import { LanguageProvider, useLanguage } from '@/lib/LanguageContext';

const { Pages, Layout } = pagesConfig;

const LayoutWrapper = ({ children, currentPageName }) => Layout ?
  <Layout currentPageName={currentPageName}>{children}</Layout>
  : <>{children}</>;

const LandingPage = () => {
  const { user } = useAuth();
  return <Navigate to={user?.app_role === "teacher" ? "/TeacherDashboard" : "/Dashboard"} replace />;
};

const AuthenticatedApp = () => {
  const { isLoadingAuth, isLoadingPublicSettings, authError } = useAuth();
  const { t } = useLanguage();

  // Show loading spinner while checking app public settings or auth
  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
      </div>
    );
  }

  if (authError) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-slate-50 p-6">
        <div className="max-w-lg rounded-2xl border border-red-100 bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-bold text-slate-800">{t("app.configurationRequired")}</h1>
          <p className="mt-2 text-sm text-slate-500">{authError.message}</p>
        </div>
      </div>
    );
  }

  // Render the main app
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      {Object.entries(Pages).map(([path, Page]) => (
        <Route
          key={path}
          path={`/${path}`}
          element={
            <LayoutWrapper currentPageName={path}>
              <Page />
            </LayoutWrapper>
          }
        />
      ))}
      <Route path="/SocraticForum" element={
        <LayoutWrapper currentPageName="SocraticForum">
          <SocraticForum />
        </LayoutWrapper>
      } />
      <Route path="/KnowledgeGraph" element={
        <LayoutWrapper currentPageName="KnowledgeGraph">
          <KnowledgeGraph />
        </LayoutWrapper>
      } />
      <Route path="/TeacherDashboard" element={
        <LayoutWrapper currentPageName="TeacherDashboard">
          <TeacherDashboard />
        </LayoutWrapper>
      } />
      <Route path="/Profile" element={
        <LayoutWrapper currentPageName="Profile">
          <Profile />
        </LayoutWrapper>
      } />
      <Route path="/Settings" element={
        <LayoutWrapper currentPageName="Settings">
          <Settings />
        </LayoutWrapper>
      } />
      <Route path="/RewardShop" element={
        <LayoutWrapper currentPageName="RewardShop">
          <RewardShop />
        </LayoutWrapper>
      } />
      <Route path="/Messages" element={
        <LayoutWrapper currentPageName="Messages">
          <Messages />
        </LayoutWrapper>
      } />
      <Route path="/PublicProfile" element={
        <LayoutWrapper currentPageName="PublicProfile">
          <PublicProfile />
        </LayoutWrapper>
      } />
      <Route path="*" element={<PageNotFound />} />
    </Routes>
  );
};


function App() {

  return (
    <LanguageProvider>
      <AuthProvider>
        <QueryClientProvider client={queryClientInstance}>
          <Router>
            <AuthenticatedApp />
          </Router>
          <Toaster />
        </QueryClientProvider>
      </AuthProvider>
    </LanguageProvider>
  )
}

export default App