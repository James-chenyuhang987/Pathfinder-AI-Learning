import React from "react";
import { navigateToPage } from "@/utils";
import { Button } from "@/components/ui/button";
import { ArrowLeft, BookOpen } from "lucide-react";
import ContentDisplay from "../components/learning/ContentDisplay";
import { useActivePlan } from "@/hooks/use-active-plan";
import { useLanguage } from "@/lib/LanguageContext";

export default function PlanView() {
  const { formatDate, t } = useLanguage();
  const { data: plan, isLoading, isError: planError, refetch } = useActivePlan();

  if (planError) return (
    <div className="space-y-3 p-8 text-center">
      <p role="alert">{t("learning.loadFailed")}</p>
      <Button onClick={() => refetch()}>{t("auth.retry")}</Button>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="max-w-4xl mx-auto px-4 py-6">
        <div className="flex items-center justify-between mb-6">
          <Button
            variant="ghost"
            onClick={() => navigateToPage("Dashboard")}
            className="text-slate-500 gap-2"
          >
            <ArrowLeft className="w-4 h-4" /> {t("nav.dashboard")}
          </Button>
        </div>

        {plan ? (
          <div>
            <div className="mb-6">
              <div className="flex items-center gap-3 mb-2">
                <BookOpen className="w-6 h-6 text-slate-600" />
                <h1 className="text-2xl font-bold text-slate-800">{plan.program_name}</h1>
              </div>
              <div className="flex flex-wrap gap-4 text-sm text-slate-500">
                <span>{t("plan.duration", { duration: plan.total_duration })}</span>
                <span>{t("plan.daily", { minutes: plan.daily_available_minutes })}</span>
                {plan.conflict_avoidance_start && (
                  <span>{t("plan.conflict", {
                    start: formatDate(plan.conflict_avoidance_start),
                    end: formatDate(plan.conflict_avoidance_end),
                  })}</span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
              <div className="bg-white rounded-xl p-4 shadow-sm">
                <p className="text-xs text-slate-400 uppercase tracking-wide mb-1">{t("plan.minimumGoal")}</p>
                <p className="text-slate-700">{plan.minimum_goal}</p>
              </div>
              <div className="bg-white rounded-xl p-4 shadow-sm">
                <p className="text-xs text-slate-400 uppercase tracking-wide mb-1">{t("plan.sprintGoal")}</p>
                <p className="text-slate-700">{plan.sprint_goal}</p>
              </div>
            </div>

            {plan.full_plan_content ? (
              <div className="bg-white rounded-xl shadow-sm p-6 md:p-10">
                <ContentDisplay content={plan.full_plan_content} title={t("plan.fullPlan")} />
              </div>
            ) : (
              <div className="text-center py-12 text-slate-400">
                <p>{t("plan.noContent")}</p>
              </div>
            )}
          </div>
        ) : (
          <div className="text-center py-16">
            <p className="text-slate-500 mb-4">
              {isLoading ? t("common.loading") : t("plan.notFound")}
            </p>
            {!isLoading && (
              <Button onClick={() => navigateToPage("Setup")} className="bg-slate-800 text-white">
                {t("plan.create")}
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
