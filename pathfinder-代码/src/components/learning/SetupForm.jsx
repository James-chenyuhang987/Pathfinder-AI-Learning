import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BookOpen, Target, Shield, Clock, Calendar, ChevronRight, Zap } from "lucide-react";
import PlacementQuiz from "./PlacementQuiz";
import { supportsPlacement } from "@/lib/placement";
import { isSetupFieldValid } from "@/lib/learning-plan-setup";
import { useLanguage } from "@/lib/LanguageContext";

const FIELD_CONFIG = [
  {
    key: "program_name",
    labelKey: "setup.programName",
    icon: BookOpen,
    placeholderKey: "setup.programNamePlaceholder",
    descriptionKey: "setup.programNameDescription",
    type: "input"
  },
  {
    key: "current_foundation",
    labelKey: "setup.foundation",
    icon: Zap,
    placeholderKey: "setup.foundationPlaceholder",
    descriptionKey: "setup.foundationDescription",
    type: "textarea"
  },
  {
    key: "total_duration",
    labelKey: "setup.duration",
    icon: Calendar,
    placeholderKey: "setup.durationPlaceholder",
    descriptionKey: "setup.durationDescription",
    type: "input"
  },
  {
    key: "start_date",
    labelKey: "setup.startDate",
    icon: Calendar,
    placeholderKey: null,
    descriptionKey: "setup.startDateDescription",
    type: "date"
  },
  {
    key: "minimum_goal",
    labelKey: "setup.minimumGoal",
    icon: Target,
    placeholderKey: "setup.minimumGoalPlaceholder",
    descriptionKey: "setup.minimumGoalDescription",
    type: "textarea"
  },
  {
    key: "sprint_goal",
    labelKey: "setup.sprintGoal",
    icon: Target,
    placeholderKey: "setup.sprintGoalPlaceholder",
    descriptionKey: "setup.sprintGoalDescription",
    type: "textarea"
  },
  {
    key: "daily_available_minutes",
    labelKey: "setup.dailyMinutes",
    icon: Clock,
    placeholderKey: null,
    descriptionKey: "setup.dailyMinutesDescription",
    type: "number"
  }
];

export function createDefaultSetupForm() {
  return {
    program_name: "",
    current_foundation: "",
    total_duration: "",
    start_date: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10),
    minimum_goal: "",
    sprint_goal: "",
    conflict_avoidance_start: "",
    conflict_avoidance_end: "",
    conflict_reason: "",
    daily_available_minutes: 60
  };
}

