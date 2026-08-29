import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Send, CheckCircle } from "lucide-react";
import { useLanguage } from "@/lib/LanguageContext";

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

export default function AnswerSubmission({
  onSubmit,
  loading,
  scenarioType,
  initialBasic = "",
  initialAdvanced = "",
}) {
  const { t } = useLanguage();
  const isConflict = scenarioType === "conflict_avoidance";
  const basicCount = 10;
  const advancedCount = isConflict ? 0 : 5;

  const [basicAnswers, setBasicAnswers] = useState(() => parseSavedAnswers(initialBasic, basicCount));
  const [advancedAnswers, setAdvancedAnswers] = useState(() => parseSavedAnswers(initialAdvanced, advancedCount));

  const handleBasicChange = (index, value) => {
    const updated = [...basicAnswers];
    updated[index] = value;
    setBasicAnswers(updated);
  };

  const handleAdvancedChange = (index, value) => {
    const updated = [...advancedAnswers];
    updated[index] = value;
    setAdvancedAnswers(updated);
  };

  const handleSubmit = () => {
    const basicStr = basicAnswers.map((a, i) => `${i + 1}.${a}`).join(" ");
    const advancedStr = advancedAnswers.map((a, i) => `${i + 1}.${a}`).join(" ");
    
    let formatted = `DR/Basic: ${basicStr}`;
    if (!isConflict) {
      formatted += `\nAS/Advanced: ${advancedStr}`;
    }
    
    onSubmit({
      basic: JSON.stringify(basicAnswers),
      advanced: JSON.stringify(advancedAnswers),
      formatted
    });
  };

  const allAnswersFilled =
    basicAnswers.every((answer) => answer.trim() !== "") &&
    advancedAnswers.every((answer) => answer.trim() !== "");

  return (
    <div className="space-y-6">
      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-lg font-semibold text-slate-700 flex items-center gap-2">
            <CheckCircle className="w-5 h-5 text-emerald-500" />
            {isConflict ? t("answers.reviewQuestions") : t("answers.basicQuestions")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-5 gap-3">
            {basicAnswers.map((ans, i) => (
              <div key={i}>
                <Label className="text-xs text-slate-400 mb-1 block">
                  {t("answers.question", { number: i + 1 })}
                </Label>
                <Input
                  value={ans}
                  onChange={(e) => handleBasicChange(i, e.target.value)}
                  placeholder={`${i + 1}`}
                  className="text-center font-mono border-slate-200 focus:border-slate-400"
                />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {!isConflict && (
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg font-semibold text-slate-700 flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-blue-500" />
              {t("answers.advancedQuestions")}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-5 gap-3">
              {advancedAnswers.map((ans, i) => (
                <div key={i}>
                  <Label className="text-xs text-slate-400 mb-1 block">
                    {t("answers.question", { number: i + 1 })}
                  </Label>
                  <Input
                    value={ans}
                    onChange={(e) => handleAdvancedChange(i, e.target.value)}
                    placeholder={`${i + 1}`}
                    className="text-center font-mono border-slate-200 focus:border-slate-400"
                  />
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <Button
        onClick={handleSubmit}
        disabled={!allAnswersFilled || loading}
        className="w-full bg-slate-800 hover:bg-slate-700 text-white gap-2 h-12"
      >
        <Send className="w-4 h-4" />
        {loading ? t("answers.grading") : t("answers.submit")}
      </Button>
    </div>
  );
}