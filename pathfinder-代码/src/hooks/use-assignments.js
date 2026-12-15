import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";

export const assignmentKey = (user) => ["class-assignments", user.id, user.app_role, user.joined_class_code];

export function useAssignments() {
  const { user } = useAuth();
  return useQuery({
    queryKey: assignmentKey(user),
    queryFn: ({ signal }) => base44.operations.listAssignments(signal),
    enabled: Boolean(user.joined_class_code || user.app_role === "teacher"),
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
  });
}
