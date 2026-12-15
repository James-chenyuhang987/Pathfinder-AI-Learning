import { useEffect, useId, useRef, useState } from "react";
import { Check, BookOpenText, X } from "lucide-react";
import { useLanguage } from "@/lib/LanguageContext";
import { Button } from "@/components/ui/button";

export function SourceText({ paragraphs, selection, onReturn }) {
  const { t } = useLanguage();
  if (!paragraphs.length) return null;
  return (
    <section className="rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
      <h3 className="mb-3 flex items-center gap-2 font-bold text-slate-800">
        <BookOpenText size={17} aria-hidden />{t("practice.source")}
      </h3>
      <ol className="space-y-2">
        {paragraphs.map((text, index) => {
          const active = index + 1 === selection?.paragraph;
          const offset = active ? text.indexOf(selection.quote) : -1;
          return (
            <li key={index} data-paragraph={index + 1} tabIndex={-1}
              className={"flex scroll-mt-20 gap-3 rounded-lg p-2 text-sm leading-6 " +
                (active ? "bg-amber-50 text-slate-950 outline-amber-600" : "text-slate-700")}>
              <span className="font-mono text-xs leading-6 text-slate-500">{index + 1}</span>
              <div className="min-w-0 [overflow-wrap:anywhere]">
                {offset < 0 ? text : <>{text.slice(0, offset)}
                  <mark className="rounded bg-amber-200">{selection.quote}</mark>
                  {text.slice(offset + selection.quote.length)}</>}
                {active && <button type="button" className="block min-h-10 font-bold text-emerald-900 underline" onClick={onReturn}>
                  {t("practice.back")}
                </button>}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function PracticeQuiz({
  questions, paragraphs = [], selected = [], onSelect = null, showAnswers = false, disabled = false, children = null,
}) {
  const { t } = useLanguage();
  const quizId = useId();
  const sourceRef = useRef(null);
  const returnTo = useRef(null);
  const [selection, setSelection] = useState(null);

  useEffect(() => {
    if (!showAnswers) {
      setSelection(null);
      returnTo.current = null;
      return;
    }
    if (!selection) return;
    const paragraph = sourceRef.current?.querySelector('[data-paragraph="' + selection.paragraph + '"]');
    paragraph?.focus({ preventScroll: true });
    (paragraph?.querySelector("mark") || paragraph)?.scrollIntoView({ block: "center" });
  }, [selection, showAnswers]);

  function jumpToSource(item, button) {
    returnTo.current = button;
    setSelection({ paragraph: item.paragraph, quote: item.quote });
  }

  return (
    <div className="min-w-0 space-y-4 [overflow-wrap:anywhere]">
      {questions.map((item, index) => {
        const choice = selected[index];
        return (
          <fieldset key={index} tabIndex={-1} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
            <legend className="sr-only">{t("answers.question", { number: index + 1 })}</legend>
            <p className="mb-3 font-semibold leading-6 text-slate-900">{index + 1}. {item.prompt}</p>
            <div className="space-y-2">
              {item.choices.map((option, value) => {
                const correct = showAnswers && value === item.answer;
                const wrong = showAnswers && value === choice && !correct;
                const selectedStyle = value === choice ? "border-emerald-600 bg-emerald-50" : "border-slate-200";
                const style = correct ? "border-emerald-600 bg-emerald-50 text-emerald-950"
                  : wrong ? "border-rose-300 bg-rose-50 text-rose-950" : selectedStyle;
                return (
                  <label key={value} className={"flex min-h-11 items-center gap-3 rounded-xl border p-3 text-sm " +
                    style + (showAnswers || disabled ? "" : " cursor-pointer hover:border-emerald-700")}>
                    <input type="radio" name={quizId + "-" + index} checked={choice === value}
                      disabled={showAnswers || disabled} className="h-4 w-4 shrink-0 accent-emerald-900"
                      onChange={() => onSelect?.(index, value)} />
                    <span className="min-w-0 flex-1">{option}</span>
                    {correct && <Check aria-label={t("practice.right")} className="shrink-0 text-emerald-800" size={17} />}
                    {wrong && <X aria-label={t("practice.wrong")} className="shrink-0 text-rose-800" size={17} />}
                  </label>
                );
              })}
            </div>
            {showAnswers && <div className="mt-3 space-y-1 text-sm leading-6 text-slate-700">
              <p className="font-bold text-emerald-900">{t("practice.solution", { answer: item.choices[item.answer] })}</p>
              <p>{item.paragraph && <strong>{t("practice.evidence")} </strong>}{item.explanation}</p>
              {item.paragraph && <button type="button" onClick={(e) => jumpToSource(item, e.currentTarget)}
                className="inline-flex min-h-10 items-center gap-2 font-bold text-emerald-900 underline underline-offset-4">
                <BookOpenText aria-hidden size={16} />{t("practice.goTo", { number: item.paragraph })}
              </button>}
            </div>}
          </fieldset>
        );
      })}
      {children}
      {showAnswers && paragraphs.length > 0 && <div ref={sourceRef}>
        <SourceText paragraphs={paragraphs} selection={selection} onReturn={() => {
          returnTo.current?.focus({ preventScroll: true });
          returnTo.current?.scrollIntoView({ block: "center" });
        }} />
      </div>}
    </div>
  );
}

export function SelfPractice({ questions, paragraphs = [] }) {
  const { t } = useLanguage();
  const [answers, setAnswers] = useState(() => questions.map(() => null));
  const [checked, setChecked] = useState(false);
  const correct = questions.filter((q, i) => q.answer === answers[i]).length;
  return (
    <PracticeQuiz questions={questions} paragraphs={paragraphs} selected={answers}
      onSelect={(index, value) => setAnswers((old) => old.map((a, i) => i === index ? value : a))}
      showAnswers={checked}>
      {checked ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-bold text-emerald-950" role="status">{t("practice.score", { correct, total: questions.length })}</p>
          <Button type="button" variant="outline" onClick={() => {
            setAnswers(questions.map(() => null));
            setChecked(false);
          }}>{t("practice.again")}</Button>
        </div>
      ) : (
        <Button type="button" disabled={answers.includes(null)} className="min-h-11 bg-[#104c3d] hover:bg-emerald-950"
          onClick={() => setChecked(true)}>{t("practice.check")}</Button>
      )}
    </PracticeQuiz>
  );
}
