import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/AuthContext";
import { activePlanForUserQueryKey, fetchActivePlanForUser } from "@/lib/learning-plans";

export function useActivePlan() {
  const { user } = useAuth();
  const userId = user?.id;
  return useQuery({
    queryKey: activePlanForUserQueryKey(userId),
    queryFn: () => fetchActivePlanForUser(userId),
    enabled: Boolean(userId),
  });
}
