import { base44 } from "@/api/base44Client";
import {
  buildContentGeneratorPrompt,
  buildContentVerifierPrompt,
  buildLogicPlannerPrompt,
  buildPlanAuditorPrompt,
} from "@/components/learning/PromptEngine";
import {
  CONTENT_VERIFICATION_JSON_SCHEMA,
  PLAN_AUDIT_JSON_SCHEMA,
  parseContentVerificationResponse,
  parseContentVerificationVerdict,
  parsePlanAuditResponse,
} from "@/lib/llm-responses";
import {
  learningContentStructureIssues,
  resolveVerifiedContent,
} from "@/lib/learning-content";
import { activateProvisionedPlan } from "@/lib/learning-plans";
import { setupFormIssues } from "@/lib/learning-plan-setup";

const GENERATION_STORAGE_PREFIX = "pathfinder:learning-plan-generation:v1:";
const DRAFT_STORAGE_PREFIX = "pathfinder:learning-plan-draft:v1:";
const GENERATION_LOCK_PREFIX = "pathfinder:learning-plan-generation:";
const DRAFT_LOCK_PREFIX = "pathfinder:learning-plan-draft:";

const STAGES = {
  logic: { progress: 12, label: "Building your learning roadmap..." },
  audit: { progress: 35, label: "Auditing schedule constraints..." },
  content: { progress: 58, label: "Generating Day 1 learning content..." },
  verify: { progress: 82, label: "Verifying lesson and question alignment..." },
  save: { progress: 95, label: "Saving and activating your learning plan..." },
};

const stateCache = new Map();
const listeners = new Map();
const inFlight = new Map();
const STORAGE_WARNING = "Browser storage is unavailable. Keep this tab open until generation finishes.";
const FAILURE_SETTLE_DELAY_MS = 250;
let pageIsUnloading = false;

function getBrowserStorage() {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch (error) {
    console.error("Could not access browser storage.", error);
    return null;
  }
}

function generationStorageKey(userId) {
  return `${GENERATION_STORAGE_PREFIX}${userId}`;
}

function draftStorageKey(userId) {
  return `${DRAFT_STORAGE_PREFIX}${userId}`;
}

function mergeDraftForm(userId, form, changedFields) {
  const existing = getSetupDraft(userId);
  const mergedForm = existing ? { ...existing.form } : { ...form };
  changedFields.forEach((field) => {
    mergedForm[field] = form[field];
  });
  return mergedForm;
}

function readStoredJson(key) {
  const storage = getBrowserStorage();
  if (!storage) return null;
  const value = storage.getItem(key);
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch (error) {
    console.warn(`Discarding invalid saved Pathfinder state for ${key}.`, error);
    storage.removeItem(key);
    return null;
  }
}

function writeStoredJson(key, value) {
  const storage = getBrowserStorage();
  if (!storage) return STORAGE_WARNING;
  try {
    storage.setItem(key, JSON.stringify(value));
    return null;
  } catch (error) {
    console.error("Could not save Pathfinder progress in browser storage.", error);
    return STORAGE_WARNING;
  }
}

function removeStoredValue(key) {
  const storage = getBrowserStorage();
  if (!storage) return STORAGE_WARNING;
  try {
    storage.removeItem(key);
    return null;
  } catch (error) {
    console.error("Could not clear saved Pathfinder progress from browser storage.", error);
    return STORAGE_WARNING;
  }
}

function emptyGenerationState(userId) {
  return {
    version: 1,
    userId,
    status: "idle",
    currentStage: null,
    progress: 0,
    statusLabel: "",
    formData: null,
    logicResult: null,
    auditResult: null,
    contentResult: null,
    verifiedContent: null,
    verificationWarning: null,
    planId: null,
    checkInId: null,
    activatedPlan: null,
    error: null,
    persistenceWarning: null,
    startedAt: null,
    updatedAt: null,
  };
}

function normalizeGenerationState(userId, stored) {
  const validStatuses = new Set(["idle", "running", "failed", "completed"]);
  if (!stored || stored.version !== 1 || stored.userId !== userId || !validStatuses.has(stored.status)) {
    return emptyGenerationState(userId);
  }
  return { ...emptyGenerationState(userId), ...stored, userId };
}

function emit(userId) {
  const state = getLearningPlanGeneration(userId);
  listeners.get(userId)?.forEach((listener) => listener(state));
}

