import { base44 } from "@/api/base44Client";

export const ACTIVE_PLANS_QUERY_KEY = ["learning-plans", "active"];

function createdAt(plan) {
  return plan.created_date || plan.created_at || "";
}

export function selectActivePlan(plans = []) {
  return [...plans]
    .filter((plan) => plan.status === "active")
    .sort((a, b) =>
      createdAt(b).localeCompare(createdAt(a)) || String(b.id).localeCompare(String(a.id)))[0] || null;
}

export async function fetchActivePlans(limit = 1000) {
  const plans = await base44.entities.LearningPlan.filter(
    { status: "active" },
    "-created_date",
    limit,
  );
  return [...plans].sort((a, b) => createdAt(b).localeCompare(createdAt(a)));
}

export async function fetchActivePlan() {
  return selectActivePlan(await fetchActivePlans());
}

export async function activateProvisionedPlan(planId) {
  return base44.operations.activateLearningPlan(planId);
}
