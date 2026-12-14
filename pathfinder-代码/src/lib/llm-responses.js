import { z } from "zod";

const errorEntrySchema = z.object({
  original_question: z.string().min(1),
  question_condensed: z.string().min(1),
  user_answer: z.string(),
  correct_answer: z.string().min(1),
  error_reason: z.string().min(1),
  core_test_point: z.string().min(1),
  question_type: z.enum(["basic", "advanced"]),
});

const planAuditSchema = z.object({
  audit_passed: z.boolean(),
  issues: z.array(z.string()),
  corrected_plan: z.string().trim().max(30000),
  day_1_themes: z.array(z.string()),
  risk_flags: z.array(z.string()),
});

const contentVerificationSchema = z.object({
  verdict: z.enum(["PASS", "CORRECTED"]),
  issues: z.array(z.string()),
  verified_content: z.string().min(1),
});
const contentVerificationVerdictSchema = contentVerificationSchema.pick({ verdict: true });

const gradingSchema = z.object({
  grading_report: z.string().min(1),
  basic_correct: z.number().int().nonnegative(),
  basic_total: z.number().int().positive(),
  advanced_correct: z.number().int().nonnegative(),
  advanced_total: z.number().int().nonnegative(),
  new_errors: z.array(errorEntrySchema),
});

const moderationSchema = z.object({
  approved: z.boolean(),
  reason: z.string().min(1),
  xp_reward: z.number().nonnegative(),
  tags: z.array(z.string()),
  improved_title: z.string(),
});

export const PLAN_DRAFT_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["roadmap"],
  properties: { roadmap: { type: "string" } },
};

export function parsePlanDraftResponse(response) {
  return z.object({ roadmap: z.string().trim().min(1).max(30000) }).parse(parseObject(response)).roadmap;
}

export const PLAN_AUDIT_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["corrected_plan", "day_1_themes", "issues", "risk_flags", "audit_passed"],
  properties: {
    corrected_plan: { type: "string" },
    day_1_themes: { type: "array", items: { type: "string" } },
    issues: { type: "array", items: { type: "string" } },
    risk_flags: { type: "array", items: { type: "string" } },
    audit_passed: { type: "boolean", description: "True if the corrected schedule fits the minimum goal." },
  },
};

export const CONTENT_VERIFICATION_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["verdict", "issues", "verified_content"],
  properties: {
    verdict: { type: "string", enum: ["PASS", "CORRECTED"] },
    issues: { type: "array", items: { type: "string" } },
    verified_content: {
      type: "string",
      description: "Use __UNCHANGED__ for PASS; otherwise return the complete corrected content.",
    },
  },
};

export const GRADING_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "grading_report",
    "basic_correct",
    "basic_total",
    "advanced_correct",
    "advanced_total",
    "new_errors",
  ],
  properties: {
    grading_report: { type: "string" },
    basic_correct: { type: "number" },
    basic_total: { type: "number" },
    advanced_correct: { type: "number" },
    advanced_total: { type: "number" },
    new_errors: {
      type: "array",
      items: {
        type: "object",
        required: [
          "original_question",
          "question_condensed",
          "user_answer",
          "correct_answer",
          "error_reason",
          "core_test_point",
          "question_type",
        ],
        properties: {
          original_question: { type: "string" },
          question_condensed: { type: "string" },
          user_answer: { type: "string" },
          correct_answer: { type: "string" },
          error_reason: { type: "string" },
          core_test_point: { type: "string" },
          question_type: { type: "string", enum: ["basic", "advanced"] },
        },
      },
    },
  },
};

function parseObject(response) {
  if (response && typeof response === "object" && !Array.isArray(response)) {
    return response;
  }
  if (typeof response !== "string") {
    throw new Error("The AI returned an unsupported response.");
  }

  const fenced = response.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const source = fenced?.[1] || response.slice(response.indexOf("{"), response.lastIndexOf("}") + 1);
  if (!source) {
    throw new Error("The AI response did not contain JSON.");
  }
  return JSON.parse(source);
}

export function parsePlanAuditResponse(response) {
  const result = planAuditSchema.parse(parseObject(response));
  if (result.audit_passed && !result.corrected_plan) throw new Error("Missing learning plan.");
  return result;
}

export function parseContentVerificationResponse(response) {
  return contentVerificationSchema.parse(parseObject(response));
}

export function parseContentVerificationVerdict(response) {
  return contentVerificationVerdictSchema.parse(parseObject(response)).verdict;
}

export function parseGradingResponse(response, { basicTotal = 10, advancedTotal = 5 } = {}) {
  const result = gradingSchema.parse(parseObject(response));
  const basicErrorCount = result.new_errors.filter(
    (entry) => entry.question_type === "basic",
  ).length;
  const advancedErrorCount = result.new_errors.filter(
    (entry) => entry.question_type === "advanced",
  ).length;
  if (
    result.basic_total !== basicTotal ||
    result.advanced_total !== advancedTotal ||
    result.basic_correct > result.basic_total ||
    result.advanced_correct > result.advanced_total ||
    basicErrorCount !== result.basic_total - result.basic_correct ||
    advancedErrorCount !== result.advanced_total - result.advanced_correct
  ) {
    throw new Error("The AI grading totals and error entries do not match the submitted question set.");
  }
  return result;
}

export function parseModerationResponse(response) {
  return moderationSchema.parse(parseObject(response));
}