function persistGeneration(userId, patch) {
  const candidate = {
    ...getLearningPlanGeneration(userId),
    ...patch,
    userId,
    version: 1,
    persistenceWarning: Object.prototype.hasOwnProperty.call(patch, "persistenceWarning")
      ? patch.persistenceWarning
      : null,
    updatedAt: new Date().toISOString(),
  };
  const storageWarning = writeStoredJson(generationStorageKey(userId), candidate);
  const next = storageWarning
    ? { ...candidate, persistenceWarning: storageWarning }
    : candidate;
  stateCache.set(userId, next);
  emit(userId);
  return next;
}

function setGenerationStage(userId, stage) {
  const details = STAGES[stage];
  return persistGeneration(userId, {
    status: "running",
    currentStage: stage,
    progress: details.progress,
    statusLabel: details.label,
    error: null,
  });
}

function errorMessage(error, stage) {
  const detail = error instanceof Error && error.message
    ? error.message
    : "An unexpected error interrupted generation.";
  const stageLabel = STAGES[stage]?.label.replace(/\.\.\.$/, "") || "Plan generation";
  return `${stageLabel} failed: ${detail}`;
}

async function verifyGeneratedContent(userId, state) {
  setGenerationStage(userId, "verify");
  const structuralIssues = learningContentStructureIssues(state.contentResult);
  let verificationResponse;
  let verdict;
  try {
    verificationResponse = await base44.integrations.Core.InvokeLLM({
        prompt: buildContentVerifierPrompt(state.formData, state.contentResult),
        response_json_schema: CONTENT_VERIFICATION_JSON_SCHEMA,
      });
    verdict = parseContentVerificationVerdict(verificationResponse);
  } catch (error) {
    if (structuralIssues.length) {
      throw new Error(`${error.message} ${structuralIssues.join(" ")}`);
    }
    return {
      verifiedContent: state.contentResult,
      verificationWarning: error.message || "The AI verifier was unavailable; structural validation passed.",
    };
  }

  const verification = verdict === "PASS"
    ? { verdict }
    : parseContentVerificationResponse(verificationResponse);
  const verifiedContent = resolveVerifiedContent(state.contentResult, verification);
  const finalIssues = learningContentStructureIssues(verifiedContent);
  if (finalIssues.length) {
    throw new Error(finalIssues.join(" "));
  }
  return { verifiedContent, verificationWarning: null };
}

async function findPlan(planId) {
  if (!planId) return null;
  const plans = await base44.entities.LearningPlan.filter({ id: planId }, null, 1);
  return plans[0] || null;
}

