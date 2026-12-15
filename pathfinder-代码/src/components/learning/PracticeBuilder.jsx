import { useRef, useState } from "react";
import { Loader2, Sparkles, FileUp } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/AuthContext";
import { useLanguage } from "@/lib/LanguageContext";
import { SelfPractice } from "./PracticeQuiz";
import { pdfNotes } from "@/lib/pdf-notes";

export default function PracticeBuilder({ renderPreview = null, disabled = false }) {
  const { t, language } = useLanguage();
  const { user } = useAuth();
  const [fromNotes, setFromNotes] = useState(!renderPreview);
  const [notes, setNotes] = useState("");
  const [topic, setTopic] = useState("");
  const pdfInput = useRef(null);
  const [reading, setReading] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const [preview, setPreview] = useState(null);
  const paragraphs = notes.trim().split(/\r\n?|\n/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean);
  const valid = fromNotes
    ? notes.length <= 12000 && paragraphs.join(" ").length >= 20 && paragraphs.length <= 200
    : !!topic.trim();
  function reset() {
    setPreview(null);
    setError(null);
  }
  async function importNotes(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = "";
    setReading(true);
    setError(null);
    try {
      const text = await pdfNotes(file);
      setNotes((old) => [old, text].filter(Boolean).join("\n"));
      reset();
    } catch (failure) {
      setError(["pdf.size", "pdf.empty"].includes(failure.message) ? failure.message : "pdf.error");
    } finally {
      setReading(false);
    }
  }
  async function generate() {
    if (pending || disabled || !valid) return;
    reset();
    setPending(true);
    try {
      const result = await base44.operations.generatePractice(fromNotes ? { notes } : { topic: topic.trim() }, language, user.id);
      setPreview({ ...result, topic: fromNotes ? "" : topic.trim(), id: crypto.randomUUID() });
    } catch (failure) {
      setError(failure.status === 429 ? "practice.limit" : "practice.failed");
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="space-y-5">
      <fieldset disabled={pending || disabled || reading} className="min-w-0 space-y-4 rounded-2xl border bg-white p-4 sm:p-6">
        {renderPreview && <div className="flex gap-2" role="group" aria-label={t("practice.choose")}>
          {[false, true].map((value) => (
            <Button key={String(value)} type="button" variant={fromNotes === value ? "default" : "outline"}
              aria-pressed={fromNotes === value} onClick={() => {
                if (value !== fromNotes) { setFromNotes(value); reset(); }
              }}>{t(value ? "practice.fromNotes" : "practice.fromTopic")}</Button>
          ))}
        </div>}
        {fromNotes ? <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="practice-notes" className="font-bold">{t("practice.notes")}</label>
            <input hidden type="file" accept="application/pdf,.pdf" ref={pdfInput} onChange={importNotes} />
            <Button variant="outline" type="button" onClick={() => pdfInput.current?.click()}>
              <FileUp size={15} />{t(reading ? "pdf.loading" : "pdf.choose")}
            </Button>
          </div>
          <p className="text-xs leading-5 text-slate-600">{t("pdf.info")}</p>
          <textarea id="practice-notes" rows={7} value={notes} aria-describedby="notes-help"
            className="block w-full rounded-xl border bg-slate-50 p-3 leading-6"
            onChange={(e) => { setNotes(e.target.value); reset(); }} />
          <div className="flex flex-wrap items-start gap-2 text-xs leading-5 text-slate-600">
            <p id="notes-help" className="min-w-[12rem] flex-1">{t("practice.help")}</p>
            <span className={notes.length > 12000 || paragraphs.length > 200 ? "font-bold text-rose-800" : ""}>
              {notes.length} / 12,000
            </span>
          </div>
          {(notes.length > 12000 || paragraphs.length > 200) && <p role="alert" className="text-sm text-rose-800">{t("pdf.shorten")}</p>}
        </div> : <label className="block font-bold">{t("practice.topic")}
          <input className="mt-2 block w-full rounded-xl border bg-slate-50 p-3 font-normal"
            value={topic} placeholder={t("practice.topicHint")} maxLength={140}
            onChange={(e) => { setTopic(e.target.value); reset(); }} />
        </label>}
        <Button type="button" onClick={generate} disabled={!valid || pending || disabled}
          className="min-h-11 bg-[#104c3d] hover:bg-emerald-950">
          {pending ? <Loader2 className="animate-spin" /> : <Sparkles />}
          {t(pending ? "practice.generating" : preview ? "practice.regenerate" : "practice.generate")}
        </Button>
        {error && <p role="alert" className="text-sm text-rose-800">{t(error)}</p>}
      </fieldset>
      {preview && !reading && (renderPreview ? renderPreview(preview) : <SelfPractice key={preview.id} {...preview} />)}
    </div>
  );
}
