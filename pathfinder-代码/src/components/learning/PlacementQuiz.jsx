import { useState } from "react";
import { placementQuestions, placementResult } from "@/lib/placement";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/lib/LanguageContext";
import { PracticeQuiz } from "./PracticeQuiz";

export default function PlacementQuiz({ saved, onChange, setTakingQuiz }) {
  const { t } = useLanguage();
  const [choices, setChoices] = useState(null);
  const result = placementResult(saved);
  return (
    <section className="space-y-3 rounded-2xl bg-emerald-50 p-3 sm:p-4">
      <h3 className="font-bold text-emerald-950">{t("placement.title")}</h3>
      {result ? <>
        <p role="status" className="font-semibold text-emerald-950">
          {t("practice.score", { correct: result.score, total: 6 })} · {t("placement.level", { level: t("placement." + result.level) })}
        </p>
        <Button variant="outline" type="button" onClick={() => onChange(null)}>{t("placement.remove")}</Button>
      </> : choices ? <>
        <PracticeQuiz questions={placementQuestions} selected={choices}
          onSelect={(index, value) => setChoices((old) => old.map((answer, i) => i === index ? value : answer))} />
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={choices.includes(null)} onClick={() => {
            onChange(choices);
            setChoices(null);
            setTakingQuiz(false);
          }}>{t("placement.done")}</Button>
          <Button variant="outline" type="button" onClick={() => { setChoices(null); setTakingQuiz(false); }}>{t("placement.skip")}</Button>
        </div>
      </> : <>
        <p className="text-sm text-emerald-900">{t("placement.intro")}</p>
        <Button type="button" variant="outline" onClick={() => { setChoices(placementQuestions.map(() => null)); setTakingQuiz(true); }}>
          {t("placement.start")}
        </Button>
      </>}
    </section>
  );
}
