import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ClipboardCheck } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import { useLanguage } from "@/lib/LanguageContext";
import { assignmentKey } from "@/hooks/use-assignments";
import AssignmentList, { Deadline } from "@/components/learning/AssignmentList";
import PracticeBuilder from "@/components/learning/PracticeBuilder";
import { PracticeQuiz } from "@/components/learning/PracticeQuiz";
import { Button } from "@/components/ui/button";

const card = "space-y-4 rounded-2xl border bg-white p-4 sm:p-6";
const primary = "min-h-11 bg-[#104c3d] hover:bg-emerald-950";
const input = "mt-1 block min-h-11 min-w-0 w-full rounded-xl border bg-slate-50 px-3 text-base font-normal";

function Publish({ preview, busy, setBusy }) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [title, setTitle] = useState(preview.topic);
  const [deadline, setDeadline] = useState("");
  const [error, setError] = useState(null);

  async function publish(event) {
    event.preventDefault();
    if (busy || !title.trim()) return;
    const due = new Date(deadline);
    if (!(due.getTime() > Date.now())) {
      setError("assign.future");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const id = await base44.operations.publishAssignment(preview, title, due.toISOString(), user.id);
      void queryClient.invalidateQueries({ queryKey: assignmentKey(user) });
      navigate("/Assignments?id=" + id, { replace: true });
    } catch {
      setError("assign.failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-4">
      <h2 className="font-bold text-emerald-950">{t("assign.preview")}</h2>
      <p className="text-sm text-slate-600">{t("assign.check")}</p>
      <PracticeQuiz showAnswers questions={preview.questions} paragraphs={preview.paragraphs} />
      <form onSubmit={publish} className={card}>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="min-w-0 text-sm font-bold">{t("assign.title")}
            <input className={input} maxLength={140} value={title} disabled={busy} required onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="min-w-0 text-sm font-bold">{t("assign.deadline")}
            <input className={input} type="datetime-local" value={deadline} disabled={busy} required onChange={(e) => {
              setDeadline(e.target.value);
              setError(null);
            }} />
          </label>
        </div>
        {error && <p role="alert" className="text-rose-800">{t(error)}</p>}
        <Button type="submit" disabled={busy || !title.trim() || !deadline} className={primary}>
          {t(busy ? "common.loading" : "assign.publish")}
        </Button>
      </form>
    </section>
  );
}

function Composer() {
  const [busy, setBusy] = useState(false);
  const { t } = useLanguage();
  return <>
    <p className="text-slate-600">{t("assign.intro")}</p>
    <PracticeBuilder disabled={busy} renderPreview={(preview) =>
      <Publish key={preview.id} preview={preview} busy={busy} setBusy={setBusy} />} />
  </>;
}

function ClassReport({ quiz, refresh, busy }) {
  const { t, formatDate } = useLanguage();
  const questions = useRef(null);
  const done = quiz.members.filter((s) => s.submitted_at).length;
  function jump(number) {
    const target = questions.current?.querySelectorAll("fieldset")[number - 1];
    target?.scrollIntoView({ block: "center" });
    target?.focus({ preventScroll: true });
  }
  return <>
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold">{t("assign.roster", { done, total: quiz.members.length })}</h3>
        <Button variant="outline" onClick={refresh} disabled={busy}>{t("assign.refresh")}</Button>
      </div>
      {quiz.members.length === 0 && <p className="text-sm text-slate-600">{t("assign.noMembers")}</p>}
      <ul className="max-h-72 divide-y overflow-y-auto">
        {quiz.members.map((student) => (
          <li key={student.email} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <span className="min-w-0 [overflow-wrap:anywhere]">{student.email}</span>
            <span className={student.submitted_at ? "font-semibold text-emerald-900" : "text-slate-500"}>
              {student.submitted_at ? formatDate(student.submitted_at, { hour: "numeric", minute: "2-digit" }) +
                " · " + student.correct_count + "/" + quiz.questions.length : t("assign.missing")}
            </span>
          </li>
        ))}
      </ul>
    </section>
    <section className={card}>
      <h3 className="font-bold">{t("assign.review")}</h3>
      <p className="text-sm text-slate-600">{t("assign.reviewHelp")}</p>
      <ol className="space-y-2">
        {quiz.mistakes.map(({ number, count }) => (
          <li key={number}>
            <button type="button" onClick={() => jump(number)} className="w-full rounded-xl bg-slate-50 p-3 text-left text-sm hover:bg-emerald-50">
              <span className="mb-1 flex items-center justify-between gap-2 font-bold">
                {t("assign.one", { number })}<span className={count ? "text-rose-800" : "text-emerald-900"}>{t("assign.wrong", { count })}</span>
              </span>
              {quiz.questions[number - 1].prompt}
            </button>
          </li>
        ))}
      </ol>
    </section>
    <div ref={questions}><PracticeQuiz questions={quiz.questions} paragraphs={quiz.paragraphs} showAnswers /></div>
  </>;
}

function restoreSelections(key, questions) {
  let saved;
  try {
    saved = JSON.parse(sessionStorage.getItem(key));
  } catch {
    // A student can still work if this browser does not allow storage.
  }
  return questions.map((q, i) => {
    const value = saved?.[i];
    return Number.isInteger(value) && value >= 0 && value < q.choices.length ? value : null;
  });
}

function StudentWork({ quiz, queryKey }) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const client = useQueryClient();
  const draftKey = "pathfinder:assignment:v1:" + user.id + ":" + quiz.id;
  const [answers, setAnswers] = useState(() => restoreSelections(draftKey, quiz.questions));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const done = !!quiz.submitted_at;
  const closed = quiz.closed || error === "assign.closed";
  useEffect(() => {
    try {
      if (done || closed) sessionStorage.removeItem(draftKey);
      else sessionStorage.setItem(draftKey, JSON.stringify(answers));
    } catch {
      // Submission is independent of local draft storage.
    }
  }, [answers, draftKey, done, closed]);
  async function submit() {
    if (done || saving || closed || answers.includes(null)) return;
    setError(null);
    setSaving(true);
    try {
      await client.cancelQueries({ queryKey, exact: true });
      const result = await base44.operations.submitAssignment(quiz.id, answers, user.id);
      client.setQueryData(queryKey, result);
      void client.invalidateQueries({ queryKey: assignmentKey(user), exact: true });
    } catch (failure) {
      setError(failure.code === "PT409" ? "assign.closed" : "assign.failed");
    } finally {
      setSaving(false);
    }
  }
  return <>
    {done && <p role="status" className="rounded-xl bg-emerald-50 p-4 font-bold text-emerald-900">
      {t("assign.submitted")} · {t("practice.score", { correct: quiz.correct_count, total: quiz.questions.length })}
    </p>}
    <PracticeQuiz questions={quiz.questions} paragraphs={quiz.paragraphs}
      selected={done ? quiz.answers : answers} showAnswers={done} disabled={saving || closed}
      onSelect={(index, choice) => setAnswers((old) => old.map((v, i) => i === index ? choice : v))}>
      {!done && <div className="space-y-3">
        {closed ? <p role="status" className="font-bold text-rose-800">{t("assign.closed")}</p> : <>
          <p className="text-sm text-slate-600">{t("assign.confirm")}</p>
          {error && <p role="alert" className="text-rose-800">{t(error)}</p>}
          <Button type="button" disabled={saving || answers.includes(null)} onClick={submit} className={primary}>
            <ClipboardCheck />{t(saving ? "common.loading" : "assign.submit")}
          </Button>
        </>}
      </div>}
    </PracticeQuiz>
  </>;
}

