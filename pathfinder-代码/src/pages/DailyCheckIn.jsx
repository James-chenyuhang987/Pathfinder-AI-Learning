import React, { useRef, useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { navigateToPage } from "@/utils";
import ContentDisplay from "../components/learning/ContentDisplay";
import AnswerSubmission from "../components/learning/AnswerSubmission";
import {
  buildContentGeneratorPrompt,
  buildGradingPrompt,
  buildConflictAvoidancePrompt,
  buildContentVerifierPrompt,
} from "../components/learning/PromptEngine";
import { Button } from "@/components/ui/button";
import { ArrowLeft, ChevronRight, Zap, Flame, Shield, Trophy, Star, Target, Swords } from "lucide-react";
import GeneratingProgress from "../components/learning/GeneratingProgress";
import {
  CONTENT_VERIFICATION_JSON_SCHEMA,
  GRADING_JSON_SCHEMA,
  parseContentVerificationResponse,
  parseGradingResponse,
} from "@/lib/llm-responses";
import {
  learningContentStructureIssues,
  resolveVerifiedContent,
} from "@/lib/learning-content";
import {
  ACTIVE_PLANS_QUERY_KEY,
  fetchActivePlan,
  fetchActivePlans,
  selectActivePlan,
} from "@/lib/learning-plans";
import { toast } from "@/components/ui/use-toast";
import { useLanguage } from "@/lib/LanguageContext";

function XPBar({ current, max, label }) {
  const pct = Math.min(100, Math.round((current / max) * 100));
  return (
    <div className="w-full">
      <div className="flex justify-between text-xs mb-1">
        <span className="text-amber-700 font-semibold">{label}</span>
        <span className="text-amber-600 font-mono">{current}/{max} XP</span>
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
        <span className="text-slate-500">{label}</span>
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
  const urlParams = new URLSearchParams(window.location.search);
  const recordIdParam = urlParams.get("record_id");

  const queryClient = useQueryClient();
  const [loading, setLoading] = useState(false);
  const [genStatus, setGenStatus] = useState("");
  const [viewMode, setViewMode] = useState("content");
  const [xpAnimated, setXpAnimated] = useState(false);
  const operationRef = useRef(false);
  const answerDraftRef = useRef(null);

  const { data: plans } = useQuery({
    queryKey: ACTIVE_PLANS_QUERY_KEY,
    queryFn: () => fetchActivePlans(),
    initialData: []
  });
  const plan = selectActivePlan(plans);

  const { data: records } = useQuery({
    queryKey: ['records', plan?.id],
    queryFn: () => base44.entities.CheckInRecord.filter({ plan_id: plan?.id }, '-day_number', 100),
    enabled: !!plan,
    initialData: []
  });

  const { data: errors } = useQuery({
    queryKey: ['errors', plan?.id],
    queryFn: () => base44.entities.ErrorBookEntry.filter({ plan_id: plan?.id }, '-created_date', 500),
    enabled: !!plan,
    initialData: []
  });

  const currentRecord = recordIdParam
    ? records.find(r => r.id === recordIdParam)
    : records[0];

  useEffect(() => {
    if (currentRecord) {
      if (currentRecord.status === "completed" && currentRecord.grading_result) setViewMode("grading");
      else setViewMode("content"); // Always start at briefing — battle button is inside it
    }
  }, [currentRecord?.id]);

  useEffect(() => {
    if (viewMode === "grading") {
      setTimeout(() => setXpAnimated(true), 300);
    }
  }, [viewMode]);

  // Compute XP and streak
  const completedRecords = records.filter(r => r.status === 'completed' && r.basic_accuracy != null);
  const totalXP = completedRecords.reduce((sum, r) => sum + Math.round((r.basic_accuracy || 0) + (r.advanced_accuracy || 0) * 1.5), 0);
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
      const activePlan = await fetchActivePlan();
      if (!activePlan || activePlan.id !== plan.id) {
        throw new Error("The active plan changed. Reload before generating the next mission.");
      }

      const freshRecords = await base44.entities.CheckInRecord.filter(
        { plan_id: plan.id },
        "-day_number",
        100,
      );
      const unfinished = freshRecords.find(
        (record) => record.status === "pending_answers" || record.status === "pending_grading",
      );
      if (unfinished) {
        await queryClient.invalidateQueries({ queryKey: ["records", plan.id] });
        toast({
          title: t("checkIn.finishCurrent"),
          description: t("checkIn.dayAwaiting", { day: unfinished.day_number }),
        });
        return;
      }

      const latestDay = freshRecords[0]?.day_number || 0;
      const nextDay = latestDay + 1;
      const today = new Date().toISOString().split("T")[0];
      const isConflict = Boolean(
        plan.conflict_avoidance_start &&
        plan.conflict_avoidance_end &&
        today >= plan.conflict_avoidance_start &&
        today <= plan.conflict_avoidance_end
      );
      const scenarioType = isConflict ? "conflict_avoidance" : "daily_checkin";
      const yesterday = freshRecords.find(
        (record) => record.day_number === latestDay && record.status === "completed",
      );
      const needsConsolidation = yesterday?.basic_accuracy < 60;
      const recentErrors = errors.slice(0, 5);
      let generatedContent;

      if (isConflict) {
        setGenStatus(`🛡️ ${t("checkIn.generateConflict")}`);
        generatedContent = await base44.integrations.Core.InvokeLLM({
          prompt: buildConflictAvoidancePrompt(plan, nextDay, recentErrors),
        });
      } else {
        let dayContext = `Day ${nextDay} of the plan.`;
        if (needsConsolidation) {
          dayContext += `\n⚠️ SCHEDULE FIT RULE: Previous day basic accuracy was ${yesterday.basic_accuracy}% (<60%). SUSPEND new content. Do SPECIALIZED CONSOLIDATION.`;
        }
        if (plan.full_plan_content) {
          const planSection = extractDayFromPlan(plan.full_plan_content, nextDay);
          if (planSection) dayContext += `\n\nFrom the master plan:\n${planSection}`;
        }
        const last2 = freshRecords.filter((record) => record.status === "completed").slice(0, 2);
        if (last2.length === 2 && last2.every((record) => record.basic_accuracy >= 90)) {
          dayContext += "\n📈 SCHEDULE FIT RULE: User ≥90% for 2 consecutive days. Increase speed by 20%.";
        }
        setGenStatus(`📚 ${t("checkIn.generateToday")}`);
        generatedContent = await base44.integrations.Core.InvokeLLM({
          prompt: buildContentGeneratorPrompt(plan, dayContext, nextDay, recentErrors),
        });
      }

      setGenStatus(`✅ ${t("checkIn.verify")}`);
      const verified = parseContentVerificationResponse(
        await base44.integrations.Core.InvokeLLM({
          prompt: buildContentVerifierPrompt(plan, generatedContent, scenarioType),
          response_json_schema: CONTENT_VERIFICATION_JSON_SCHEMA,
        }),
      );
      const verifiedContent = resolveVerifiedContent(generatedContent, verified);
      const contentIssues = learningContentStructureIssues(verifiedContent, scenarioType);
      if (contentIssues.length) {
        throw new Error(contentIssues.join(" "));
      }

      const latestActivePlan = await fetchActivePlan();
      if (!latestActivePlan || latestActivePlan.id !== plan.id) {
        throw new Error("The active plan changed while content was being generated.");
      }
      const recordsBeforeCreate = await base44.entities.CheckInRecord.filter(
        { plan_id: plan.id },
        "-day_number",
        100,
      );
      if (recordsBeforeCreate.some((record) => record.day_number === nextDay)) {
        await queryClient.invalidateQueries({ queryKey: ["records", plan.id] });
        throw new Error(`Day ${nextDay} was already generated in another session.`);
      }

      await base44.entities.CheckInRecord.create({
        plan_id: plan.id,
        day_number: nextDay,
        date: today,
        scenario_type: scenarioType,
        content: verifiedContent,
        status: "pending_answers",
      });
      await base44.entities.LearningPlan.update(plan.id, {
        current_day: nextDay,
        current_phase: isConflict
          ? "conflict_avoidance"
          : plan.current_phase === "conflict_avoidance"
            ? "intensive"
            : plan.current_phase,
      });

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["records", plan.id] }),
        queryClient.invalidateQueries({ queryKey: ACTIVE_PLANS_QUERY_KEY }),
      ]);
      setViewMode("content");
    } catch (generationError) {
      console.error("Failed to generate daily content:", generationError);
      toast({
        variant: "destructive",
        title: t("checkIn.generateFailed"),
        description: generationError.message || t("checkIn.generateFailedDescription"),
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
    setGenStatus(`⚔️ ${t("checkIn.grading")}`);
    answerDraftRef.current = { recordId: currentRecord.id, ...answers };
    let answersPersisted = false;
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

      await base44.entities.CheckInRecord.update(freshRecord.id, {
        user_answers_basic: answers.basic,
        user_answers_advanced: answers.advanced,
        status: "pending_grading",
      });
      answersPersisted = true;

      const isConflict = freshRecord.scenario_type === "conflict_avoidance";
      const advancedTotal = isConflict ? 0 : 5;
      const gradingResult = await base44.integrations.Core.InvokeLLM({
        prompt: buildGradingPrompt(
          plan,
          freshRecord.content,
          answers.formatted,
          errors.slice(0, 5),
          freshRecord.scenario_type,
        ),
        response_json_schema: GRADING_JSON_SCHEMA,
      });
      const parsed = parseGradingResponse(gradingResult, {
        basicTotal: 10,
        advancedTotal,
      });
      if (isConflict && parsed.new_errors.some((entry) => entry.question_type === "advanced")) {
        throw new Error("The grading response included advanced errors for a review-only mission.");
      }

      const basicAccuracy = Math.round((parsed.basic_correct / parsed.basic_total) * 100);
      const advancedAccuracy = advancedTotal
        ? Math.round((parsed.advanced_correct / parsed.advanced_total) * 100)
        : null;
      const overallAccuracy = Math.round(
        ((parsed.basic_correct + parsed.advanced_correct) /
          (parsed.basic_total + parsed.advanced_total)) * 100,
      );

      if (parsed.new_errors.length > 0) {
        const existingDayErrors = await base44.entities.ErrorBookEntry.filter({
          plan_id: plan.id,
          day_number: freshRecord.day_number,
        });
        const existingKeys = new Set(
          existingDayErrors.map((entry) =>
            `${entry.question_type}|${entry.original_question}|${entry.user_answer}`),
        );
        const errorEntries = parsed.new_errors
          .filter((entry) =>
            !existingKeys.has(`${entry.question_type}|${entry.original_question}|${entry.user_answer}`))
          .map((entry) => ({
            plan_id: plan.id,
            check_in_id: freshRecord.id,
            error_date: freshRecord.date || new Date().toISOString().split("T")[0],
            day_number: freshRecord.day_number,
            original_question: entry.original_question,
            question_condensed: entry.question_condensed,
            user_answer: entry.user_answer,
            correct_answer: entry.correct_answer,
            error_reason: entry.error_reason,
            core_test_point: entry.core_test_point,
            question_type: entry.question_type,
            review_completed: false,
            error_count: 1,
          }));
        if (errorEntries.length > 0) {
          await base44.entities.ErrorBookEntry.bulkCreate(errorEntries);
        }
      }

      const priorCompleted = records
        .filter((record) => record.status === "completed" && record.id !== freshRecord.id)
        .sort((a, b) => b.day_number - a.day_number);
      const highAccuracyStreak =
        overallAccuracy >= 90 && priorCompleted[0]?.overall_accuracy >= 90;
      const adaptiveMessage = overallAccuracy < 60
        ? "📌 Accuracy below 60% — Tomorrow will include a consolidation day."
        : highAccuracyStreak
          ? "🚀 Two consecutive days at 90%+ — The plan will accelerate."
          : "";

      await base44.entities.CheckInRecord.update(freshRecord.id, {
        grading_result: parsed.grading_report,
        basic_accuracy: basicAccuracy,
        advanced_accuracy: advancedAccuracy,
        overall_accuracy: overallAccuracy,
        adaptive_message: adaptiveMessage,
        status: "completed",
      });

      const targetPhase = isConflict
        ? null
        : overallAccuracy < 60
          ? "intensive"
          : highAccuracyStreak
            ? "accelerated"
            : null;
      if (targetPhase) {
        try {
          const latestActivePlan = await fetchActivePlan();
          if (!latestActivePlan || latestActivePlan.id !== plan.id) {
            throw new Error("The active plan changed before adaptation was applied.");
          }
          await base44.entities.LearningPlan.update(plan.id, { current_phase: targetPhase });
        } catch (adaptationError) {
          console.error("Grading completed but plan adaptation failed:", adaptationError);
          toast({
            variant: "destructive",
            title: "Answers graded; plan adaptation needs retry",
            description: adaptationError.message,
          });
        }
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["records", plan.id] }),
        queryClient.invalidateQueries({ queryKey: ["errors", plan.id] }),
        queryClient.invalidateQueries({ queryKey: ["error_book_graph", plan.id] }),
        queryClient.invalidateQueries({ queryKey: ACTIVE_PLANS_QUERY_KEY }),
      ]);
      answerDraftRef.current = null;
      setViewMode("grading");
    } catch (gradingError) {
      console.error("Failed to grade answers:", gradingError);
      toast({
        variant: "destructive",
        title: t("checkIn.gradingFailed"),
        description: answersPersisted
          ? `${gradingError.message || "The response was invalid."} Your answers were saved; retry grading when ready.`
          : `${gradingError.message || "The response was invalid."} Your answers remain on this page but were not saved; retry before leaving.`,
      });
      await queryClient.invalidateQueries({ queryKey: ["records", plan.id] });
      setViewMode("answers");
    } finally {
      operationRef.current = false;
      setLoading(false);
      setGenStatus("");
    }
  };

  function extractDayFromPlan(planText, dayNum) {
    const regex = new RegExp(`Day\\s*${dayNum}[\\s\\S]*?(?=Day\\s*${dayNum + 1}|Phase|$)`, 'i');
    const match = planText.match(regex);
    return match ? match[0].slice(0, 1500) : null;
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

  const earnedXP = currentRecord
    ? Math.round((currentRecord.basic_accuracy || 0) + (currentRecord.advanced_accuracy || 0) * 1.5)
    : 0;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100">
      <div className="max-w-4xl mx-auto px-4 py-6">

        {/* Top bar */}
        <div className="flex items-center justify-between mb-4">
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

        {/* XP bar */}
        <div className="bg-white rounded-2xl shadow-sm border border-amber-100 p-4 mb-5">
          <div className="flex items-center justify-between mb-2">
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
              🗡️ {t("checkIn.launchMission")} <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        )}

        {!loading && currentRecord && (
          <>
            {/* Tab navigation */}
            <div className="flex gap-1.5 mb-5 bg-white rounded-xl p-1.5 shadow-sm border border-slate-100">
              {[
                { key: "content", label: `📖 ${t("checkIn.studyContent")}`, show: true },
                { key: "answers", label: `⚔️ ${t("checkIn.battle")}`, show: currentRecord.status === "pending_answers" || currentRecord.status === "pending_grading" },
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
                      ⚔️ {currentRecord.status === "pending_grading"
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
                <div className="bg-gradient-to-r from-rose-600 to-red-600 px-6 py-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center">
                      <Swords className="w-5 h-5 text-white" />
                    </div>
                    <div>
                      <p className="text-white font-bold">{t("checkIn.battleMode", { day: currentRecord.day_number })}</p>
                      <p className="text-red-200 text-xs">{t("checkIn.answerEach")}</p>
                    </div>
                  </div>
                </div>
                <div className="p-4">
                  <AnswerSubmission
                    onSubmit={handleAnswerSubmit}
                    loading={loading}
                    scenarioType={currentRecord.scenario_type}
                    initialBasic={
                      answerDraftRef.current?.recordId === currentRecord.id
                        ? answerDraftRef.current.basic
                        : currentRecord.user_answers_basic
                    }
                    initialAdvanced={
                      answerDraftRef.current?.recordId === currentRecord.id
                        ? answerDraftRef.current.advanced
                        : currentRecord.user_answers_advanced
                    }
                  />
                </div>
              </div>
            )}

            {/* Results */}
            {viewMode === "grading" && currentRecord.grading_result && (
              <div className="space-y-4">
                {/* XP earned card */}
                <div className={`rounded-2xl border overflow-hidden shadow-md ${
                  currentRecord.basic_accuracy >= 60
                    ? 'bg-gradient-to-r from-emerald-500 to-teal-500 border-emerald-400'
                    : 'bg-gradient-to-r from-rose-500 to-red-500 border-rose-400'
                }`}>
                  <div className="p-5 flex items-center justify-between">
                    <div>
                      <p className="text-white/80 text-sm font-medium">
                        {currentRecord.basic_accuracy >= 85 ? `🏆 ${t("checkIn.outstanding")}` :
                         currentRecord.basic_accuracy >= 60 ? `✅ ${t("checkIn.passed")}` : `❌ ${t("checkIn.failed")}`}
                      </p>
                      <p className="text-white text-3xl font-black mt-1">+{earnedXP} XP</p>
                      <p className="text-white/70 text-xs mt-1">{t("checkIn.dayComplete", { day: currentRecord.day_number })}</p>
                    </div>
                    <div className="w-16 h-16 bg-white/20 rounded-2xl flex items-center justify-center">
                      <Trophy className="w-8 h-8 text-white" />
                    </div>
                  </div>
                  {currentRecord.basic_accuracy != null && (
                    <div className="bg-black/10 px-5 pb-5 space-y-2.5">
                      <AccuracyBar
                        value={currentRecord.basic_accuracy}
                        label={t("checkIn.basicQuestions")}
                        color={currentRecord.basic_accuracy >= 85 ? 'text-white' : currentRecord.basic_accuracy >= 60 ? 'text-yellow-200' : 'text-red-200'}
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

                {currentRecord.basic_accuracy < 60 && (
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

            {/* Next mission button — shown when the latest record is completed (no pending/active day exists) */}
            {!recordIdParam && currentRecord.status === "completed" && (
              <div className="mt-6">
                <Button
                  onClick={generateNewDay}
                  disabled={loading}
                  className="w-full bg-gradient-to-r from-slate-800 to-slate-700 hover:from-slate-700 hover:to-slate-600 text-white gap-2 h-14 text-base font-bold shadow-md rounded-xl"
                >
                  🗡️ {t("checkIn.launchDay", { day: currentRecord.day_number + 1 })} <ChevronRight className="w-5 h-5" />
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}