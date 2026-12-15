import React, { useState } from "react";
import { Send, CheckCircle } from "lucide-react";
import QuestionCoach from "./QuestionCoach";
import { useLanguage } from "@/lib/LanguageContext";
import { lessonQuestions } from "@/lib/learning-content";
import { readAnswers, writeAnswers } from "@/lib/answer-drafts";

function parseSavedAnswers(value, count) {
  if (!value) return Array(count).fill("");
  if (Array.isArray(value)) {
    return Array.from({ length: count }, (_, index) =>
      typeof value[index] === "string" ? value[index] : "");
  }
  if (typeof value !== "string") return Array(count).fill("");

  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) {
      return Array.from({ length: count }, (_, index) =>
        typeof parsed[index] === "string" ? parsed[index] : "");
    }
  } catch {
    // Legacy records used a numbered plain-text format.
  }

  const matches = [...value.matchAll(/(?:^|\s)(\d+)\.([\s\S]*?)(?=\s+\d+\.|$)/g)];
  const answers = Array(count).fill("");
  matches.forEach(([, number, answer]) => {
    const index = Number(number) - 1;
    if (index >= 0 && index < count) answers[index] = answer.trim();
  });
  return answers;
}

export default function AnswerSubmission({ userId, record, onSubmit, loading, draftRef }) {
  const { t } = useLanguage();
  const reviewOnly = record.scenario_type === "conflict_avoidance";
  const questions = React.useMemo(() => lessonQuestions(record.content, reviewOnly), [record.content, reviewOnly]);
  const [answers, setAnswers] = useState(() => {
    const draft = draftRef.current?.recordId === record.id
      ? draftRef.current : readAnswers(userId, record.id);
    return {
      basic: parseSavedAnswers(draft?.basic ?? record.user_answers_basic, 10),
      advanced: parseSavedAnswers(draft?.advanced ?? record.user_answers_advanced, reviewOnly ? 0 : 5),
    };
  });
  const [saved, setSaved] = useState(null);
  const all = [...answers.basic, ...answers.advanced];
  const answered = all.filter((value) => value.trim()).length;
  function change(group, index, value) {
    const next = { ...answers, [group]: answers[group].map((old, i) => i === index ? value : old) };
    setAnswers(next);
    draftRef.current = { recordId: record.id, ...next };
    setSaved(writeAnswers(userId, record.id, next));
  }
  return (
    <form className="space-y-6" onSubmit={(event) => {
      event.preventDefault();
      if (!loading && answered === all.length) onSubmit(answers);
    }}>
      <div className="flex flex-wrap justify-between gap-2 text-sm font-semibold text-emerald-800">
        <span>{t("answers.progress", { answered, count: all.length })}</span>
        {saved !== null && <span role="status" className={saved ? "text-slate-500" : "text-red-700"}>{t(saved ? "answers.saved" : "answers.offline")}</span>}
      </div>
      {["basic", "advanced"].map((group) => answers[group].length > 0 && (
        <fieldset key={group} className="min-w-0 space-y-5">
          <legend className="flex items-center gap-2 font-bold text-emerald-900">
            <CheckCircle size={18} />{t(reviewOnly ? "answers.reviewQuestions" : group === "basic" ? "answers.basicQuestions" : "answers.advancedQuestions")}
          </legend>
          {answers[group].map((answer, index) => (
            <div key={index} className="break-words text-sm leading-6 text-slate-800">
              <label className="block">
              <span className="mr-2 font-bold text-emerald-800">{t("answers.question", { number: index + 1 })}</span>
              {questions[group][index]}
              <textarea name={group + "_" + (index + 1)} required rows={2} maxLength={2000} disabled={loading}
                className="mt-2 block w-full resize-y rounded-xl border bg-slate-50/80 px-3 py-2 text-base focus:border-emerald-600 focus:bg-white"
                placeholder={t("answers.placeholder")} value={answer} onChange={(event) => change(group, index, event.target.value)} />
              </label>
              <QuestionCoach question={{ record_id: record.id, question_id: group + "_" + (index + 1) }} steps={answer} />
            </div>
          ))}
        </fieldset>
      ))}
      <button type="submit" disabled={loading || answered !== all.length}
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-900 px-3 font-bold text-white disabled:bg-slate-400">
        <Send size={17} />{t(loading ? "answers.grading" : "answers.submit")}
      </button>
    </form>
  );
}
