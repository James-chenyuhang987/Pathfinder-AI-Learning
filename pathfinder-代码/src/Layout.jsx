import React from "react";
import { Link } from "react-router-dom";
import { createPageUrl } from "@/utils";
import { BookOpen, LayoutDashboard, Calendar, BookMarked, Map, Menu, X, Sparkles, Users, Network, MessageSquare, ShieldCheck, Settings, UserRound, Plus, ShoppingBag, Coins, MessagesSquare } from "lucide-react";
import AuthGuard from "./components/AuthGuard";
import OnboardingTutorial from "./components/onboarding/OnboardingTutorial";
import { useAuth } from "@/lib/AuthContext";
import { useLearningPlanGeneration } from "@/hooks/use-learning-plan-generation";
import { ACTIVE_PLANS_QUERY_KEY, activePlanForUserQueryKey } from "@/lib/learning-plans";
import { useQueryClient } from "@tanstack/react-query";
import { useLanguage } from "@/lib/LanguageContext";

const STUDENT_NAV = [
  { labelKey: "nav.dashboard", icon: LayoutDashboard, page: "Dashboard" },
  { labelKey: "nav.checkIn", icon: Calendar, page: "DailyCheckIn" },
  { labelKey: "nav.socraticGuide", icon: Sparkles, page: "SocraticChat" },
  { labelKey: "nav.errors", icon: BookMarked, page: "ErrorBook" },
  { labelKey: "nav.plan", icon: Map, page: "PlanView" },
  { labelKey: "nav.graph", icon: Network, page: "KnowledgeGraph" },
  { labelKey: "nav.forum", icon: MessageSquare, page: "SocraticForum" },
  { labelKey: "nav.shop", icon: ShoppingBag, page: "RewardShop" },
];

const TEACHER_NAV = [
  { labelKey: "nav.studentProgress", icon: Users, page: "TeacherDashboard" },
];

const ADMIN_NAV = [
  { labelKey: "nav.admin", icon: ShieldCheck, page: "AdminPanel" },
];

const ACCOUNT_NAV = [
  { labelKey: "nav.messages", icon: MessagesSquare, page: "Messages" },
  { labelKey: "nav.profile", icon: UserRound, page: "Profile" },
  { labelKey: "nav.settings", icon: Settings, page: "Settings" },
];

