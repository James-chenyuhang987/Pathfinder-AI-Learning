import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";

export const mistakeReviewKey = (userId) => ["mistake-review", userId];

export function useMistakeReview(questionLimit = 0) {
  const { user } = useAuth();
  return useQuery({
    queryKey: [...mistakeReviewKey(user?.id), questionLimit],
    queryFn: ({ signal }) => base44.operations.getMistakeReviewQueue(questionLimit, signal),
    enabled: Boolean(user?.id),
    refetchOnWindowFocus: true,
    // A dashboard left open overnight must advance with the server's UTC day.
    refetchInterval: () => 86_400_000 - (Date.now() % 86_400_000) + 1000,
  });
}
