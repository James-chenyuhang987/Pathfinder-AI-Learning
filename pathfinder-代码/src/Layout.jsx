import React from "react";
import { Link } from "react-router-dom";
import { createPageUrl } from "@/utils";
import * as Dialog from "@radix-ui/react-dialog";
import SignOutButton from "@/components/SignOutButton";
import Brand from "@/components/Brand";
import { LayoutDashboard, Calendar, BookMarked, BookOpenText, ClipboardList, Map, Menu, X, Sparkles, Users, Network, MessageSquare, ShieldCheck, Settings, UserRound, Plus, ShoppingBag, Coins, MessagesSquare } from "lucide-react";
import OnboardingTutorial from "./components/onboarding/OnboardingTutorial";
import { useAuth } from "@/lib/AuthContext";
import { useLearningPlanGeneration } from "@/hooks/use-learning-plan-generation";
import { activePlanForUserQueryKey } from "@/lib/learning-plans";
import { useQueryClient } from "@tanstack/react-query";
import { useLanguage } from "@/lib/LanguageContext";

const STUDENT_NAV = [
  { labelKey: "nav.dashboard", icon: LayoutDashboard, page: "Dashboard" },
  { labelKey: "nav.checkIn", icon: Calendar, page: "DailyCheckIn" },
  { labelKey: "nav.socraticGuide", icon: Sparkles, page: "SocraticChat" },
  { labelKey: "nav.assignments", icon: ClipboardList, page: "Assignments" },
  { labelKey: "nav.practice", icon: BookOpenText, page: "Practice" },
  { labelKey: "nav.errors", icon: BookMarked, page: "ErrorBook" },
  { labelKey: "nav.plan", icon: Map, page: "PlanView" },
  { labelKey: "nav.graph", icon: Network, page: "KnowledgeGraph" },
  { labelKey: "nav.forum", icon: MessageSquare, page: "SocraticForum" },
  { labelKey: "nav.shop", icon: ShoppingBag, page: "RewardShop" },
];

const TEACHER_NAV = [
  { labelKey: "nav.studentProgress", icon: Users, page: "TeacherDashboard" },
  { labelKey: "nav.assignments", icon: ClipboardList, page: "Assignments" },
  { labelKey: "nav.forum", icon: MessageSquare, page: "SocraticForum" },
];

const ADMIN_NAV = [
  { labelKey: "nav.admin", icon: ShieldCheck, page: "AdminPanel" },
];

const ACCOUNT_NAV = [
  { labelKey: "nav.messages", icon: MessagesSquare, page: "Messages" },
  { labelKey: "nav.profile", icon: UserRound, page: "Profile" },
  { labelKey: "nav.settings", icon: Settings, page: "Settings" },
];

function Navigation({ currentPageName, close }) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const teacher = user.app_role === "teacher";
  const items = [...(teacher ? TEACHER_NAV : STUDENT_NAV), ...(user.role === "admin" ? ADMIN_NAV : [])];

  function navLink({ page, labelKey, icon: Icon }) {
    const active = currentPageName === page;
    return (
      <Link key={page} to={createPageUrl(page)} aria-current={active ? "page" : undefined} onClick={close}
        className={`flex min-h-10 items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold transition-colors ${active
          ? "bg-[#104c3d] text-white" : "text-slate-600 hover:bg-emerald-50 hover:text-emerald-900"}`}>
        <Icon size={17} aria-hidden className="shrink-0" />{t(labelKey)}
      </Link>
    );
  }

  return (
    <>
      <div className="mb-4 px-2 pt-1">
        <Link className="inline-flex" to="/" onClick={close}><Brand /></Link>
        <div className="mt-4 flex items-center gap-2 text-xs font-bold">
          <span className="rounded-md bg-emerald-50 px-2 py-1 text-emerald-900">{t(user.role === "admin" ? "nav.adminRole" : teacher ? "nav.teacher" : "nav.student")}</span>
          {!teacher && <span className="flex items-center gap-1 rounded-md bg-amber-50 px-2 py-1 text-amber-800">
            <Coins size={14} />{(user.xp_balance || 0).toLocaleString()} EXP
          </span>}
        </div>
      </div>
      <nav className="flex flex-1 flex-col gap-1" aria-label={t("nav.menu")}>
        {items.map(navLink)}
        {!teacher && (
          <Link to="/Setup?new=1" onClick={close} className="mt-3 flex items-center justify-center gap-2 rounded-xl border border-emerald-900/20 px-3 py-2.5 text-sm font-bold text-emerald-900 hover:bg-emerald-50">
            <Plus size={16} aria-hidden />{t("layout.newPlan")}
          </Link>
        )}
        <div className="flex-1" />
        <div className="my-2 border-t" />
        {ACCOUNT_NAV.map(navLink)}
        <SignOutButton />
      </nav>
    </>
  );
}

