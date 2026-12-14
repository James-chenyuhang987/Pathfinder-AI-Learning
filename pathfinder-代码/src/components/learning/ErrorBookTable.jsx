import React from "react";
import { Link } from "react-router-dom";
import { Check, ChevronRight } from "lucide-react";
import { useLanguage } from "@/lib/LanguageContext";

export default function ErrorBookTable({ errors, onToggleReview, updating }) {
  const { formatDate, t } = useLanguage();
  if (!errors?.length) return (
    <div className="px-4 py-12 text-center text-slate-500">
      <p className="text-lg font-bold">{t("errorBook.emptyTitle")}</p>
      <p className="mt-1 text-sm">{t("errorBook.emptyDescription")}</p>
    </div>
  );

  return (
    <ol className="divide-y divide-slate-100">
      {errors.map((entry, index) => (
        <li key={entry.id} data-entry-id={entry.id} className="min-w-0 space-y-3 break-words p-4 text-sm [overflow-wrap:anywhere] sm:p-6">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="rounded-lg bg-emerald-50 px-2 py-1 font-bold text-emerald-900">{entry.core_test_point}</span>
            <span>{t(entry.question_type === "basic" ? "errorBook.basic" : "errorBook.advanced")}</span>
            <span>{formatDate(entry.error_date)}</span>
            {entry.error_count > 1 && <span>{t("errorBook.count")} {entry.error_count}</span>}
          </div>
          <h3 className="font-bold leading-6 text-slate-900">{index + 1}. {entry.original_question || entry.question_condensed}</h3>
          <details className="rounded-xl bg-slate-50 px-4 py-3">
            <summary className="cursor-pointer font-semibold text-emerald-900">{t("errorBook.details")}</summary>
            <dl className="mt-3 grid gap-3 leading-6 sm:grid-cols-2">
              <div><dt className="text-xs text-slate-600">{t("errorBook.yourAnswer")}</dt><dd className="text-red-800">{entry.user_answer}</dd></div>
              <div><dt className="text-xs text-slate-600">{t("errorBook.correct")}</dt><dd className="text-emerald-800">{entry.correct_answer}</dd></div>
              <div className="sm:col-span-2"><dt className="text-xs text-slate-600">{t("errorBook.reason")}</dt><dd>{entry.error_reason}</dd></div>
            </dl>
          </details>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 font-semibold">
              <input type="checkbox" className="h-5 w-5 accent-emerald-800" checked={entry.review_completed}
                disabled={!!updating} onChange={() => onToggleReview(entry)} />
              {t(entry.review_completed ? "errorBook.reviewed" : "errorBook.review")}
              {entry.review_completed && <Check size={15} className="text-emerald-800" />}
            </label>
            {entry.check_in_id && <Link to={"/DailyCheckIn?record_id=" + entry.check_in_id}
              className="inline-flex min-h-10 items-center gap-1 font-semibold text-emerald-900">
              {t("errorBook.openLesson")}<ChevronRight size={15} />
            </Link>}
          </div>
        </li>
      ))}
    </ol>
  );
}
