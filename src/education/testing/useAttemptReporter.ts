import { useEffect, useMemo, useRef, useState } from "react";
import { apiRequest } from "../../api/http";
import { useAuth } from "../../auth/AuthContext";

type StepLike = {
  status: "todo" | "inProgress" | "submitted";
  tries: number;
  passed?: boolean;
  message?: string;
};

type UseAttemptReporterParams = {
  testId: string;
  stepKey: string;
  activeCaseId: string;
  activeTaskId: string;
  stepResult: StepLike;
  results: Record<string, StepLike>;
};

export function useAttemptReporter({
  testId,
  stepKey,
  activeCaseId,
  activeTaskId,
  stepResult,
  results,
}: UseAttemptReporterParams) {
  const { token, role } = useAuth();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const lastReportedRef = useRef<string | null>(null);

  const stats = useMemo(() => {
    const all = Object.values(results);
    const submitted = all.filter((item) => item.status === "submitted");
    const passedCount = submitted.filter((item) => item.passed).length;
    const totalTasks = Object.keys(results).length;
    const scorePercent = totalTasks ? (passedCount / totalTasks) * 100 : 0;

    return {
      passedCount,
      totalTasks,
      scorePercent,
    };
  }, [results]);

  useEffect(() => {
    if (!token || role !== "STUDENT") return;
    if (stepResult.status !== "submitted") return;

    const reportKey = `${stepKey}:${stepResult.tries}`;
    if (lastReportedRef.current === reportKey) return;

    const controller = new AbortController();

    const run = async () => {
      try {
        setIsSubmitting(true);
        setSubmitError(null);

        await apiRequest(`/tests/${testId}/attempts`, {
          method: "POST",
          token,
          signal: controller.signal,
          body: {
            scorePercent: Number(stats.scorePercent.toFixed(2)),
            passedCount: stats.passedCount,
            totalTasks: stats.totalTasks,
            finishedAt: new Date().toISOString(),
            summary: {
              stepKey,
              caseId: activeCaseId,
              taskId: activeTaskId,
              passed: stepResult.passed ?? false,
              message: stepResult.message,
            },
          },
        });

        lastReportedRef.current = reportKey;
      } catch (err) {
        if (controller.signal.aborted) return;
        setSubmitError(err instanceof Error ? err.message : "Failed to save the attempt");
      } finally {
        if (!controller.signal.aborted) {
          setIsSubmitting(false);
        }
      }
    };

    void run();

    return () => controller.abort();
  }, [
    token,
    role,
    stepResult.status,
    stepResult.tries,
    stepResult.passed,
    stepResult.message,
    stepKey,
    activeCaseId,
    activeTaskId,
    stats.scorePercent,
    stats.passedCount,
    stats.totalTasks,
    testId,
  ]);

  return { isSubmitting, submitError };
}