export default function Layout({ children, currentPageName }) {
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const { user } = useAuth();
  const generation = useLearningPlanGeneration(user.id);
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  const previous = React.useRef(generation.status);
  React.useEffect(() => {
    if (previous.current !== "completed" && generation.status === "completed") {
      void queryClient.invalidateQueries({ queryKey: activePlanForUserQueryKey(user.id) });
    }
    previous.current = generation.status;
  }, [generation.status, queryClient, user.id]);

  React.useEffect(() => {
    if (!mobileOpen) return;
    const desktop = window.matchMedia("(min-width: 768px)");
    const close = () => { if (desktop.matches) setMobileOpen(false); };
    desktop.addEventListener("change", close);
    return () => desktop.removeEventListener("change", close);
  }, [mobileOpen]);

  if (currentPageName === "Setup") return <>{children}<OnboardingTutorial /></>;
  const showProgress = generation.status === "running" || generation.status === "failed";
  return (
    <div className="flex min-h-dvh bg-slate-50">
      <aside className="fixed inset-y-0 z-20 hidden w-60 flex-col overflow-y-auto border-r border-slate-200 bg-white p-4 md:flex">
        <Navigation currentPageName={currentPageName} close={undefined} />
      </aside>
      <header className="fixed inset-x-0 top-0 z-30 flex h-16 items-center justify-between border-b bg-white px-4 md:hidden">
        <Link className="inline-flex" to="/"><Brand /></Link>
        <Dialog.Root open={mobileOpen} onOpenChange={setMobileOpen}>
          <Dialog.Trigger aria-label={t("nav.menu")} className="rounded-xl p-3"><Menu size={22} /></Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-900/40" />
            <Dialog.Content aria-describedby={undefined} onKeyDown={(event) => {
              if (event.key === "Escape") setMobileOpen(false);
            }} className="fixed inset-y-0 left-0 z-50 flex w-[min(88vw,320px)] flex-col overflow-y-auto bg-white p-4 shadow-xl">
              <Dialog.Title className="sr-only">{t("nav.menu")}</Dialog.Title>
              <Dialog.Close className="absolute right-3 top-4 rounded-lg p-2" aria-label={t("nav.close")}><X size={20} /></Dialog.Close>
              <Navigation currentPageName={currentPageName} close={() => setMobileOpen(false)} />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      </header>
      <main className="mt-16 min-w-0 flex-1 md:ml-60 md:mt-0">
        {showProgress && (
          <Link to="/Setup" className={`flex items-center justify-between gap-4 border-b px-4 py-3 text-sm ${generation.status === "failed"
            ? "border-red-100 bg-red-50 text-red-700" : "border-blue-100 bg-blue-50 text-blue-700"}`}>
            <span className="flex items-center gap-2 font-medium">
              <Sparkles size={16} />
              {generation.status === "failed" ? t("generation.needsAttention")
                : generation.persistenceWarning || t(`generation.stage.${generation.currentStage}`)}
            </span>
            <span className="text-xs font-semibold">{generation.status === "failed" ? t("generation.resume") : `${generation.progress}%`}</span>
          </Link>
        )}
        {children}
      </main>
      <OnboardingTutorial />
    </div>
  );
}
