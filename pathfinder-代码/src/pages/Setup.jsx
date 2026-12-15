import React, { useCallback, useEffect, useMemo, useState } from "react";
import { navigateToPage } from "@/utils";
import SetupForm from "../components/learning/SetupForm";
import ContentDisplay from "../components/learning/ContentDisplay";
import GeneratingProgress from "../components/learning/GeneratingProgress";
import { useSearchParams } from "react-router-dom";
import { AlertTriangle, BookOpen, LayoutDashboard, Pencil, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/AuthContext";
import { useLearningPlanGeneration } from "@/hooks/use-learning-plan-generation";
import {
  getSetupDraft,
  resetLearningPlanGeneration,
  resumeLearningPlanGeneration,
  saveSetupDraft,
  startLearningPlanGeneration,
  subscribeToSetupDraft,
} from "@/lib/learning-plan-generation";
import { useLanguage } from "@/lib/LanguageContext";

export default function Setup() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const userId = user?.id;
  const generation = useLearningPlanGeneration(userId);
  const generationLabel = generation.currentStage
    ? t(`generation.stage.${generation.currentStage}`)
    : generation.statusLabel;
  const [params, setParams] = useSearchParams();
  const [draftWarning, setDraftWarning] = useState("");
  const [draftRevision, setDraftRevision] = useState(0);
  const draft = useMemo(
    () => getSetupDraft(userId),
    [userId, generation.startedAt, draftRevision],
  );
  const loading = generation.status === "running";
  const stage = generation.status === "running"
    ? "generating"
    : generation.status === "failed"
      ? "error"
      : generation.status === "completed"
        ? "preview"
        : "form";

  useEffect(() => {
    if (params.get("new") !== "1") return;
    setParams({}, { replace: true });
    if (generation.status === "completed") {
      void resetLearningPlanGeneration(userId).catch((error) => setDraftWarning(error.message));
    }
  }, [generation.status, params, setParams, userId]);

  useEffect(
    () => subscribeToSetupDraft(userId, () => setDraftRevision((revision) => revision + 1)),
    [userId],
  );

  const handleDraftChange = useCallback((nextDraft) => {
    if (!userId) return;
    void saveSetupDraft(userId, nextDraft)
      .then((warning) => setDraftWarning(warning || ""))
      .catch((error) => {
        console.error("Could not save the setup draft.", error);
        setDraftWarning(error.message || "Could not save the setup draft.");
      });
  }, [userId]);

  const handleSubmit = useCallback((formData, changedFields) => {
    if (!userId || loading) return;
    void startLearningPlanGeneration(userId, formData, changedFields).catch((error) => {
      console.error("Could not start learning plan generation.", error);
      setDraftWarning(error.message || "Could not start learning plan generation.");
    });
  }, [loading, userId]);

  const handleRetry = useCallback(() => {
    if (!userId) return;
    void resumeLearningPlanGeneration(userId).catch((error) => {
      console.error("Could not resume learning plan generation.", error);
      setDraftWarning(error.message || "Could not resume learning plan generation.");
    });
  }, [userId]);

  const handleEdit = useCallback(() => {
    if (!userId) return;
    void resetLearningPlanGeneration(userId).catch((error) => {
      console.error("Could not reset learning plan generation.", error);
      setDraftWarning(error.message || "Could not reset learning plan generation.");
    });
  }, [userId]);

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="max-w-4xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="text-center mb-10">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-slate-100 rounded-full text-xs text-slate-500 mb-4">
            <BookOpen className="w-3 h-3" />
            {t("setup.agent")}
          </div>
          <Button className="mb-3" variant="outline" onClick={() => navigateToPage("Dashboard")}>
            <LayoutDashboard className="mr-2 h-4 w-4" />{t("nav.dashboard")}
          </Button>
          <h1 className="text-3xl font-bold text-slate-800">{t("setup.title")}</h1>
          <p className="text-slate-500 mt-2 max-w-md mx-auto">
            {t("setup.subtitle")}
          </p>
        </div>

        {(draftWarning || generation.persistenceWarning) && (
          <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            {draftWarning || generation.persistenceWarning}
          </div>
        )}

        {stage === "form" && (
          <SetupForm
            onSubmit={handleSubmit}
            loading={loading}
            initialForm={draft?.form}
            initialStep={draft?.step}
            onDraftChange={handleDraftChange}
          />
        )}

        {stage === "generating" && (
          <div>
            <GeneratingProgress
              active={true}
              label={generationLabel}
              subLabel={t("setup.savedHint")}
              progress={generation.progress}
            />
            <div className="flex justify-center">
              <Button
                variant="outline"
                onClick={() => navigateToPage("Dashboard")}
                className="gap-2"
              >
                <LayoutDashboard className="w-4 h-4" /> {t("setup.continueDashboard")}
              </Button>
            </div>
          </div>
        )}

        {stage === "preview" && (
          <div>
            <div className="bg-white rounded-xl shadow-sm p-6 md:p-10 mb-6">
              <ContentDisplay content={generation.verifiedContent} />
            </div>
            <div className="flex flex-wrap justify-center gap-4">
              <Button
                onClick={() => navigateToPage("Dashboard")}
                className="bg-slate-800 hover:bg-slate-700 text-white h-12 px-8"
              >
                {t("common.goToDashboard")} →
              </Button>
              <Button variant="outline" onClick={handleEdit}>
                {t("setup.createAnother")}
              </Button>
            </div>
          </div>
        )}

        {stage === "error" && (
          <div className="bg-white border border-red-100 rounded-2xl shadow-sm p-8 text-center">
            <div className="w-12 h-12 bg-red-50 rounded-xl flex items-center justify-center mx-auto mb-4">
              <AlertTriangle className="w-6 h-6 text-red-500" />
            </div>
            <h2 className="text-xl font-bold text-slate-800">{t("setup.stopped")}</h2>
            <div role="alert" className="mb-6 mt-2 space-y-2 break-words text-sm text-slate-600">
              <p>{t(generation.errorKey || "setup.retryHint")}</p>
              {generation.issue && <p>{generation.issue}</p>}
            </div>
            <div className="flex flex-wrap justify-center gap-3">
              <Button
                onClick={handleRetry}
                disabled={!generation.formData || loading}
                className="bg-slate-800 hover:bg-slate-700 text-white gap-2"
              >
                <RotateCcw className="w-4 h-4" /> {t("setup.resume")}
              </Button>
              <Button variant="outline" onClick={handleEdit} className="gap-2">
                <Pencil className="w-4 h-4" /> {t("setup.edit")}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