export default function SetupForm({
  onSubmit,
  loading,
  initialForm,
  initialStep = 0,
  onDraftChange,
}) {
  const { t } = useLanguage();
  const [takingQuiz, setTakingQuiz] = useState(false);
  const [step, setStep] = useState(() => (
    Math.max(0, Math.min(FIELD_CONFIG.length, Number(initialStep) || 0))
  ));
  const [form, setForm] = useState(() => ({
    ...createDefaultSetupForm(),
    ...(initialForm || {}),
  }));
  const touchedFieldsRef = React.useRef(new Set());
  const stepTouchedRef = React.useRef(false);

  React.useEffect(() => {
    setForm((current) => {
      const next = {
        ...createDefaultSetupForm(),
        ...(initialForm || {}),
      };
      touchedFieldsRef.current.forEach((field) => {
        next[field] = current[field];
      });
      return next;
    });
    if (!stepTouchedRef.current) {
      setStep(Math.max(0, Math.min(FIELD_CONFIG.length, Number(initialStep) || 0)));
    }
  }, [initialForm, initialStep]);

  const handleChange = (key, value) => {
    const next = { ...form, [key]: value };
    const changedFields = [key];
    if (key === "program_name" && form.placement_answers && !supportsPlacement(value)) {
      next.placement_answers = null;
      changedFields.push("placement_answers");
    }
    changedFields.forEach((field) => touchedFieldsRef.current.add(field));
    setForm(next);
    onDraftChange?.({ form: next, step, changedFields, stepChanged: false });
  };

  const handleStepChange = (nextStep) => {
    setTakingQuiz(false);
    stepTouchedRef.current = true;
    const next = Math.max(0, Math.min(FIELD_CONFIG.length, nextStep));
    setStep(next);
    onDraftChange?.({ form, step: next, changedFields: [], stepChanged: true });
  };

  const isStepValid = () => {
    if (step < FIELD_CONFIG.length) {
      if (step === 1 && takingQuiz && supportsPlacement(form.program_name)) return false;
      const field = FIELD_CONFIG[step];
      return isSetupFieldValid(form, field.key);
    }
    return true; // conflict avoidance step is optional
  };

  const totalSteps = FIELD_CONFIG.length + 1; // +1 for conflict avoidance

  const handleSubmit = () => {
    onSubmit(form, [...touchedFieldsRef.current]);
  };

  const renderField = (config) => {
    const inputProps = { id: "plan-" + config.key, name: config.key, required: true };
    if (config.type === "textarea") {
      return (
        <Textarea
          {...inputProps}
          value={form[config.key] || ""}
          onChange={(e) => handleChange(config.key, e.target.value)}
          placeholder={config.placeholderKey ? t(config.placeholderKey) : ""}
          className="min-h-[100px] text-base border-slate-200 focus:border-slate-400 focus:ring-slate-400"
        />
      );
    }
    if (config.type === "date") {
      return (
        <Input
          {...inputProps}
          type="date"
          value={form[config.key] || ""}
          onChange={(e) => handleChange(config.key, e.target.value)}
          className="text-base border-slate-200 focus:border-slate-400 focus:ring-slate-400"
        />
      );
    }
    if (config.type === "number") {
      return (
        <Input
          {...inputProps}
          type="number"
          min={10}
          max={480}
          value={form[config.key] || ""}
          onChange={(e) => handleChange(config.key, Number(e.target.value))}
          placeholder={config.placeholderKey ? t(config.placeholderKey) : ""}
          className="text-base border-slate-200 focus:border-slate-400 focus:ring-slate-400"
        />
      );
    }
    return (
      <Input
        {...inputProps}
        value={form[config.key] || ""}
        onChange={(e) => handleChange(config.key, e.target.value)}
        placeholder={config.placeholderKey ? t(config.placeholderKey) : ""}
        className="text-base border-slate-200 focus:border-slate-400 focus:ring-slate-400"
      />
    );
  };

  return (
    <div className="max-w-2xl mx-auto">
      {/* Progress bar */}
      <div className="mb-8">
        <div className="flex justify-between text-xs text-slate-400 mb-2">
          <span>{t("setup.step", { current: step + 1, total: totalSteps })}</span>
          <span>{Math.round(((step + 1) / totalSteps) * 100)}%</span>
        </div>
        <div className="h-1 bg-slate-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-slate-800 rounded-full transition-all duration-500 ease-out"
            style={{ width: `${((step + 1) / totalSteps) * 100}%` }}
          />
        </div>
      </div>

      {step < FIELD_CONFIG.length ? (
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-4">
            <div className="flex items-center gap-3 mb-2">
              {React.createElement(FIELD_CONFIG[step].icon, { className: "w-5 h-5 text-slate-600" })}
              <CardTitle className="text-xl font-semibold text-slate-800">
                <label htmlFor={"plan-" + FIELD_CONFIG[step].key}>{t(FIELD_CONFIG[step].labelKey)}</label>
              </CardTitle>
            </div>
            <p className="text-sm text-slate-500">{t(FIELD_CONFIG[step].descriptionKey)}</p>
          </CardHeader>
          <CardContent className="space-y-4">
            {renderField(FIELD_CONFIG[step])}
            {step === 0 && !form.program_name && <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" onClick={() => handleChange("program_name", t("placement.program"))}>
                {t("placement.choose")}
              </Button>
              <p className="text-xs text-slate-600">{t("placement.note")}</p>
            </div>}
            {step === 1 && supportsPlacement(form.program_name) && (
              <PlacementQuiz setTakingQuiz={setTakingQuiz} saved={form.placement_answers} onChange={(answers) => handleChange("placement_answers", answers)} />
            )}
          </CardContent>
        </Card>
      ) : (
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-4">
            <div className="flex items-center gap-3 mb-2">
              <Shield className="w-5 h-5 text-slate-600" />
              <CardTitle className="text-xl font-semibold text-slate-800">
                {t("setup.conflictPeriod")}
              </CardTitle>
            </div>
            <p className="text-sm text-slate-500">
              {t("setup.conflictDescription")}
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label className="text-sm text-slate-600">{t("setup.startDate")}</Label>
                <Input
                  type="date"
                  value={form.conflict_avoidance_start}
                  onChange={(e) => handleChange("conflict_avoidance_start", e.target.value)}
                  className="border-slate-200"
                />
              </div>
              <div>
                <Label className="text-sm text-slate-600">{t("setup.endDate")}</Label>
                <Input
                  type="date"
                  value={form.conflict_avoidance_end}
                  onChange={(e) => handleChange("conflict_avoidance_end", e.target.value)}
                  className="border-slate-200"
                />
              </div>
            </div>
            <div>
              <Label className="text-sm text-slate-600">{t("setup.reason")}</Label>
              <Input
                value={form.conflict_reason}
                onChange={(e) => handleChange("conflict_reason", e.target.value)}
                placeholder={t("setup.reasonPlaceholder")}
                className="border-slate-200"
              />
            </div>
          </CardContent>
        </Card>
      )}

      <div className="mt-6 flex flex-wrap justify-between gap-2">
        <Button
          variant="ghost"
          onClick={() => handleStepChange(step - 1)}
          disabled={step === 0}
          className="text-slate-500"
        >
          {t("common.back")}
        </Button>
        {step < totalSteps - 1 ? (
          <Button
            onClick={() => handleStepChange(step + 1)}
            disabled={!isStepValid()}
            className="bg-emerald-900 hover:bg-emerald-800 text-white gap-2"
          >
            {t("common.continue")} <ChevronRight className="w-4 h-4" />
          </Button>
        ) : (
          <Button
            onClick={handleSubmit}
            disabled={loading || !isStepValid()}
            className="bg-slate-800 hover:bg-slate-700 text-white gap-2"
          >
            {loading ? t("setup.generating") : t("setup.generate")}
            <ChevronRight className="w-4 h-4" />
          </Button>
        )}
      </div>
    </div>
  );
}
