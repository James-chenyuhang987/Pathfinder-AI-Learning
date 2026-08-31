import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  BookOpen,
  BookOpenCheck,
  ChevronLeft,
  ChevronRight,
  MessageSquareText,
  ShoppingBag,
  Sparkles,
} from "lucide-react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/components/ui/use-toast";
import { useAuth } from "@/lib/AuthContext";
import { useLanguage } from "@/lib/LanguageContext";

export const OPEN_ONBOARDING_EVENT = "pathfinder:open-onboarding";

const STEP_DEFINITIONS = [
  {
    titleKey: "onboarding.welcome.title",
    descriptionKey: "onboarding.welcome.description",
    detailKey: "onboarding.welcome.detail",
    Icon: Sparkles,
    gradient: "from-violet-600 to-indigo-600",
  },
  {
    titleKey: "onboarding.plan.title",
    descriptionKey: "onboarding.plan.description",
    detailKey: "onboarding.plan.detail",
    Icon: BookOpen,
    gradient: "from-sky-500 to-cyan-500",
  },
  {
    titleKey: "onboarding.study.title",
    descriptionKey: "onboarding.study.description",
    detailKey: "onboarding.study.detail",
    Icon: BookOpenCheck,
    gradient: "from-emerald-500 to-teal-500",
  },
  {
    titleKey: "onboarding.forum.title",
    descriptionKey: "onboarding.forum.description",
    detailKey: "onboarding.forum.detail",
    Icon: MessageSquareText,
    gradient: "from-fuchsia-500 to-violet-600",
  },
  {
    titleKey: "onboarding.shop.title",
    descriptionKey: "onboarding.shop.description",
    detailKey: "onboarding.shop.detail",
    Icon: ShoppingBag,
    gradient: "from-amber-400 to-orange-500",
  },
];

export default function OnboardingTutorial() {
  const { user, refreshUser } = useAuth();
  const { t } = useLanguage();
  const { toast } = useToast();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [replay, setReplay] = useState(false);
  const [saving, setSaving] = useState(false);

  const steps = useMemo(() => STEP_DEFINITIONS.map((step) => ({
    ...step,
    title: t(step.titleKey),
    description: t(step.descriptionKey),
    detail: t(step.detailKey),
  })), [t]);

  useEffect(() => {
    if (
      user?.app_role === "student"
      && !user.onboarding_completed_at
      && !saving
    ) {
      setReplay(false);
      setStepIndex(0);
      setOpen(true);
    }
  }, [saving, user?.app_role, user?.onboarding_completed_at]);

  useEffect(() => {
    const handleReplay = () => {
      setReplay(true);
      setStepIndex(0);
      setOpen(true);
    };
    window.addEventListener(OPEN_ONBOARDING_EVENT, handleReplay);
    return () => window.removeEventListener(OPEN_ONBOARDING_EVENT, handleReplay);
  }, []);

  useEffect(() => {
    const replayRequested = new URLSearchParams(location.search).get("tutorial") === "1";
    if (replayRequested) {
      setReplay(true);
      setStepIndex(0);
      setOpen(true);
    }
  }, [location.search]);

  const finishTutorial = useCallback(async () => {
    if (saving) return;
    if (replay || user?.onboarding_completed_at) {
      setOpen(false);
      return;
    }

    setSaving(true);
    try {
      await base44.operations.completeOnboarding();
      await refreshUser();
      setOpen(false);
    } catch (error) {
      console.error("Could not save onboarding completion.", error);
      toast({
        title: t("onboarding.saveFailed"),
        description: error.message || t("common.error"),
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  }, [
    refreshUser,
    replay,
    saving,
    t,
    toast,
    user?.onboarding_completed_at,
  ]);

  const currentStep = steps[stepIndex];
  const isLastStep = stepIndex === steps.length - 1;
  const StepIcon = currentStep.Icon;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) {
          setOpen(true);
        } else {
          void finishTutorial();
        }
      }}
    >
      <DialogContent className="overflow-hidden border-0 p-0 shadow-2xl sm:max-w-xl">
        <div className={`bg-gradient-to-br ${currentStep.gradient} px-7 pb-8 pt-10 text-white`}>
          <div className="mb-6 flex items-center justify-between pr-6">
            <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur">
              {t("onboarding.step", {
                current: stepIndex + 1,
                total: steps.length,
              })}
            </span>
            <span className="text-xs font-medium text-white/75">Pathfinder</span>
          </div>
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white/15 shadow-inner backdrop-blur">
            <StepIcon className="h-8 w-8" />
          </div>
          <DialogTitle className="mt-5 text-2xl font-bold leading-tight text-white">
            {currentStep.title}
          </DialogTitle>
          <DialogDescription className="mt-2 text-base leading-7 text-white/85">
            {currentStep.description}
          </DialogDescription>
        </div>

        <div className="space-y-6 px-7 pb-7 pt-6">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm leading-6 text-slate-600">
            {currentStep.detail}
          </div>

          <div>
            <Progress
              value={((stepIndex + 1) / steps.length) * 100}
              className="h-1.5 bg-slate-100"
            />
            <div className="mt-5 flex items-center justify-between gap-3">
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  if (stepIndex === 0) {
                    void finishTutorial();
                  } else {
                    setStepIndex((current) => current - 1);
                  }
                }}
                disabled={saving}
              >
                {stepIndex === 0 ? (
                  t("onboarding.skip")
                ) : (
                  <>
                    <ChevronLeft className="mr-1 h-4 w-4" />
                    {t("common.back")}
                  </>
                )}
              </Button>
              <Button
                type="button"
                className="min-w-32 bg-slate-900 hover:bg-slate-800"
                onClick={() => {
                  if (isLastStep) {
                    void finishTutorial();
                  } else {
                    setStepIndex((current) => current + 1);
                  }
                }}
                disabled={saving}
              >
                {isLastStep ? t("onboarding.finish") : t("onboarding.next")}
                {!isLastStep && <ChevronRight className="ml-1 h-4 w-4" />}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