function Assignment({ id }) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const queryKey = [...assignmentKey(user), id];
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => base44.operations.getAssignment(id, signal),
    refetchOnWindowFocus: true,
    retry: false,
  });
  if (query.isError) return <div className={card}>
    <p role="alert">{t("assign.error")}</p>
    <Button onClick={() => query.refetch()}>{t("auth.retry")}</Button>
  </div>;
  if (!query.data) return <p role="status">{t("common.loading")}</p>;
  const quiz = query.data;
  return <>
    <div>
      <h2 className="text-xl font-bold">{quiz.title}</h2>
      <Deadline value={quiz.due_at} />
    </div>
    {user.app_role === "teacher"
      ? <ClassReport quiz={quiz} busy={query.isFetching} refresh={() => query.refetch()} />
      : <StudentWork key={user.id} quiz={quiz} queryKey={queryKey} />}
  </>;
}

export default function Assignments() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const [params] = useSearchParams();
  const create = params.has("new") && user.app_role === "teacher";
  const id = params.get("id");
  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4 text-slate-800 [overflow-wrap:anywhere] sm:p-7 lg:p-10">
      {(create || id) && <Link to="/Assignments" className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-900 hover:underline">
        <ArrowLeft size={16} />{t("assign.back")}
      </Link>}
      <h1 className="text-2xl font-extrabold text-[#183f34]">{t(create ? "assign.new" : "nav.assignments")}</h1>
      {create ? <Composer /> : id ? <Assignment id={id} key={id} /> : <AssignmentList />}
    </div>
  );
}