async function executeGeneration(userId) {
  try {
    let state = getLearningPlanGeneration(userId);
    if (!state.formData || typeof state.formData !== "object") {
      throw new Error("The saved setup details are missing. Return to setup and enter them again.");
    }
    if (!state.planId) {
      persistGeneration(userId, { planId: crypto.randomUUID() });
      state = getLearningPlanGeneration(userId);
    }

    if (!state.logicResult) {
      setGenerationStage(userId, "logic");
      const logicResult = await base44.integrations.Core.InvokeLLM({
        prompt: buildLogicPlannerPrompt(state.formData),
      });
      persistGeneration(userId, { logicResult });
    }

    state = getLearningPlanGeneration(userId);
    if (!state.auditResult) {
      setGenerationStage(userId, "audit");
      const auditResult = parsePlanAuditResponse(
        await base44.integrations.Core.InvokeLLM({
          prompt: buildPlanAuditorPrompt(state.formData, state.logicResult),
          response_json_schema: PLAN_AUDIT_JSON_SCHEMA,
        }),
      );
      persistGeneration(userId, { auditResult });
    }

    state = getLearningPlanGeneration(userId);
    if (!state.contentResult) {
      setGenerationStage(userId, "content");
      const day1Context = [
        ...state.auditResult.day_1_themes,
        ...state.auditResult.risk_flags.map((flag) => `Risk flag: ${flag}`),
      ].join("\n");
      const contentResult = await base44.integrations.Core.InvokeLLM({
        prompt: buildContentGeneratorPrompt(state.formData, day1Context, 1, []),
      });
      persistGeneration(userId, { contentResult });
    }

    state = getLearningPlanGeneration(userId);
    if (!state.verifiedContent) {
      const verification = await verifyGeneratedContent(userId, state);
      persistGeneration(userId, verification);
    }

    setGenerationStage(userId, "save");
    state = getLearningPlanGeneration(userId);
    let plan = await findPlan(state.planId);
    if (!plan) {
      plan = await base44.entities.LearningPlan.create({
        id: state.planId,
        ...state.formData,
        full_plan_content: state.auditResult.corrected_plan,
        current_day: 1,
        current_phase: "intensive",
        status: "provisioning",
      });
      persistGeneration(userId, { planId: plan.id });
    } else if (plan.status === "generation_failed") {
      plan = await base44.entities.LearningPlan.update(plan.id, { status: "provisioning" });
    }

    state = getLearningPlanGeneration(userId);
    const existingRecords = await base44.entities.CheckInRecord.filter(
      { plan_id: plan.id, day_number: 1 },
      null,
      1,
    );
    let checkIn = existingRecords[0];
    if (!checkIn) {
      checkIn = await base44.entities.CheckInRecord.create({
        plan_id: plan.id,
        day_number: 1,
        date: state.formData.start_date || new Date().toISOString().split("T")[0],
        scenario_type: "daily_checkin",
        content: state.verifiedContent,
        status: "pending_answers",
      });
    }
    persistGeneration(userId, { checkInId: checkIn.id });

    const activatedPlan = plan.status === "active"
      ? plan
      : await activateProvisionedPlan(plan.id);
    persistGeneration(userId, {
      status: "completed",
      currentStage: "complete",
      progress: 100,
      statusLabel: "Your learning plan is ready.",
      activatedPlan,
      error: null,
    });
    const draftWarning = await clearSetupDraft(userId);
    if (draftWarning) {
      persistGeneration(userId, { persistenceWarning: draftWarning });
    }
  } catch (error) {
    await new Promise((resolve) => globalThis.setTimeout(resolve, FAILURE_SETTLE_DELAY_MS));
    if (pageIsUnloading) return;
    const state = getLearningPlanGeneration(userId);
    if (state.planId) {
      try {
        const plan = await findPlan(state.planId);
        if (plan && plan.status !== "active") {
          await base44.entities.LearningPlan.update(plan.id, { status: "generation_failed" });
        }
      } catch (statusError) {
        console.error("Could not mark the interrupted plan as failed.", statusError);
      }
    }
    persistGeneration(userId, {
      status: "failed",
      error: errorMessage(error, state.currentStage),
    });
  }
}

function withBrowserLock(name, operation) {
  const lockManager = typeof navigator !== "undefined" ? navigator.locks : null;
  if (!lockManager?.request) return Promise.resolve().then(operation);
  return lockManager.request(name, operation);
}

function refreshGenerationFromStorage(userId) {
  const stored = readStoredJson(generationStorageKey(userId));
  if (!stored) return;
  stateCache.set(userId, normalizeGenerationState(userId, stored));
  emit(userId);
}

function executeWithGenerationLock(userId, prepare) {
  return withBrowserLock(`${GENERATION_LOCK_PREFIX}${userId}`, async () => {
    refreshGenerationFromStorage(userId);
    const prepared = await prepare();
    if (!prepared && getLearningPlanGeneration(userId).status !== "running") return;
    return executeGeneration(userId);
  });
}

function runGeneration(userId, prepare) {
  const active = inFlight.get(userId);
  if (active) return active;
  const operation = executeWithGenerationLock(userId, prepare).finally(() => {
    if (inFlight.get(userId) === operation) inFlight.delete(userId);
  });
  inFlight.set(userId, operation);
  return operation;
}

export function getLearningPlanGeneration(userId) {
  if (!userId) return emptyGenerationState(null);
  if (!stateCache.has(userId)) {
    stateCache.set(
      userId,
      normalizeGenerationState(userId, readStoredJson(generationStorageKey(userId))),
    );
  }
  return stateCache.get(userId);
}

export function subscribeToLearningPlanGeneration(userId, listener) {
  if (!userId) return () => {};
  const userListeners = listeners.get(userId) || new Set();
  userListeners.add(listener);
  listeners.set(userId, userListeners);
  return () => {
    userListeners.delete(listener);
    if (!userListeners.size) listeners.delete(userId);
  };
}

