import { base44 } from "@/api/base44Client";

export const activePlanForUserQueryKey = (userId) => [
  "learning-plans", "active", "owner",
  userId,
];

function createdAt(plan) {
  return plan.created_date || plan.created_at || "";
}

export function selectActivePlan(plans = []) {
  return [...plans]
    .filter((plan) => plan.status === "active")
    .sort((a, b) =>
      createdAt(b).localeCompare(createdAt(a)) || String(b.id).localeCompare(String(a.id)))[0] || null;
}

export async function fetchActivePlanForUser(userId) {
  if (!userId) return null;
  const plans = await base44.entities.LearningPlan.filter(
    { owner_id: userId, status: "active" },
    "-created_date",
    100,
  );
  return selectActivePlan(plans);
}

export async function activateProvisionedPlan(planId) {
  return base44.operations.activateLearningPlan(planId);
}
