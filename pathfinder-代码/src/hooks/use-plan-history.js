import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";

export function usePlanProgress(planId) {
  return useQuery({
    queryKey: ["records", planId],
    queryFn: () => base44.operations.planProgress(planId),
    enabled: Boolean(planId),
  });
}

export function usePlanMistakes(planId, details = false) {
  return useQuery({
    queryKey: ["errors", planId, details ? "full" : "summary"],
    queryFn: () => base44.operations.planMistakes(planId, details),
    enabled: Boolean(planId),
  });
}
