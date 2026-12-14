import React, { useRef, useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { planFinished } from "@/lib/plan-duration";
import { useSearchParams } from "react-router-dom";
import { writeAnswers } from "@/lib/answer-drafts";
import { navigateToPage } from "@/utils";
import ContentDisplay from "../components/learning/ContentDisplay";
import AnswerSubmission from "../components/learning/AnswerSubmission";
import { Button } from "@/components/ui/button";
import { ArrowLeft, ChevronRight, Zap, Flame, Shield, Trophy, Star, Target, Swords } from "lucide-react";
import GeneratingProgress from "../components/learning/GeneratingProgress";
import { useActivePlan } from "@/hooks/use-active-plan";
import { activePlanForUserQueryKey, fetchActivePlanForUser } from "@/lib/learning-plans";
import { toast } from "@/components/ui/use-toast";
import { useLanguage } from "@/lib/LanguageContext";
import { useAuth } from "@/lib/AuthContext";

function XPBar({ current, max, label }) {
  const pct = Math.min(100, Math.round((current / max) * 100));
  return (
    <div className="w-full">
      <div className="flex justify-between text-xs mb-1">
        <span className="text-amber-700 font-semibold">{label}</span>
        <span className="text-amber-600 font-mono">{current}/{max} EXP</span>
      </div>
      <div className="h-3 bg-amber-100 rounded-full overflow-hidden border border-amber-200">
        <div
          className="h-full bg-gradient-to-r from-amber-400 to-yellow-500 rounded-full transition-all duration-1000"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function AccuracyBar({ value, label, color }) {
  const pct = value || 0;
  return (
    <div className="flex-1">
      <div className="flex justify-between text-xs mb-1">
        <span className="font-semibold text-emerald-50">{label}</span>
        <span className={`font-bold font-mono ${color}`}>{pct}%</span>
      </div>
      <div className="h-4 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
        <div
          className={`h-full rounded-full transition-all duration-1000 ${
            pct >= 85 ? 'bg-gradient-to-r from-emerald-400 to-green-500' :
            pct >= 60 ? 'bg-gradient-to-r from-amber-400 to-yellow-500' :
            'bg-gradient-to-r from-red-400 to-rose-500'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function MissionBadge({ status, day }) {
  const { t } = useLanguage();
  if (status === 'completed') return (
    <div className="flex items-center gap-1.5 px-3 py-1 bg-emerald-100 border border-emerald-300 rounded-full">
      <Trophy className="w-3.5 h-3.5 text-emerald-600" />
      <span className="text-xs font-bold text-emerald-700">{t("checkIn.missionComplete")}</span>
    </div>
  );
  if (status === 'pending_answers') return (
    <div className="flex items-center gap-1.5 px-3 py-1 bg-amber-100 border border-amber-300 rounded-full">
      <Swords className="w-3.5 h-3.5 text-amber-600" />
      <span className="text-xs font-bold text-amber-700">{t("checkIn.awaitingCombat")}</span>
    </div>
  );
  return (
    <div className="flex items-center gap-1.5 px-3 py-1 bg-blue-100 border border-blue-300 rounded-full">
      <Star className="w-3.5 h-3.5 text-blue-600" />
      <span className="text-xs font-bold text-blue-700">{t("common.day", { day })}</span>
    </div>
  );
}

export default function DailyCheckIn() {
  const { t } = useLanguage();
  const { user, refreshUser } = useAuth();
  const [urlParams, setParams] = useSearchParams();
  const recordIdParam = urlParams.get("record_id");

  const queryClient = useQueryClient();
  const [loading, setLoading] = useState(false);
  const [genStatus, setGenStatus] = useState("");
  const [viewMode, setViewMode] = useState("content");
  const [xpAnimated, setXpAnimated] = useState(false);
  const operationRef = useRef(false);
  const answerDraftRef = useRef(null);

  const { data: plan, isLoading: planLoading, isError: planError, refetch: refreshPlan } = useActivePlan();

  const { data: records = [], isLoading: recordsLoading, isError: recordsError, refetch: refreshRecords } = useQuery({
    queryKey: ['records', plan?.id],
    queryFn: () => base44.entities.CheckInRecord.filter({ plan_id: plan?.id }, '-day_number', 100),
    enabled: !!plan,
  });

  const matching = records.find((record) => record.id === recordIdParam);
  const requested = useQuery({
    queryKey: ["record", user.id, plan?.id, recordIdParam],
    enabled: Boolean(plan && recordIdParam && !matching && !recordsLoading && !recordsError),
    queryFn: async () => {
      if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(recordIdParam)) return null;
      const [record] = await base44.entities.CheckInRecord.filter(
        { owner_id: user.id, plan_id: plan.id, id: recordIdParam }, null, 1,
      );
      return record || null;
    },
  });
  const currentRecord = recordIdParam ? matching || requested.data : records[0];
  const complete = currentRecord?.status === "completed";

  useEffect(() => {
    if (!currentRecord?.id) return;
    if (complete) writeAnswers(user.id, currentRecord.id, null);
    setViewMode(complete ? "grading" : "content");
    setXpAnimated(false);
  }, [currentRecord?.id, complete, user.id]);

  useEffect(() => {
    if (viewMode !== "grading") return;
    const timer = setTimeout(() => setXpAnimated(true), 300);
    return () => clearTimeout(timer);
  }, [viewMode]);

  // Compute EXP and streak
  const completedRecords = records.filter(r => r.status === 'completed' && r.basic_accuracy != null);
  const calculatedXP = completedRecords.reduce((sum, r) => sum + Math.round((r.basic_accuracy || 0) + (r.advanced_accuracy || 0) * 1.5), 0);
  const totalXP = user?.xp_lifetime ?? calculatedXP;
  const level = Math.floor(totalXP / 500) + 1;
  const xpInLevel = totalXP % 500;

  // Compute streak
  const sortedCompleted = [...completedRecords].sort((a, b) => b.day_number - a.day_number);
  let streak = 0;
  for (let i = 0; i < sortedCompleted.length; i++) {
    if (sortedCompleted[i].day_number === (sortedCompleted[0]?.day_number - i)) streak++;
    else break;
  }

  const generateNewDay = async () => {
    if (!plan || operationRef.current) return;
    operationRef.current = true;
    setLoading(true);
    setViewMode("content");
    try {
      const activePlan = await fetchActivePlanForUser(user.id);
      if (!activePlan || activePlan.id !== plan.id) {
        throw new Error("The active plan changed. Reload before generating the next mission.");
      }

      setGenStatus(`📚 ${t("checkIn.generateToday")}`);
      const result = await base44.operations.createCheckIn(plan.id);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["records", plan.id] }),
        queryClient.invalidateQueries({ queryKey: activePlanForUserQueryKey(user.id) }),
      ]);
      if (result.already_exists) {
        toast({
          title: t("checkIn.finishCurrent"),
          description: t("checkIn.dayAwaiting", { day: result.record.day_number }),
        });
      }
      setViewMode("content");
    } catch (generationError) {
      console.error("Failed to generate daily content:", generationError);
      toast({
        variant: "destructive",
        title: t("checkIn.generateFailed"),
        description: t("checkIn.generateFailedDescription"),
      });
    } finally {
      operationRef.current = false;
      setLoading(false);
      setGenStatus("");
    }
  };

  const handleAnswerSubmit = async (answers) => {
    if (!currentRecord || !plan || operationRef.current) return;
    operationRef.current = true;
    setLoading(true);
    setGenStatus(t("checkIn.grading"));
    answerDraftRef.current = { recordId: currentRecord.id, ...answers };
    try {
      const matchingRecords = await base44.entities.CheckInRecord.filter({ id: currentRecord.id });
      const freshRecord = matchingRecords[0];
      if (
        !freshRecord ||
        freshRecord.plan_id !== plan.id ||
        !["pending_answers", "pending_grading"].includes(freshRecord.status)
      ) {
        throw new Error("This mission is no longer available for grading.");
      }

      const isConflict = freshRecord.scenario_type === "conflict_avoidance";
      const { record: gradedRecord } = await base44.operations.gradeCheckIn(
        freshRecord.id,
        answers,
      );
      const {
        basic_accuracy: basicAccuracy,
        advanced_accuracy: advancedAccuracy,
        overall_accuracy: overallAccuracy,
      } = gradedRecord;
      if (
        basicAccuracy == null
        || overallAccuracy == null
        || (!isConflict && advancedAccuracy == null)
      ) {
        throw new Error("The grading service returned an incomplete result.");
      }

      if (isConflict && advancedAccuracy != null) {
        throw new Error("The grading service returned advanced results for a review-only mission.");
      }

      const priorCompleted = records
        .filter((record) => record.status === "completed" && record.id !== freshRecord.id)
        .sort((a, b) => b.day_number - a.day_number);
      const highAccuracyStreak =
        overallAccuracy >= 90 && priorCompleted[0]?.overall_accuracy >= 90;

      const targetPhase = isConflict
        ? null
        : overallAccuracy < 60
          ? "intensive"
          : highAccuracyStreak
            ? "accelerated"
            : null;
      if (targetPhase) {
        try {
          const latestActivePlan = await fetchActivePlanForUser(user.id);
          if (!latestActivePlan || latestActivePlan.id !== plan.id) {
            throw new Error("The active plan changed before adaptation was applied.");
          }
          await base44.entities.LearningPlan.update(plan.id, { current_phase: targetPhase });
        } catch (adaptationError) {
          console.error("Grading completed but plan adaptation failed:", adaptationError);
          toast({
            variant: "destructive",
            title: t("checkIn.adaptationFailed"),
          });
        }
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["records", plan.id] }),
        queryClient.invalidateQueries({ queryKey: ["errors", plan.id] }),
        queryClient.invalidateQueries({ queryKey: ["error_book_graph", plan.id] }),
        queryClient.invalidateQueries({ queryKey: activePlanForUserQueryKey(user.id) }),
      ]);
      try {
        await refreshUser();
      } catch (profileError) {
        console.error("Grading completed but the EXP balance could not be refreshed.", profileError);
      }
      writeAnswers(user.id, currentRecord.id, null);
      answerDraftRef.current = null;
      setViewMode("grading");
    } catch (gradingError) {
      console.error("Failed to grade answers:", gradingError);
      toast({
        variant: "destructive",
        title: t("checkIn.gradingFailed"),
        description: t("checkIn.gradingHint"),
      });
      await queryClient.invalidateQueries({ queryKey: ["records", plan.id] });
      setViewMode("answers");
    } finally {
      operationRef.current = false;
      setLoading(false);
      setGenStatus("");
    }
  };

  if (planLoading || recordsLoading || requested.isLoading) {
    return <p role="status" className="p-8 text-center">{t("common.loading")}</p>;
  }
  if (planError || recordsError || requested.isError || (recordIdParam && !currentRecord)) {
    const missing = !planError && !recordsError && !requested.isError;
    return (
      <div className="mx-auto max-w-md space-y-4 p-8 text-center">
        <p role="alert">{t(missing ? "checkIn.recordMissing" : "learning.loadFailed")}</p>
        <Button onClick={() => {
          if (missing) setParams({}, { replace: true });
          else if (planError) void refreshPlan();
          else if (recordsError) void refreshRecords();
          else void requested.refetch();
        }}>{t(missing ? "checkIn.currentLesson" : "auth.retry")}</Button>
      </div>
    );
  }
  if (!plan) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 to-slate-800 flex items-center justify-center">
        <div className="text-center">
          <p className="text-slate-400 mb-4">{t("checkIn.noMission")}</p>
          <Button onClick={() => navigateToPage("Setup")} className="bg-amber-500 hover:bg-amber-400 text-white">
            {t("checkIn.startJourney")}
          </Button>
        </div>
      </div>
    );
  }

  const finished = planFinished(plan, currentRecord);
  const earnedXP = currentRecord?.xp_awarded || 0;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100">
      <div className="max-w-4xl mx-auto px-4 py-6">

        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <Button variant="ghost" onClick={() => navigateToPage("Dashboard")}
            className="text-slate-500 gap-2 hover:text-slate-700">
            <ArrowLeft className="w-4 h-4" /> {t("checkIn.base")}
          </Button>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 px-3 py-1.5 bg-orange-100 border border-orange-200 rounded-full">
              <Flame className="w-3.5 h-3.5 text-orange-500" />
              <span className="text-xs font-bold text-orange-600">{t("checkIn.streak", { count: streak })}</span>
            </div>
            <div className="flex items-center gap-1.5 px-3 py-1.5 bg-violet-100 border border-violet-200 rounded-full">
              <Zap className="w-3.5 h-3.5 text-violet-600" />
              <span className="text-xs font-bold text-violet-700">Lv.{level}</span>
            </div>
          </div>
        </div>

        {/* EXP bar */}
        <div className="bg-white rounded-2xl shadow-sm border border-amber-100 p-4 mb-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 bg-amber-100 rounded-lg flex items-center justify-center">
                <Trophy className="w-4 h-4 text-amber-600" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-800">{plan.program_name}</p>
                <p className="text-xs text-slate-400">{t("checkIn.scholar", { level, xp: totalXP })}</p>
              </div>
            </div>
            {currentRecord && <MissionBadge status={currentRecord.status} day={currentRecord.day_number} />}
          </div>
          <XPBar current={xpInLevel} max={500} label={t("checkIn.levelProgress", { level })} />
        </div>

        {/* Loading */}
        <GeneratingProgress
          active={loading}
          label={genStatus}
          subLabel={t("checkIn.preparing")}
          durationSeconds={50}
        />

        {/* No record yet */}
        {!loading && !currentRecord && (
          <div className="text-center py-16">
            <div className="w-20 h-20 bg-gradient-to-br from-amber-400 to-orange-500 rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-lg">
              <Swords className="w-10 h-10 text-white" />
            </div>
            <h2 className="text-2xl font-bold text-slate-800 mb-2">{t("checkIn.readyDayOne")}</h2>
            <p className="text-slate-500 mb-6">{t("checkIn.firstMission")}</p>
            <Button onClick={generateNewDay}
              className="bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-white gap-2 h-12 px-8 shadow-md font-bold">
              {t("checkIn.launchMission")} <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        )}

        {!loading && currentRecord && (
          <>
            {/* Tab navigation */}
            <div className="flex gap-1.5 mb-5 bg-white rounded-xl p-1.5 shadow-sm border border-slate-100">
              {[
                { key: "content", label: `📖 ${t("checkIn.studyContent")}`, show: true },
                { key: "answers", label: `${t("checkIn.battle")}`, show: currentRecord.status === "pending_answers" || currentRecord.status === "pending_grading" },
                { key: "grading", label: `🏆 ${t("checkIn.results")}`, show: !!currentRecord.grading_result }
              ].filter(t => t.show).map(tab => (
                <button
                  key={tab.key}
                  onClick={() => setViewMode(tab.key)}
                  className={`flex-1 py-2.5 px-4 rounded-lg text-sm font-semibold transition-all ${
                    viewMode === tab.key
                      ? 'bg-gradient-to-r from-slate-800 to-slate-700 text-white shadow-sm'
                      : 'text-slate-500 hover:text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Mission Briefing */}
            {viewMode === "content" && currentRecord.content && (
              <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
                <div className="bg-gradient-to-r from-blue-600 to-indigo-600 px-6 py-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center">
                      <Target className="w-5 h-5 text-white" />
                    </div>
                    <div>
                      <p className="text-white font-bold">{t("checkIn.briefing", { day: currentRecord.day_number })}</p>
                      <p className="text-blue-200 text-xs">{t("checkIn.studyCarefully")}</p>
                    </div>
                  </div>
                </div>
                <div className="p-6 md:p-10">
                  <ContentDisplay content={currentRecord.content} />
                </div>
                {(currentRecord.status === "pending_answers" || currentRecord.status === "pending_grading") && (
                  <div className="px-6 pb-8">
                    <div className={`border rounded-xl p-4 mb-4 text-sm ${currentRecord.status === "pending_grading" ? "bg-red-50 border-red-200 text-red-700" : "bg-amber-50 border-amber-200 text-amber-700"}`}>
                      {currentRecord.status === "pending_grading"
                        ? `⚠️ ${t("checkIn.gradingRetry")}`
                        : `✅ ${t("checkIn.doneStudying", { day: currentRecord.day_number })}`}
                    </div>
                    <Button
                      onClick={() => setViewMode("answers")}
                      className="w-full bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-white font-bold h-14 text-base shadow-md"
                    >
                      {currentRecord.status === "pending_grading"
                        ? `${t("checkIn.resubmit")} →`
                        : `${t("checkIn.submitDay", { day: currentRecord.day_number })} →`}
                    </Button>
                  </div>
                )}
              </div>
            )}

            {/* Battle / Answer submission */}
            {viewMode === "answers" && (currentRecord.status === "pending_answers" || currentRecord.status === "pending_grading") && (
              <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
                <div className="bg-gradient-to-r from-emerald-900 to-teal-800 px-6 py-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center">
                      <Swords className="w-5 h-5 text-white" />
                    </div>
                    <div>
                      <p className="text-white font-bold">{t("checkIn.battleMode", { day: currentRecord.day_number })}</p>
                      <p className="text-emerald-100 text-xs">{t("checkIn.answerEach")}</p>
                    </div>
                  </div>
                </div>
                <div className="p-4">
                  <AnswerSubmission key={currentRecord.id} userId={user.id} record={currentRecord}
                    onSubmit={handleAnswerSubmit} loading={loading} draftRef={answerDraftRef} />
                </div>
              </div>
            )}

            {/* Results */}
            {viewMode === "grading" && currentRecord.grading_result && (
              <div className="space-y-4">
                {/* EXP earned card */}
                <div className={`rounded-2xl border overflow-hidden shadow-md ${
                  currentRecord.basic_accuracy >= 60
                    ? 'bg-gradient-to-r from-emerald-900 to-teal-800 border-emerald-900'
                    : 'bg-gradient-to-r from-[#244839] to-teal-900 border-emerald-900'
                }`}>
                  <div className="p-5 flex items-center justify-between">
                    <div>
                      <p className="text-white/80 text-sm font-medium">
                        {currentRecord.basic_accuracy >= 85 ? t("checkIn.outstanding") :
                         currentRecord.basic_accuracy >= 60 ? t("checkIn.passed") : t("checkIn.failed")}
                      </p>
                      <p className="text-white text-3xl font-black mt-1">{currentRecord.overall_accuracy}% <span className="text-base font-semibold text-emerald-100">· +{earnedXP} EXP</span></p>
                      <p className="text-white/70 text-xs mt-1">{t("checkIn.dayComplete", { day: currentRecord.day_number })}</p>
                    </div>
                    <div className="w-16 h-16 bg-white/20 rounded-2xl flex items-center justify-center">
                      <Trophy className="w-8 h-8 text-white" />
                    </div>
                  </div>
                  {currentRecord.basic_accuracy != null && (
                    <div className="space-y-3 bg-black/10 px-5 py-4">
                      <AccuracyBar
                        value={currentRecord.basic_accuracy}
                        label={t("checkIn.basicQuestions")}
                        color={currentRecord.basic_accuracy >= 85 ? 'text-white' : currentRecord.basic_accuracy >= 60 ? 'text-yellow-200' : 'text-emerald-100'}
                      />
                      {currentRecord.advanced_accuracy != null && (
                        <AccuracyBar
                          value={currentRecord.advanced_accuracy}
                          label={t("checkIn.advancedQuestions")}
                          color={currentRecord.advanced_accuracy >= 75 ? 'text-white' : 'text-yellow-200'}
                        />
                      )}
                    </div>
                  )}
                </div>

                {currentRecord.basic_accuracy < 60 && !finished && (
                  <div className="flex items-center gap-3 bg-amber-50 border border-amber-200 rounded-xl p-4">
                    <Shield className="w-5 h-5 text-amber-500 flex-shrink-0" />
                    <p className="text-amber-700 text-sm font-medium">
                      ⚠️ {t("checkIn.consolidation")}
                    </p>
                  </div>
                )}

                <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
                  <div className="bg-slate-50 border-b border-slate-100 px-6 py-4">
                    <p className="font-bold text-slate-700 flex items-center gap-2">
                      <Star className="w-4 h-4 text-amber-500" /> {t("checkIn.report")}
                    </p>
                  </div>
                  <div className="p-6 md:p-10">
                    <ContentDisplay content={currentRecord.grading_result} />
                  </div>
                </div>
              </div>
            )}

            {currentRecord.status === "completed" && (
              <div className="mt-5 flex flex-wrap gap-3">
                <Button variant="outline" onClick={() => navigateToPage("ErrorBook")}>{t("nav.errors")}</Button>
                <Button variant="outline" onClick={() => navigateToPage("KnowledgeGraph")}>{t("nav.graph")}</Button>
                {recordIdParam && <Button onClick={() => setParams({})}>{t("checkIn.currentLesson")}</Button>}
              </div>
            )}
            {/* Next mission button — shown when the latest record is completed (no pending/active day exists) */}
            {!recordIdParam && finished && (
              <section className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-emerald-100 p-5 text-emerald-950">
                <h2 className="text-xl font-bold">{t("home.finished")}</h2>
                <Button onClick={() => navigateToPage("Setup", new URLSearchParams({ new: "1" }))}>{t("layout.newPlan")}</Button>
              </section>
            )}
            {!recordIdParam && !finished && currentRecord.status === "completed" && (
              <div className="mt-6">
                <Button
                  onClick={generateNewDay}
                  disabled={loading}
                  className="w-full bg-gradient-to-r from-slate-800 to-slate-700 hover:from-slate-700 hover:to-slate-600 text-white gap-2 h-14 text-base font-bold shadow-md rounded-xl"
                >
                  {t("checkIn.launchDay", { day: currentRecord.day_number + 1 })} <ChevronRight className="w-5 h-5" />
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
