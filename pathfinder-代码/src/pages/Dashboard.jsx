import React, { useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { useQuery } from "@tanstack/react-query";
import { navigateToPage } from "@/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Loader2, BookOpen, Calendar, Target, ArrowRight, Plus, BarChart3, BookMarked, Clock, Sparkles, Network, MessageSquare, AlertTriangle } from "lucide-react";
import ProgressStats from "../components/learning/ProgressStats";
import SocraticChatPanel from "../components/learning/SocraticChatPanel";
import DailyReminder from "../components/DailyReminder";
import {
  ACTIVE_PLANS_QUERY_KEY,
  fetchActivePlans,
  selectActivePlan,
} from "@/lib/learning-plans";
import { useAuth } from "@/lib/AuthContext";
import { useLearningPlanGeneration } from "@/hooks/use-learning-plan-generation";
import { useLanguage } from "@/lib/LanguageContext";

export default function Dashboard() {
  const { user } = useAuth();
  const { formatDate, t } = useLanguage();
  const generation = useLearningPlanGeneration(user?.id);
  const generationLabel = generation.currentStage
    ? t(`generation.stage.${generation.currentStage}`)
    : generation.statusLabel;
  const {
    data: plans = [],
    error: plansError,
    isFetching: plansFetching,
    isLoading: plansLoading,
    refetch: refetchPlans,
  } = useQuery({
    queryKey: ACTIVE_PLANS_QUERY_KEY,
    queryFn: () => fetchActivePlans(),
  });

  const activePlan = selectActivePlan(plans);

  useEffect(() => {
    if (generation.status === "completed") {
      void refetchPlans();
    }
  }, [generation.status, refetchPlans]);

  const { data: records } = useQuery({
    queryKey: ['records', activePlan?.id],
    queryFn: () => base44.entities.CheckInRecord.filter({ plan_id: activePlan?.id }, '-day_number', 100),
    enabled: !!activePlan,
    initialData: []
  });

  const { data: errors } = useQuery({
    queryKey: ['errors', activePlan?.id],
    queryFn: () => base44.entities.ErrorBookEntry.filter({ plan_id: activePlan?.id }, '-created_date', 500),
    enabled: !!activePlan,
    initialData: []
  });

  if (plansLoading || (!activePlan && plansFetching)) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-slate-400" />
      </div>
    );
  }

  if (plansError) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md text-center">
          <div className="w-16 h-16 bg-red-50 rounded-2xl flex items-center justify-center mx-auto mb-6">
            <AlertTriangle className="w-8 h-8 text-red-500" />
          </div>
          <h2 className="text-2xl font-bold text-slate-800 mb-2">{t("dashboard.planUnavailable")}</h2>
          <p className="text-slate-500 mb-6">{t("dashboard.planUnavailableDescription")}</p>
          <Button
            onClick={() => refetchPlans()}
            className="bg-slate-800 hover:bg-slate-700 text-white"
          >
            {t("dashboard.retry")}
          </Button>
        </div>
      </div>
    );
  }

  if (!activePlan) {
    const generationInProgress = generation.status === "running";
    const generationFailed = generation.status === "failed";
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="text-center">
          <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-6 ${
            generationFailed ? "bg-red-50" : generationInProgress ? "bg-blue-50" : "bg-slate-100"
          }`}>
            {generationFailed
              ? <AlertTriangle className="w-8 h-8 text-red-500" />
              : generationInProgress
                ? <Sparkles className="w-8 h-8 text-blue-500" />
                : <BookOpen className="w-8 h-8 text-slate-400" />}
          </div>
          <h2 className="text-2xl font-bold text-slate-800 mb-2">
            {generationFailed
              ? t("dashboard.generationPaused")
              : generationInProgress
                ? t("dashboard.generationRunning")
                : t("dashboard.noActivePlan")}
          </h2>
          <p className="text-slate-500 mb-6">
            {generationFailed
              ? t("dashboard.savedSteps")
              : generationInProgress
                ? t("dashboard.continueUsing", { status: generationLabel })
                : t("dashboard.createFirstPlan")}
          </p>
          <Button
            onClick={() => navigateToPage("Setup")}
            className="bg-slate-800 hover:bg-slate-700 text-white gap-2"
          >
            {generationInProgress || generationFailed
              ? <Sparkles className="w-4 h-4" />
              : <Plus className="w-4 h-4" />}
            {generationFailed
              ? t("dashboard.resumeGeneration")
              : generationInProgress
                ? t("dashboard.viewProgress")
                : t("dashboard.createPlan")}
          </Button>
        </div>
      </div>
    );
  }

  const latestRecord = records[0];
  const needsAnswers = latestRecord?.status === "pending_answers";
  const needsGrading = latestRecord?.status === "pending_grading";
  const isComplete = latestRecord?.status === "completed";
  const isConflictPeriod = activePlan.current_phase === "conflict_avoidance";

  return (
    <>
    <div className="min-h-screen bg-slate-50 p-4 md:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Daily Reminder */}
        <DailyReminder />

        {/* Header */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-800">{activePlan.program_name}</h1>
            <p className="text-sm text-slate-500 mt-1">
              {t("dashboard.planSummary", {
                day: activePlan.current_day,
                duration: activePlan.total_duration,
              })}
            </p>
          </div>
          <div className="flex gap-2">
            <Badge className={
              activePlan.current_phase === 'intensive' ? 'bg-blue-100 text-blue-700' :
              activePlan.current_phase === 'conflict_avoidance' ? 'bg-amber-100 text-amber-700' :
              'bg-emerald-100 text-emerald-700'
            }>
              {activePlan.current_phase === 'intensive' ? `📘 ${t("dashboard.intensive")}` :
               activePlan.current_phase === 'conflict_avoidance' ? `🛡️ ${t("dashboard.conflictAvoidance")}` :
               `🚀 ${t("dashboard.finalSprint")}`}
            </Badge>
          </div>
        </div>

        {/* Quick Actions */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card
            className="border-0 shadow-sm cursor-pointer hover:shadow-md transition-shadow"
            onClick={() => navigateToPage("DailyCheckIn")}
          >
            <CardContent className="p-6 flex items-center gap-4">
              <div className="w-12 h-12 bg-emerald-50 rounded-xl flex items-center justify-center flex-shrink-0">
                <Calendar className="w-6 h-6 text-emerald-600" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-slate-700">{t("dashboard.dailyCheckIn")}</p>
                <p className="text-xs text-slate-400 mt-0.5">
                  {needsAnswers ? t("dashboard.submitAnswers") :
                   needsGrading ? t("dashboard.viewGrading") :
                   isComplete ? t("dashboard.generateNextDay") :
                   t("dashboard.startToday")}
                </p>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-300" />
            </CardContent>
          </Card>

          <Card
            className="border-0 shadow-sm cursor-pointer hover:shadow-md transition-shadow"
            onClick={() => navigateToPage("ErrorBook")}
          >
            <CardContent className="p-6 flex items-center gap-4">
              <div className="w-12 h-12 bg-red-50 rounded-xl flex items-center justify-center flex-shrink-0">
                <BookMarked className="w-6 h-6 text-red-500" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-slate-700">{t("nav.errors")}</p>
                <p className="text-xs text-slate-400 mt-0.5">{t("dashboard.errorsRecorded", { count: errors.length })}</p>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-300" />
            </CardContent>
          </Card>

          <Card
            className="border-0 shadow-sm cursor-pointer hover:shadow-md transition-shadow"
            onClick={() => navigateToPage("PlanView")}
          >
            <CardContent className="p-6 flex items-center gap-4">
              <div className="w-12 h-12 bg-blue-50 rounded-xl flex items-center justify-center flex-shrink-0">
                <Target className="w-6 h-6 text-blue-500" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-slate-700">{t("dashboard.fullPlan")}</p>
                <p className="text-xs text-slate-400 mt-0.5">{t("dashboard.fullPlanDescription")}</p>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-300" />
            </CardContent>
          </Card>
        </div>

        {/* Forum + Knowledge Graph row */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card
            className="border-0 shadow-sm cursor-pointer hover:shadow-md transition-shadow bg-gradient-to-r from-slate-900 to-slate-800 text-white"
            onClick={() => navigateToPage("SocraticForum")}
          >
            <CardContent className="p-5 flex items-center gap-4">
              <div className="w-12 h-12 bg-violet-500/20 rounded-xl flex items-center justify-center flex-shrink-0">
                <MessageSquare className="w-6 h-6 text-violet-300" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-white">{t("dashboard.forumTitle")}</p>
                <p className="text-xs text-slate-400 mt-0.5">{t("dashboard.forumDescription")}</p>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-500" />
            </CardContent>
          </Card>
          <Card
            className="border-0 shadow-sm cursor-pointer hover:shadow-md transition-shadow bg-gradient-to-r from-slate-900 to-slate-800 text-white"
            onClick={() => navigateToPage("KnowledgeGraph")}
          >
            <CardContent className="p-5 flex items-center gap-4">
              <div className="w-12 h-12 bg-cyan-500/20 rounded-xl flex items-center justify-center flex-shrink-0">
                <Network className="w-6 h-6 text-cyan-300" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-white">{t("dashboard.graphTitle")}</p>
                <p className="text-xs text-slate-400 mt-0.5">{t("dashboard.graphDescription")}</p>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-500" />
            </CardContent>
          </Card>
        </div>

        {/* Socratic Guide Banner */}
        <Card
          className="border-0 shadow-sm cursor-pointer hover:shadow-md transition-shadow bg-gradient-to-r from-violet-50 to-purple-50 border border-violet-100"
          onClick={() => navigateToPage("SocraticChat")}
        >
          <CardContent className="p-5 flex items-center gap-4">
            <div className="w-12 h-12 bg-violet-100 rounded-xl flex items-center justify-center flex-shrink-0">
              <Sparkles className="w-6 h-6 text-violet-600" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-slate-700">{t("dashboard.guideTitle")}</p>
              <p className="text-xs text-slate-500 mt-0.5">
                {t("dashboard.guideDescription")}
              </p>
            </div>
            <div className="flex flex-col items-end gap-1">
              <ArrowRight className="w-4 h-4 text-violet-400" />
              <span className="text-xs text-violet-500 font-medium">{t("dashboard.openChat")}</span>
            </div>
          </CardContent>
        </Card>

        {/* Goals */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card className="border-0 shadow-sm">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm text-slate-500 flex items-center gap-2">
                <Target className="w-4 h-4" /> {t("plan.minimumGoal")}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-slate-700">{activePlan.minimum_goal}</p>
            </CardContent>
          </Card>
          <Card className="border-0 shadow-sm">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm text-slate-500 flex items-center gap-2">
                🚀 {t("plan.sprintGoal")}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-slate-700">{activePlan.sprint_goal}</p>
            </CardContent>
          </Card>
        </div>

        {/* Info row */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { icon: Clock, label: t("dashboard.dailyTime"), value: t("profile.minutes", { count: activePlan.daily_available_minutes }) },
            { icon: Calendar, label: t("dashboard.startDate"), value: formatDate(activePlan.start_date) || '-' },
            { icon: BarChart3, label: t("dashboard.daysStudied"), value: records.filter(r => r.status === 'completed').length },
            { icon: BookMarked, label: t("dashboard.errorsToReview"), value: errors.filter(e => !e.review_completed).length },
          ].map((item, i) => (
            <Card key={i} className="border-0 shadow-sm">
              <CardContent className="p-4 flex items-center gap-3">
                <item.icon className="w-4 h-4 text-slate-400" />
                <div>
                  <p className="text-xs text-slate-400">{item.label}</p>
                  <p className="font-semibold text-slate-700">{item.value}</p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Progress Stats */}
        <ProgressStats records={records} errors={errors} />

        {/* Recent records */}
        {records.length > 0 && (
          <Card className="border-0 shadow-sm">
            <CardHeader>
              <CardTitle className="text-lg">{t("dashboard.recentCheckIns")}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {records.slice(0, 7).map(rec => (
                  <div
                    key={rec.id}
                    className="flex items-center justify-between py-2 px-3 rounded-lg hover:bg-slate-50 cursor-pointer"
                    onClick={() => {
                      const params = new URLSearchParams({ record_id: rec.id });
                      navigateToPage("DailyCheckIn", params);
                    }}
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-mono text-slate-400">{t("common.day", { day: rec.day_number })}</span>
                      <span className="text-sm text-slate-600">{formatDate(rec.date)}</span>
                      <Badge variant="outline" className="text-xs">
                        {rec.scenario_type === 'conflict_avoidance'
                          ? `🛡️ ${t("dashboard.insulation")}`
                          : `📖 ${t("dashboard.study")}`}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-4">
                      {rec.basic_accuracy != null && (
                        <span className={`text-xs font-mono ${rec.basic_accuracy >= 85 ? 'text-emerald-600' : 'text-amber-600'}`}>
                          DR: {rec.basic_accuracy}%
                        </span>
                      )}
                      {rec.advanced_accuracy != null && (
                        <span className={`text-xs font-mono ${rec.advanced_accuracy >= 75 ? 'text-emerald-600' : 'text-amber-600'}`}>
                          AS: {rec.advanced_accuracy}%
                        </span>
                      )}
                      <Badge className={
                        rec.status === 'completed' ? 'bg-emerald-100 text-emerald-700' :
                        rec.status === 'pending_answers' ? 'bg-amber-100 text-amber-700' :
                        'bg-blue-100 text-blue-700'
                      }>
                        {rec.status === 'completed' ? t("dashboard.done") :
                         rec.status === 'pending_answers' ? t("dashboard.awaitingAnswers") :
                         rec.status === 'pending_grading' ? t("dashboard.awaitingGrading") : rec.status}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>

    {/* Floating Socratic Chat Panel */}

    <SocraticChatPanel activePlan={activePlan} />
    </>
  );
}