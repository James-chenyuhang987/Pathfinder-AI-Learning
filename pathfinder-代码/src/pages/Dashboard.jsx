import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BookMarked, BookOpen, Check, ChevronRight, CircleHelp, ClipboardCheck, Clock, Compass, GraduationCap, Map, MessagesSquare, Network, RotateCcw, Sparkles, Target } from "lucide-react";
import { useActivePlan } from "@/hooks/use-active-plan";
import { usePlanMistakes, usePlanProgress } from "@/hooks/use-plan-history";
import { useMistakeReview } from "@/hooks/use-mistake-review";
import { useLearningPlanGeneration } from "@/hooks/use-learning-plan-generation";
import { getSetupDraft } from "@/lib/learning-plan-generation";
import { planPlacement } from "@/lib/placement";
import { plannedDays, planFinished } from "@/lib/plan-duration";
import { overallScore } from "@/lib/study-progress";
import { useAuth } from "@/lib/AuthContext";
import { useLanguage } from "@/lib/LanguageContext";
import ProgressStats from "@/components/learning/ProgressStats";
import SocraticChatPanel from "@/components/learning/SocraticChatPanel";
import DailyReminder from "@/components/DailyReminder";
import AssignmentList from "@/components/learning/AssignmentList";

const primary = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#104c3d] px-5 py-3 text-sm font-bold text-white transition hover:bg-emerald-950";
const panel = "rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6";
const shortcuts = [
  { page: "SocraticChat", title: "nav.socraticGuide", subtitle: "dashboard.guideDescription", icon: Sparkles },
  { page: "SocraticForum", title: "nav.forum", subtitle: "dashboard.forumDescription", icon: MessagesSquare },
  { page: "Practice", title: "nav.practice", subtitle: "practice.intro", icon: BookOpen },
  { page: "KnowledgeGraph", title: "nav.graph", subtitle: "dashboard.graphDescription", icon: Network },
];

function ReviewLink({ showEmpty = true }) {
  const { formatDate, t } = useLanguage();
  const { data, isError } = useMistakeReview();
  if (!showEmpty && !data?.due_count && !data?.next_due_on) return null;
  let detail;
  if (isError) detail = t("review.openQueue");
  else if (data?.due_count) detail = t("review.dueCount", { count: data.due_count });
  else if (data?.next_due_on) detail = t("review.nextDue", { date: formatDate(data.next_due_on) });
  else if (data) detail = t("review.empty");

  return (
    <Link to="/TodayReview" className="flex min-h-14 items-center gap-3 rounded-xl bg-[#e5f2e3] p-3 text-emerald-950 hover:bg-emerald-100">
      <RotateCcw size={18} aria-hidden className="shrink-0" />
      <span>
        <span className="block text-sm font-bold">{t("review.title")}</span>
        {detail && <span className="block text-xs text-emerald-900">{detail}</span>}
      </span>
      <ChevronRight size={16} aria-hidden className="ml-auto shrink-0" />
    </Link>
  );
}

