import React, { useState } from "react";
import { base44 } from "@/api/base44Client";
import { navigateToPage } from "@/utils";
import SetupForm from "../components/learning/SetupForm";
import ContentDisplay from "../components/learning/ContentDisplay";
import GeneratingProgress from "../components/learning/GeneratingProgress";
import {
  buildLogicPlannerPrompt,
  buildPlanAuditorPrompt,
  buildContentGeneratorPrompt,
  buildContentVerifierPrompt,
} from "../components/learning/PromptEngine";
import {
  CONTENT_VERIFICATION_JSON_SCHEMA,
  PLAN_AUDIT_JSON_SCHEMA,
  parseContentVerificationResponse,
  parsePlanAuditResponse,
} from "@/lib/llm-responses";
import {
  activateProvisionedPlan,
  ACTIVE_PLANS_QUERY_KEY,
} from "@/lib/learning-plans";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, BookOpen, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function Setup() {
  const [loading, setLoading] = useState(false);
  const [stage, setStage] = useState("form"); // form, generating, preview
  const [generatedPlan, setGeneratedPlan] = useState("");
  const [planData, setPlanData] = useState(null);
  const [genStatus, setGenStatus] = useState("");
  const [error, setError] = useState("");
  const queryClient = useQueryClient();

  const handleSubmit = async (formData) => {
    if (loading) return;
    setLoading(true);
    setStage("generating");
    setPlanData(formData);
    setError("");
    let provisionedPlan = null;

    try {
      setGenStatus("🧠 Building your learning roadmap...");
      const logicResult = await base44.integrations.Core.InvokeLLM({
        prompt: buildLogicPlannerPrompt(formData),
      });

      setGenStatus("🔎 Auditing schedule constraints...");
      const auditResult = parsePlanAuditResponse(
        await base44.integrations.Core.InvokeLLM({
          prompt: buildPlanAuditorPrompt(formData, logicResult),
          response_json_schema: PLAN_AUDIT_JSON_SCHEMA,
        }),
      );
      if (!auditResult.audit_passed) {
        throw new Error(`The plan audit could not resolve all constraints: ${auditResult.issues.join("; ")}`);
      }

      setGenStatus("📚 Generating Day 1 learning content...");
      const day1Context = [
        ...auditResult.day_1_themes,
        ...auditResult.risk_flags.map((flag) => `Risk flag: ${flag}`),
      ].join("\n");
      const contentResult = await base44.integrations.Core.InvokeLLM({
        prompt: buildContentGeneratorPrompt(formData, day1Context, 1, []),
      });

      setGenStatus("✅ Verifying lesson and question alignment...");
      const verified = parseContentVerificationResponse(
        await base44.integrations.Core.InvokeLLM({
          prompt: buildContentVerifierPrompt(formData, contentResult),
          response_json_schema: CONTENT_VERIFICATION_JSON_SCHEMA,
        }),
      );

      provisionedPlan = await base44.entities.LearningPlan.create({
        ...formData,
        full_plan_content: auditResult.corrected_plan,
        current_day: 1,
        current_phase: "intensive",
        status: "provisioning",
      });

      await base44.entities.CheckInRecord.create({
        plan_id: provisionedPlan.id,
        day_number: 1,
        date: formData.start_date || new Date().toISOString().split("T")[0],
        scenario_type: "daily_checkin",
        content: verified.verified_content,
        status: "pending_answers",
      });

      await activateProvisionedPlan(provisionedPlan.id);
      await queryClient.invalidateQueries({ queryKey: ACTIVE_PLANS_QUERY_KEY });
      setGeneratedPlan(verified.verified_content);
      setStage("preview");
    } catch (generationError) {
      console.error("Failed to create learning plan:", generationError);
      if (provisionedPlan?.id) {
        await base44.entities.LearningPlan
          .update(provisionedPlan.id, { status: "generation_failed" })
          .catch((statusError) => console.error("Failed to mark plan as failed:", statusError));
      }
      setError("The plan could not be completed safely. Your existing active plan was kept unchanged.");
      setStage("error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="max-w-4xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="text-center mb-10">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-slate-100 rounded-full text-xs text-slate-500 mb-4">
            <BookOpen className="w-3 h-3" />
            Learning Check-in Agent
          </div>
          <h1 className="text-3xl font-bold text-slate-800">Set Up Your Learning Plan</h1>
          <p className="text-slate-500 mt-2 max-w-md mx-auto">
            Configure your study parameters and we'll generate a complete learning roadmap with daily check-ins
          </p>
        </div>

        {stage === "form" && (
          <SetupForm onSubmit={handleSubmit} loading={loading} />
        )}

        {stage === "generating" && (
          <GeneratingProgress
            active={true}
            label={genStatus}
            subLabel="Generating your personalized learning plan..."
            durationSeconds={90}
          />
        )}

        {stage === "preview" && (
          <div>
            <div className="bg-white rounded-xl shadow-sm p-6 md:p-10 mb-6">
              <ContentDisplay content={generatedPlan} />
            </div>
            <div className="flex justify-center gap-4">
              <Button
                onClick={() => navigateToPage("Dashboard")}
                className="bg-slate-800 hover:bg-slate-700 text-white h-12 px-8"
              >
                Go to Dashboard →
              </Button>
            </div>
          </div>
        )}

        {stage === "error" && (
          <div className="bg-white border border-red-100 rounded-2xl shadow-sm p-8 text-center">
            <div className="w-12 h-12 bg-red-50 rounded-xl flex items-center justify-center mx-auto mb-4">
              <AlertTriangle className="w-6 h-6 text-red-500" />
            </div>
            <h2 className="text-xl font-bold text-slate-800">Plan generation stopped safely</h2>
            <p className="text-sm text-slate-500 mt-2 mb-6">{error}</p>
            <Button
              onClick={() => handleSubmit(planData)}
              disabled={!planData || loading}
              className="bg-slate-800 hover:bg-slate-700 text-white gap-2"
            >
              <RotateCcw className="w-4 h-4" /> Retry
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}