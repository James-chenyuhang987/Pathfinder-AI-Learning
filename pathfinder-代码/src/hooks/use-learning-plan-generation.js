import { useEffect, useState } from "react";
import {
  getLearningPlanGeneration,
  resumeLearningPlanGeneration,
  subscribeToLearningPlanGeneration,
} from "@/lib/learning-plan-generation";

export function useLearningPlanGeneration(userId) {
  const [generation, setGeneration] = useState(() => getLearningPlanGeneration(userId));

  useEffect(() => {
    const unsubscribe = subscribeToLearningPlanGeneration(userId, setGeneration);
    setGeneration(getLearningPlanGeneration(userId));
    return unsubscribe;
  }, [userId]);

  useEffect(() => {
    if (generation.userId === userId && generation.status === "running") {
      void resumeLearningPlanGeneration(userId).catch((error) => {
        console.error("Could not resume learning plan generation.", error);
      });
    }
  }, [generation.status, generation.userId, userId]);

  return generation;
}