function LayoutInner({ children, currentPageName }) {
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const { user } = useAuth();
  const generation = useLearningPlanGeneration(user?.id);
  const queryClient = useQueryClient();
  const { t } = useLanguage();

  React.useEffect(() => {
    if (generation.status === "completed" && generation.activatedPlan) {
      queryClient.setQueryData(ACTIVE_PLANS_QUERY_KEY, [generation.activatedPlan]);
      queryClient.setQueryData(
        activePlanForUserQueryKey(user?.id),
        generation.activatedPlan,
      );
    }
  }, [generation.activatedPlan, generation.status, queryClient, user?.id]);

  const appRole = user?.app_role || "student";
  const sysRole = user?.role;

  if (currentPageName === "Setup") {
    return (
      <>
        {children}
        <OnboardingTutorial />
      </>
    );
  }

  const navItems = appRole === "teacher"
    ? [...TEACHER_NAV, ...(sysRole === "admin" ? ADMIN_NAV : [])]
    : [...STUDENT_NAV, ...(sysRole === "admin" ? ADMIN_NAV : [])];

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop sidebar */}
      <aside className="hidden md:flex w-60 bg-white border-r border-slate-100 flex-col fixed h-full z-20">
        <div className="p-6 border-b border-slate-100">
          <Link to={createPageUrl(appRole === "teacher" ? "TeacherDashboard" : "Dashboard")} className="flex items-center gap-2.5">
            <div className="w-8 h-8 bg-slate-800 rounded-lg flex items-center justify-center">
              <BookOpen className="w-4 h-4 text-white" />
            </div>
            <span className="font-bold text-slate-800 text-lg">Pathfinder</span>
          </Link>
          {user && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <div className={`px-2 py-0.5 rounded-full text-xs font-semibold ${appRole === 'teacher' ? 'bg-blue-100 text-blue-700' : 'bg-violet-100 text-violet-700'}`}>
                {appRole === "teacher" ? `👨‍🏫 ${t("nav.teacher")}` : `🎓 ${t("nav.student")}`}
              </div>
              {appRole === "student" && (
                <div className="flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">
                  <Coins className="h-3 w-3" />
                  {(user.xp_balance || 0).toLocaleString()} EXP
                </div>
              )}
            </div>
          )}
        </div>
        <nav className="flex-1 p-4 space-y-1">
          {navItems.map(item => {
            const isActive = currentPageName === item.page;
            return (
              <Link
                key={item.page}
                to={createPageUrl(item.page)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive ? 'bg-slate-800 text-white' : 'text-slate-500 hover:text-slate-800 hover:bg-slate-50'
                }`}
              >
                <item.icon className="w-4 h-4" />
                {t(item.labelKey)}
              </Link>
            );
          })}
        </nav>
        <nav className="border-t border-slate-100 p-4 pt-3 space-y-1">
          {ACCOUNT_NAV.map((item) => {
            const isActive = currentPageName === item.page;
            return (
              <Link
                key={item.page}
                to={createPageUrl(item.page)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive ? "bg-slate-800 text-white" : "text-slate-500 hover:text-slate-800 hover:bg-slate-50"
                }`}
              >
                <item.icon className="w-4 h-4" />
                {t(item.labelKey)}
              </Link>
            );
          })}
        </nav>
        {appRole === "student" && (
          <div className="p-4 border-t border-slate-100">
            <Link
              to={createPageUrl("Setup")}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition-colors hover:border-slate-400 hover:bg-slate-100 hover:text-slate-900"
            >
              <Plus className="h-4 w-4" />
              {t("layout.newPlan")}
            </Link>
          </div>
        )}
      </aside>

      {/* Mobile header */}
      <div className="md:hidden fixed top-0 left-0 right-0 bg-white border-b border-slate-100 z-30 px-4 py-3 flex items-center justify-between">
        <Link to={createPageUrl(appRole === "teacher" ? "TeacherDashboard" : "Dashboard")} className="flex items-center gap-2">
          <div className="w-7 h-7 bg-slate-800 rounded-lg flex items-center justify-center">
            <BookOpen className="w-3.5 h-3.5 text-white" />
          </div>
          <span className="font-bold text-slate-800">Pathfinder</span>
        </Link>
        <button onClick={() => setMobileOpen(!mobileOpen)} className="p-2">
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile menu overlay */}
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-20 bg-black/20" onClick={() => setMobileOpen(false)}>
          <div className="bg-white w-64 h-full p-4 pt-16" onClick={e => e.stopPropagation()}>
            <nav className="space-y-1">
              {navItems.map(item => {
                const isActive = currentPageName === item.page;
                return (
                  <Link
                    key={item.page}
                    to={createPageUrl(item.page)}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      isActive ? 'bg-slate-800 text-white' : 'text-slate-500 hover:bg-slate-50'
                    }`}
                  >
                    <item.icon className="w-4 h-4" />
                    {t(item.labelKey)}
                  </Link>
                );
              })}
              <div className="my-3 border-t border-slate-100" />
              {ACCOUNT_NAV.map((item) => {
                const isActive = currentPageName === item.page;
                return (
                  <Link
                    key={item.page}
                    to={createPageUrl(item.page)}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      isActive ? "bg-slate-800 text-white" : "text-slate-500 hover:bg-slate-50"
                    }`}
                  >
                    <item.icon className="w-4 h-4" />
                    {t(item.labelKey)}
                  </Link>
                );
              })}
              {appRole === "student" && (
                <>
                  <div className="my-3 border-t border-slate-100" />
                  <Link
                    to={createPageUrl("Setup")}
                    onClick={() => setMobileOpen(false)}
                    className="flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm font-semibold text-slate-700"
                  >
                    <Plus className="h-4 w-4" />
                    {t("layout.newPlan")}
                  </Link>
                </>
              )}
            </nav>
          </div>
        </div>
      )}

      {/* Main content */}
      <main className="flex-1 md:ml-60 mt-14 md:mt-0">
        {(generation.status === "running" || generation.status === "failed") && (
          <Link
            to={createPageUrl("Setup")}
            className={`flex items-center justify-between gap-4 px-4 py-3 text-sm border-b ${
              generation.status === "failed"
                ? "bg-red-50 border-red-100 text-red-700"
                : "bg-blue-50 border-blue-100 text-blue-700"
            }`}
          >
            <span className="flex items-center gap-2 font-medium">
              <Sparkles className="w-4 h-4" />
              {generation.status === "failed"
                ? t("generation.needsAttention")
                : generation.persistenceWarning || generation.statusLabel}
            </span>
            <span className="text-xs font-semibold">
              {generation.status === "failed" ? t("generation.resume") : `${generation.progress}%`}
            </span>
          </Link>
        )}
        {children}
      </main>
      <OnboardingTutorial />
    </div>
  );
}

export default function Layout({ children, currentPageName }) {
  return (
    <AuthGuard>
      <LayoutInner currentPageName={currentPageName}>
        {children}
      </LayoutInner>
    </AuthGuard>
  );
}