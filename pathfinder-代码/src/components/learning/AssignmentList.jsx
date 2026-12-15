import { ClipboardList, ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { useAssignments } from "@/hooks/use-assignments";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/lib/LanguageContext";
import { useAuth } from "@/lib/AuthContext";

export function Deadline({ value }) {
  const { t, formatDate } = useLanguage();
  return <time className="text-sm text-slate-600" dateTime={value}>{t("assign.due", {
    date: formatDate(value, { hour: "numeric", minute: "2-digit", timeZoneName: "short" }),
  })}</time>;
}

export default function AssignmentList({ compact = false }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const teacher = user.app_role === "teacher";
  const query = useAssignments();
  if (!teacher && !user.joined_class_code) return compact ? null :
    <Link to="/Settings" className="block text-emerald-900 underline">{t("assign.join")}</Link>;
  const pending = (query.data || []).filter((item) => !item.closed && !item.submitted_at);
  if (compact && !pending.length && !query.isError) return null;
  const items = compact ? pending.slice(0, 3) : query.data || [];
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {compact ? <>
          <h2 className="flex items-center gap-2 font-bold text-emerald-950"><ClipboardList size={18} />
            {t("assign.summary", { count: pending.length })}</h2>
          <Link className="text-sm font-semibold text-emerald-900 underline" to="/Assignments">{t("assign.back")}</Link>
        </> : <>
          {teacher && <Link className="rounded-xl bg-[#104c3d] px-4 py-3 text-sm font-bold text-white" to="/Assignments?new=1">{t("assign.new")}</Link>}
          <Button variant="outline" disabled={query.isFetching} onClick={() => query.refetch()}>{t("assign.refresh")}</Button>
        </>}
      </div>
      {query.isLoading && <p role="status">{t("common.loading")}</p>}
      {query.isError && <p role="alert" className="mt-3 text-sm text-rose-800">{t("assign.error")}</p>}
      {!items.length && query.isSuccess && <p className="mt-4 text-slate-600">{t("assign.empty")}</p>}
      <ul className="mt-3 divide-y">
        {items.map((item) => <li key={item.id}>
          <Link className="flex items-center gap-3 rounded-lg py-3 hover:bg-emerald-50" to={"/Assignments?id=" + item.id}>
            <span className="min-w-0 flex-1 space-y-1 [overflow-wrap:anywhere]">
              <span className="block font-bold text-slate-900">{item.title}</span>
              <Deadline value={item.due_at} />
            </span>
            <span className="text-right text-sm font-semibold text-emerald-900">
              {item.submitted_at ? t("assign.submitted") + " · " + item.correct_count + "/3" :
                t(item.closed ? "assign.closed" : teacher ? "assign.open" : "assign.active")}
            </span>
            <ChevronRight size={16} className="shrink-0" aria-hidden />
          </Link>
        </li>)}
      </ul>
    </section>
  );
}
