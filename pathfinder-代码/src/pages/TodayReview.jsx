import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowLeft, Check, RotateCcw } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import QuestionCoach from "@/components/learning/QuestionCoach";
import MarkdownContent from "@/components/ui/markdown-content";
import { Textarea } from "@/components/ui/textarea";
import { mistakeReviewKey, useMistakeReview } from "@/hooks/use-mistake-review";
import { useAuth } from "@/lib/AuthContext";
import { useLanguage } from "@/lib/LanguageContext";

function ReviewQuestion({ item, number, total, advance, reload }) {
  const { user } = useAuth();
  const { formatDate, t } = useLanguage();
  const queryClient = useQueryClient();
  const [steps, setSteps] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [nextDue, setNextDue] = useState(null);
  const [failure, setFailure] = useState(null);
  const questionHeading = useRef(null);
  const answerHeading = useRef(null);
  const nextButton = useRef(null);

  useEffect(() => {
    questionHeading.current?.focus();
  }, []);

  useEffect(() => {
    if (revealed) answerHeading.current?.focus();
  }, [revealed]);

  useEffect(() => {
    if (nextDue) nextButton.current?.focus();
  }, [nextDue]);

  async function save(recalled) {
    setSaving(true);
    setFailure(null);
    try {
      const date = await base44.operations.recordMistakeReview(item, recalled, user.id);
      setNextDue(date);
      void queryClient.invalidateQueries({ queryKey: mistakeReviewKey(user.id) });
    } catch (error) {
      setFailure(["PT404", "PT409"].includes(error?.code) ? "changed" : "save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="min-w-0 space-y-5 break-words rounded-2xl border border-slate-200/80 bg-white p-5 [overflow-wrap:anywhere] sm:p-7">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 ref={questionHeading} tabIndex={-1} className="text-lg font-bold text-slate-900">
          {t("review.questionNumber", { number, total })}
        </h2>
        <p className="text-sm font-semibold text-emerald-900">{item.topic}</p>
      </header>
      <div className="space-y-2 overflow-x-auto rounded-xl bg-slate-50 p-4 leading-relaxed text-slate-800">
        <MarkdownContent>{item.question}</MarkdownContent>
      </div>
      <label className="block space-y-2 font-semibold text-slate-800">
        <span>{t("review.yourAnswer")}</span>
        <Textarea required value={steps} onChange={(event) => setSteps(event.target.value)} readOnly={revealed} maxLength={4000} rows={3} className="text-base font-normal" />
      </label>
      {!revealed ? (
        <Button type="button" disabled={!steps.trim()} onClick={() => setRevealed(true)}
          className="min-h-11 w-full bg-[#104c3d] hover:bg-emerald-950 sm:w-auto">
          {t("review.showAnswer")}
        </Button>
      ) : (
        <div className="space-y-4">
          <div className="space-y-2 overflow-x-auto rounded-xl bg-emerald-50 p-4 text-emerald-950">
            <h3 ref={answerHeading} tabIndex={-1} className="font-bold">{t("review.answer")}</h3>
            <MarkdownContent>{item.correct_answer}</MarkdownContent>
            {item.explanation && <div className="mt-2 border-t border-emerald-200 pt-3 text-sm">
              <MarkdownContent>{item.explanation}</MarkdownContent>
            </div>}
          </div>
          <QuestionCoach question={{ error_id: item.id }} steps={steps} showHints={false} allowVariant />
          {nextDue ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p role="status" className="flex items-center gap-2 text-sm font-semibold text-emerald-950">
                <Check size={17} aria-hidden />{t("review.saved", { date: formatDate(nextDue) })}
              </p>
              <Button ref={nextButton} type="button" className="min-h-11 bg-[#104c3d] hover:bg-emerald-950" onClick={advance}>
                {t(number === total ? "review.finishBatch" : "review.nextQuestion")}
              </Button>
            </div>
          ) : (
            <>
              {failure && <p role="alert" className="text-sm font-medium text-rose-800">
                {t(failure === "changed" ? "review.changed" : "review.saveFailed")}
              </p>}
              {failure === "changed" ? (
                <Button type="button" variant="outline" onClick={reload}>{t("review.reloadQueue")}</Button>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Button type="button" variant="outline" className="min-h-11" disabled={saving}
                    onClick={() => save(false)}>{t("review.again")}</Button>
                  <Button type="button" className="min-h-11 bg-[#104c3d] hover:bg-emerald-950" disabled={saving}
                    onClick={() => save(true)}>{t("review.recalled")}</Button>
                  {saving && <p role="status" className="text-sm text-slate-600">{t("review.saving")}</p>}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}

function ReviewBatch({ queue, reload, fetching }) {
  const { formatDate, t } = useLanguage();
  const [items, setItems] = useState(() => queue.items);
  useEffect(() => {
    if (!items.length && queue.items.length) setItems(queue.items);
  }, [items.length, queue.items]);
  const [index, setIndex] = useState(0);
  const item = items[index];
  if (item) return <ReviewQuestion
    key={item.id} item={item} number={index + 1} total={items.length}
    advance={() => setIndex(index + 1)} reload={reload} />;

  const message = queue.due_count
    ? t("review.dueCount", { count: queue.due_count })
    : queue.next_due_on
      ? t("review.nextDue", { date: formatDate(queue.next_due_on) })
      : t("review.emptyHint");
  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
      <h2 className="text-lg font-bold text-slate-900" role="status">
        {items.length ? t("review.batchDone", { count: items.length }) : t("review.empty")}
      </h2>
      <p className="text-slate-600">{message}</p>
      <div className="flex flex-wrap gap-3">
        {queue.due_count > 0 && <Button type="button" onClick={reload} disabled={fetching}
          className="min-h-11 bg-[#104c3d] hover:bg-emerald-950">{t("review.nextBatch")}</Button>}
        <Button asChild variant="outline" className="min-h-11"><Link to="/Dashboard">{t("nav.dashboard")}</Link></Button>
      </div>
    </section>
  );
}

export default function TodayReview() {
  const { t } = useLanguage();
  const query = useMistakeReview(5);
  const [batch, setBatch] = useState(0);
  const [reloadFailed, setReloadFailed] = useState(false);
  const ready = query.isFetchedAfterMount && query.data;

  async function reload() {
    setReloadFailed(false);
    const result = await query.refetch();
    if (result.isSuccess) setBatch((previous) => previous + 1);
    else setReloadFailed(true);
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4 sm:p-7">
      <Link to="/ErrorBook" className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-emerald-900 hover:underline">
        <ArrowLeft size={16} aria-hidden />{t("nav.errors")}
      </Link>
      <header className="space-y-2">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-[#183f34]">
          <RotateCcw size={23} aria-hidden />{t("review.title")}
        </h1>
        <p className="text-sm leading-relaxed text-slate-600">{t("review.instructions")}</p>
      </header>
      {!ready && query.isFetching && <p role="status">{t("common.loading")}</p>}
      {(reloadFailed || query.isError) && (
        <div className="space-y-3 rounded-xl border border-rose-200 bg-white p-4">
          <p role="alert">{t("review.loadFailed")}</p>
          <Button type="button" variant="outline" disabled={query.isFetching} onClick={reload}>{t("auth.retry")}</Button>
        </div>
      )}
      {ready && <ReviewBatch key={batch} queue={query.data} reload={reload} fetching={query.isFetching} />}
    </div>
  );
}