function Explore() {
  const { t } = useLanguage();
  return (
    <section>
      <h2 className="mb-3 text-lg font-bold">{t("home.browse")}</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {shortcuts.map(({ page, title, subtitle, icon: Icon }) => (
          <Link to={"/" + page} key={page} className={panel + " group flex flex-col gap-2 hover:border-emerald-600"}>
            <div className="flex items-center gap-2 text-emerald-900">
              <Icon size={19} /><span className="font-bold">{t(title)}</span>
              <ArrowRight size={16} className="ml-auto transition-transform group-hover:translate-x-1" />
            </div>
            <p className="text-sm leading-relaxed text-slate-600">{t(subtitle)}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}

function FirstPlan({ user, generation }) {
  const { t } = useLanguage();
  const running = generation.status === "running";
  const failed = generation.status === "failed";
  const draft = getSetupDraft(user.id);
  const title = failed ? "dashboard.generationPaused" : running ? "dashboard.generationRunning" : "home.first";
  const action = failed ? "dashboard.resumeGeneration" : running ? "dashboard.viewProgress"
    : draft ? "home.resumeDraft" : "dashboard.createPlan";
  return (
    <>
      <section className="grid overflow-hidden rounded-3xl border border-emerald-900/10 bg-[#e5f2e3] lg:grid-cols-[1.4fr_1fr]">
        <div className="p-6 sm:p-9 lg:py-12">
          <Compass className="mb-4 text-emerald-800" size={30} />
          <h2 className="max-w-md text-3xl font-extrabold leading-tight tracking-tight text-[#153f31]">{t(title)}</h2>
          <p className="my-4 max-w-lg text-sm leading-6 text-[#416354]">
            {failed ? t("dashboard.savedSteps") : running ? t("generation.stage." + generation.currentStage) : t("home.firstHint")}
          </p>
          <Link to={running || failed ? "/Setup" : "/Setup?new=1"} className={primary}>{t(action)}<ArrowRight size={16} /></Link>
        </div>
        <img src={import.meta.env.BASE_URL + "trail.webp"} alt="" className="h-40 w-full object-cover object-[center_59%] lg:h-0 lg:min-h-full" />
      </section>
      <section className={panel}>
        <ol className="grid gap-5 lg:grid-cols-3">
          {[{ icon: Target, key: "home.firstStep" }, { icon: BookOpen, key: "home.secondStep" }, { icon: ClipboardCheck, key: "home.thirdStep" }].map(({ icon: Icon, key }, index) => (
            <li key={key} className="flex items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-800"><Icon size={20} /></span>
              <div><span className="text-xs font-bold text-slate-500">0{index + 1}</span><p className="text-sm font-bold">{t(key)}</p></div>
            </li>
          ))}
        </ol>
        <Link to="/Settings" className="mt-5 flex flex-wrap items-center gap-2 border-t pt-4 text-sm font-semibold text-emerald-900">
          <GraduationCap size={18} />
          {user.joined_class_code ? t("home.connected", { code: user.joined_class_code }) : t("home.join")}
          <span className="ml-auto underline underline-offset-4">{t(user.joined_class_code ? "settings.class" : "settings.join")}</span>
        </Link>
      </section>
      <Explore />
    </>
  );
}

function LearningOverview({ plan, records, errors }) {
  const { formatDate, t } = useLanguage();
  const latest = records[0];
  const finished = planFinished(plan, latest);
  const total = plannedDays(plan);
  const completed = records.filter((r) => r.status === "completed");
  const done = completed.length;
  const action = latest?.status === "completed" ? "home.review"
    : latest?.status === "pending_grading" ? "home.retry" : "home.practice";
  return (
    <>
      <section className="grid gap-4 lg:grid-cols-[1.7fr_1fr]">
        <div className="min-w-0 rounded-3xl bg-[#104c3d] p-6 text-white sm:p-8">
          <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-emerald-100">
            <BookOpen size={18} />{t(finished ? "home.finished" : "home.today")}
            <span className="ml-auto rounded-full bg-white/10 px-3 py-1 text-xs">{t("common.day", { day: latest?.day_number || 1 })}</span>
          </div>
          <h2 className="mt-6 break-words text-3xl font-extrabold tracking-tight">{plan.program_name}</h2>
          <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-emerald-50">
            <Clock size={15} />{t("profile.minutes", { count: plan.daily_available_minutes })} · {plan.total_duration}
          </p>
          {total && (
            <div className="mt-6">
              <p className="mb-2 text-sm">{t("home.duration", { done, total })}</p>
              <div className="h-2 overflow-hidden rounded-full bg-white/20">
                <div className="h-full rounded-full bg-[#ffd070]" style={{ width: Math.min(100, done * 100 / total) + "%" }} />
              </div>
            </div>
          )}
          <div className="mt-7 flex flex-wrap gap-3">
            <Link to="/DailyCheckIn" className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-bold text-emerald-950 hover:bg-emerald-50">
              {t(action)}<ArrowRight size={16} />
            </Link>
            {finished && <Link to="/Setup?new=1" className="rounded-xl border border-white/50 px-4 py-3 text-sm font-bold">{t("layout.newPlan")}</Link>}
          </div>
        </div>
        <section className={panel + " flex min-w-0 flex-col"}>
          <h2 className="mb-3 font-bold">{t("home.todo")}</h2>
          <ReviewLink />
          {planPlacement(plan) && <Link to="/KnowledgeGraph" className="mt-3 flex items-center gap-3 rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-950">
            <Network size={18} />{t("placement.link")}<ChevronRight size={16} className="ml-auto" />
          </Link>}
          {[
            { to: "/ErrorBook", icon: BookMarked, label: t("review.browseMistakes") },
            { to: "/PlanView", icon: Map, label: t("nav.plan") },
            { to: "/SocraticChat", icon: CircleHelp, label: t("nav.socraticGuide") },
          ].map(({ to, icon: Icon, label }) => (
            <Link key={to} to={to} className="mt-3 flex flex-1 items-center gap-3 rounded-xl bg-emerald-50/70 p-3 text-sm font-semibold text-emerald-900 hover:bg-emerald-100">
              <Icon size={18} className="shrink-0" />{label}<ChevronRight size={16} className="ml-auto shrink-0" />
            </Link>
          ))}
        </section>
      </section>
      <section className={panel}>
        <h2 className="mb-2 text-lg font-bold">{t("dashboard.recentCheckIns")}</h2>
        {!records.length && <p className="text-sm text-slate-600">{t("home.noData")}</p>}
        {records.slice(0, 7).map((record) => (
          <Link key={record.id} to={"/DailyCheckIn?record_id=" + record.id}
            className="flex flex-wrap items-center gap-3 border-t py-3 text-sm hover:text-emerald-800">
            <span className="flex items-center gap-2 font-bold">
              {record.status === "completed" ? <Check size={17} className="text-emerald-700" /> : <Clock size={17} />}
              {t("common.day", { day: record.day_number })}
            </span>
            <span className="text-slate-500">{formatDate(record.date)}</span>
            <span className="ml-auto flex items-center gap-2 text-xs font-bold text-emerald-900">
              {record.status === "completed"
                ? (overallScore(record) == null ? "—" : overallScore(record) + "%")
                : t(record.status === "pending_grading" ? "dashboard.awaitingGrading" : "dashboard.awaitingAnswers")}
              <ChevronRight size={15} />
            </span>
          </Link>
        ))}
      </section>
      <div className="grid gap-4 sm:grid-cols-2">
        {[["plan.minimumGoal", plan.minimum_goal], ["plan.sprintGoal", plan.sprint_goal]].map(([label, goal]) => (
          <section key={label} className={panel + " min-w-0 break-words"}>
            <h2 className="mb-2 flex items-center gap-2 text-sm font-bold text-emerald-800"><Target size={17} />{t(label)}</h2>
            <p className="text-sm leading-6">{goal}</p>
          </section>
        ))}
      </div>
      {completed.length > 0 && <ProgressStats records={records} errors={errors} />}
      <Explore />
      <SocraticChatPanel activePlan={plan} />
      {!finished && <DailyReminder records={records} />}
    </>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const { t, formatDate } = useLanguage();
  const generation = useLearningPlanGeneration(user.id);
  const active = useActivePlan();
  const plan = active.data;
  const records = usePlanProgress(plan?.id);
  const errors = usePlanMistakes(plan?.id);
  const failed = [active, records, errors].find((query) => query.isError);
  if (failed) return (
    <div className="space-y-4 p-8 text-center">
      <p role="alert">{t("learning.loadFailed")}</p>
      <button className={primary} onClick={() => failed.refetch()}>{t("auth.retry")}</button>
    </div>
  );
  if (active.isLoading || records.isLoading || errors.isLoading) {
    return <p role="status" className="p-8 text-center">{t("common.loading")}</p>;
  }
  return (
    <div className="mx-auto max-w-[1140px] space-y-6 p-4 text-slate-800 sm:p-7 lg:p-10">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="min-w-0 break-words text-2xl font-extrabold tracking-tight text-[#183f34]">
          {t("home.welcome", { name: user.full_name || user.email.split("@")[0] })}
        </h1>
        <span className="text-sm font-semibold text-slate-500">{formatDate(new Date(), { weekday: "short" })}</span>
      </header>
      <AssignmentList compact />
      {plan ? <LearningOverview plan={plan} records={records.data || []} errors={errors.data || []} />
        : <><ReviewLink showEmpty={false} /><FirstPlan user={user} generation={generation} /></>}
    </div>
  );
}
