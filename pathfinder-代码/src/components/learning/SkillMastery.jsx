import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Circle, CircleDot } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/AuthContext";
import { useLanguage } from "@/lib/LanguageContext";
import { additionSkills, skillProgress } from "@/lib/placement";
import { PracticeQuiz } from "./PracticeQuiz";

const statusStyle = {
  passed: { Icon: CheckCircle2, color: "text-emerald-300" },
  practicing: { Icon: CircleDot, color: "text-cyan-300" },
  pending: { Icon: Circle, color: "text-amber-300" },
};

function Answers({ questions, answers, label, date }) {
  const { t, formatDate } = useLanguage();
  const correct = questions.filter((q, i) => answers[i] === q.answer).length;
  return <li className="space-y-2 rounded-xl bg-slate-950/50 p-3 text-sm">
    <div className="flex flex-wrap justify-between gap-1">
      <span className="font-bold">{label} · {t("practice.score", { correct, total: questions.length })}</span>
      <span className="text-xs text-slate-400">{formatDate(date, { hour: "numeric", minute: "2-digit" })}</span>
    </div>
    {questions.map((q, i) => <p key={q.prompt} className="flex flex-wrap gap-x-4 gap-y-1">
      <span>{q.prompt}</span>
      <span className={q.answer === answers[i] ? "text-emerald-300" : "text-rose-300"}>
        {t("placement.selected", { choice: q.choices[answers[i]] })}
      </span>
      <span className="text-slate-300">{t("practice.solution", { answer: q.choices[q.answer] })}</span>
    </p>)}
  </li>;
}

export default function SkillMastery({ plan, result }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const client = useQueryClient();
  const queryKey = ["skill-retests", user.id, plan.id];
  const query = useQuery({ queryKey, queryFn: () => base44.operations.skillRetests(plan.id), refetchOnWindowFocus: true });
  const [index, setIndex] = useState(0);
  const [attempt, setAttempt] = useState(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const history = additionSkills.map((s) => (query.data || []).filter((r) => r.skill === s.key));
  const skill = additionSkills[index];
  const recent = history[index];

  function start() {
    setFailed(false);
    const form = recent.length % skill.retest.length;
    setAttempt({ id: crypto.randomUUID(), skill: skill.key, planId: plan.id, form, answers: [null, null] });
  }
  async function save() {
    if (saving || !attempt || attempt.answers.includes(null)) return;
    setFailed(false);
    setSaving(true);
    try {
      const row = await base44.operations.submitRetest(attempt, user.id);
      client.setQueryData(queryKey, [row, ...query.data.filter((item) => item.id !== row.id)]);
      void client.invalidateQueries({ queryKey });
      setAttempt(null);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mb-6 space-y-4 rounded-2xl border border-slate-700 bg-slate-800/70 p-4 text-white sm:p-6">
      <div className="space-y-1">
        <h2 className="text-lg font-bold">{t("placement.mastery")}</h2>
        <p className="font-semibold text-cyan-200">{t("placement.level", { level: t("placement." + result.level) })}</p>
        <p className="text-sm text-slate-300">{t("placement.how")}</p>
      </div>
      {query.isError && <div className="space-y-2">
        <p role="alert">{t("learning.loadFailed")}</p>
        <Button variant="secondary" onClick={() => query.refetch()}>{t("auth.retry")}</Button>
      </div>}
      {query.isLoading && <p role="status">{t("common.loading")}</p>}
      {query.data && <>
        <div className="grid gap-3 sm:grid-cols-3" aria-live="polite">
          {additionSkills.map((item, i) => {
            const state = skillProgress(i, plan.placement_answers, history[i]);
            const { Icon, color } = statusStyle[state];
            return (
              <button key={item.key} type="button" disabled={saving} aria-pressed={index === i}
                className={"flex flex-wrap items-center gap-3 rounded-xl border p-4 text-left " +
                  (index === i ? "border-cyan-300 bg-cyan-900/50" : "border-slate-600 hover:bg-slate-700")}
                onClick={() => { if (i !== index) { setIndex(i); setAttempt(null); } }}>
                <Icon aria-hidden className={color} />
                <span className="flex-1 font-bold">{t("placement." + item.key)}
                  <span className={"block text-sm " + color}>{t("placement." + state)}</span>
                </span>
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-bold">{t("placement." + skill.key)} · {t("placement.history")}</h3>
          {!attempt && <Button type="button" variant="secondary" onClick={start}>{t("placement.retest")}</Button>}
        </div>
        {attempt ? <div className="space-y-3 text-slate-900">
          <PracticeQuiz questions={skill.retest[attempt.form]} selected={attempt.answers} disabled={saving}
            onSelect={(i, value) => setAttempt((old) => ({
              ...old, answers: old.answers.map((answer, n) => i === n ? value : answer),
            }))} />
          {failed && <p className="text-rose-200" role="alert">{t("placement.failure")}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={saving || attempt.answers.includes(null)} className="bg-emerald-700 hover:bg-emerald-800"
              onClick={save}>{t(saving ? "common.loading" : "placement.send")}</Button>
            <Button type="button" variant="outline" disabled={saving} onClick={() => setAttempt(null)}>{t("placement.cancel")}</Button>
          </div>
        </div> : <ol key={skill.key} className="max-h-96 space-y-3 overflow-y-auto">
          {recent.map((row) => <Answers key={row.id} questions={skill.retest[row.form]} answers={row.answers}
            label={t("placement.attempt")} date={row.created_at} />)}
          <Answers questions={skill.initial} answers={plan.placement_answers.slice(index * 2, index * 2 + 2)}
            label={t("placement.record")} date={plan.created_at} />
        </ol>}
      </>}
    </section>
  );
}