export function startLearningPlanGeneration(
  userId,
  formData,
  changedFields = Object.keys(formData || {}),
) {
  if (!userId) throw new Error("Authentication is required to generate a learning plan.");
  const active = inFlight.get(userId);
  if (active) return active;
  const expectedState = getLearningPlanGeneration(userId);
  return runGeneration(userId, async () => {
    const current = getLearningPlanGeneration(userId);
    if (
      current.status !== expectedState.status ||
      current.updatedAt !== expectedState.updatedAt
    ) {
      return false;
    }
    return withBrowserLock(`${DRAFT_LOCK_PREFIX}${userId}`, () => {
      const mergedFormData = mergeDraftForm(userId, formData, changedFields);
      const formIssues = setupFormIssues(mergedFormData);
      if (formIssues.length) {
        throw new Error(`Review your setup details: ${formIssues.join(" ")}`);
      }
      persistGeneration(userId, {
        ...emptyGenerationState(userId),
        status: "running",
        currentStage: "logic",
        progress: STAGES.logic.progress,
        statusLabel: STAGES.logic.label,
        formData: mergedFormData,
        planId: crypto.randomUUID(),
        startedAt: new Date().toISOString(),
      });
      return true;
    });
  });
}

export function resumeLearningPlanGeneration(userId) {
  const state = getLearningPlanGeneration(userId);
  if (!state.formData) {
    throw new Error("No saved learning plan generation can be resumed.");
  }
  if (state.status === "completed") return Promise.resolve();
  const requestedStatus = state.status;
  const requestedUpdatedAt = state.updatedAt;
  return runGeneration(userId, () => {
    const current = getLearningPlanGeneration(userId);
    if (
      current.status !== requestedStatus ||
      current.updatedAt !== requestedUpdatedAt ||
      current.status === "completed"
    ) {
      return false;
    }
    persistGeneration(userId, { status: "running", error: null });
    return true;
  });
}

export async function resetLearningPlanGeneration(userId) {
  const expectedState = getLearningPlanGeneration(userId);
  if (inFlight.has(userId) || getLearningPlanGeneration(userId).status === "running") {
    throw new Error("Wait for the current generation step to finish before starting over.");
  }
  return withBrowserLock(`${GENERATION_LOCK_PREFIX}${userId}`, () => {
    refreshGenerationFromStorage(userId);
    const current = getLearningPlanGeneration(userId);
    if (current.status === "running") {
      throw new Error("Wait for the current generation step to finish before starting over.");
    }
    if (
      current.status !== expectedState.status ||
      current.updatedAt !== expectedState.updatedAt
    ) {
      return false;
    }
    persistGeneration(userId, emptyGenerationState(userId));
    return true;
  });
}

export function getSetupDraft(userId) {
  if (!userId) return null;
  const draft = readStoredJson(draftStorageKey(userId));
  if (!draft || draft.version !== 1 || typeof draft.form !== "object") return null;
  return draft;
}

export function saveSetupDraft(userId, {
  form,
  step,
  changedFields = Object.keys(form || {}),
  stepChanged = true,
}) {
  if (!userId) throw new Error("Authentication is required to save a learning plan draft.");
  return withBrowserLock(`${DRAFT_LOCK_PREFIX}${userId}`, () => {
    const generation = readStoredJson(generationStorageKey(userId));
    if (generation?.status === "running" || generation?.status === "completed") {
      return null;
    }
    const nextForm = mergeDraftForm(userId, form, changedFields);
    const existing = getSetupDraft(userId);
    return writeStoredJson(draftStorageKey(userId), {
      version: 1,
      form: nextForm,
      step: !existing || stepChanged ? step : existing.step,
      updatedAt: new Date().toISOString(),
    });
  });
}

export function clearSetupDraft(userId) {
  return withBrowserLock(
    `${DRAFT_LOCK_PREFIX}${userId}`,
    () => removeStoredValue(draftStorageKey(userId)),
  );
}

export function subscribeToSetupDraft(userId, listener) {
  if (!userId || typeof window === "undefined") return () => {};
  const handleStorage = (event) => {
    if (event.key === draftStorageKey(userId)) listener();
  };
  window.addEventListener("storage", handleStorage);
  return () => window.removeEventListener("storage", handleStorage);
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", () => {
    pageIsUnloading = true;
  });
  window.addEventListener("pagehide", () => {
    pageIsUnloading = true;
  });
  window.addEventListener("pageshow", () => {
    pageIsUnloading = false;
  });
  window.addEventListener("storage", (event) => {
    if (!event.key?.startsWith(GENERATION_STORAGE_PREFIX)) return;
    const userId = event.key.slice(GENERATION_STORAGE_PREFIX.length);
    stateCache.delete(userId);
    emit(userId);
  });
}
