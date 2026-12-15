import { useState } from "react";
import { Lightbulb, Loader2, Shuffle } from "lucide-react";
import { useLanguage } from "@/lib/LanguageContext";
import { useAuth } from "@/lib/AuthContext";
import { base44 } from "@/api/base44Client";
import { SelfPractice } from "./PracticeQuiz";

export default function QuestionCoach({ question, steps = "", allowVariant = false, showHints = true }) {
  const { user } = useAuth();
  const { t, language } = useLanguage();
  const [hints, setHints] = useState([]);
  const [variant, setVariant] = useState(null);
  const [pending, setPending] = useState(null);
  const [error, setError] = useState(null);

  async function request(kind) {
    if (pending) return;
    setPending(kind);
    setError(null);
    try {
      if (kind === "hint") {
        const { hint } = await base44.operations.questionHint(question, steps, hints.at(-1), language, user.id);
        setHints((previous) => [...previous, hint]);
      } else {
        const { questions } = await base44.operations.questionVariant(question, language, user.id);
        setVariant(questions);
      }
    } catch (failure) {
      setError(failure.status === 429 ? "practice.limit" : "coach.failed");
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="space-y-2 text-sm">
      {hints.length > 0 && <ol className="space-y-2 rounded-xl bg-amber-50 p-3 leading-6 text-amber-950" aria-live="polite">
        {hints.map((hint, index) => <li key={index}>{hint}</li>)}
      </ol>}
      <div className="flex flex-wrap gap-x-5">
        {showHints && hints.length < 2 && <button type="button" className="inline-flex min-h-10 items-center gap-2 font-semibold text-emerald-900 disabled:opacity-60"
          disabled={!!pending} onClick={() => request("hint")}>
          {pending === "hint" ? <Loader2 size={16} className="animate-spin" /> : <Lightbulb size={16} />}
          {t(hints.length ? "coach.next" : "coach.hint")}
        </button>}
        {allowVariant && !variant && <button type="button" className="inline-flex min-h-10 items-center gap-2 font-semibold text-emerald-900 disabled:opacity-60"
          disabled={!!pending} onClick={() => request("variant")}>
          {pending === "variant" ? <Loader2 size={16} className="animate-spin" /> : <Shuffle size={16} />}
          {t("coach.variant")}
        </button>}
      </div>
      {error && <p role="alert" className="text-rose-800">{t(error)}</p>}
      {variant && <div className="space-y-3 rounded-xl bg-slate-50 p-3">
        <h4 className="font-bold text-emerald-900">{t("coach.newQuestion")}</h4>
        <SelfPractice questions={variant} />
      </div>}
    </div>
  );
}

export function MistakeCoach({ entry }) {
  const { t } = useLanguage();
  const [steps, setSteps] = useState(entry.user_answer || "");
  const [checked, setChecked] = useState(false);
  return (
    <div className="space-y-2">
      <label className="block text-sm font-semibold text-slate-800">
        {t("coach.correction")}
        <textarea rows={2} maxLength={4000} value={steps} onChange={(event) => setSteps(event.target.value)}
          className="mt-2 block w-full rounded-xl border p-3 text-base font-normal" />
      </label>
      <details className="rounded-xl bg-slate-50 px-4 py-3" onToggle={(event) => {
        if (event.currentTarget.open) setChecked(true);
      }}>
        <summary className="cursor-pointer font-semibold text-emerald-900">{t("errorBook.details")}</summary>
        <dl className="mt-3 grid gap-3 leading-6 sm:grid-cols-2">
          <div><dt className="text-xs text-slate-600">{t("errorBook.yourAnswer")}</dt><dd className="text-red-800">{entry.user_answer}</dd></div>
          <div><dt className="text-xs text-slate-600">{t("errorBook.correct")}</dt><dd className="text-emerald-800">{entry.correct_answer}</dd></div>
          <div className="sm:col-span-2"><dt className="text-xs text-slate-600">{t("errorBook.reason")}</dt><dd>{entry.error_reason}</dd></div>
        </dl>
      </details>
      <QuestionCoach question={{ error_id: entry.id }} steps={steps} allowVariant={checked || entry.review_completed} />
    </div>
  );
}
