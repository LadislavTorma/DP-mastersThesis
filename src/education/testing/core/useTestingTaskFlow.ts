import { useCallback, useMemo, useRef, useState } from "react";

type CaseWithTasks<TTask extends { taskId: string }> = {
  caseId: string;
  tasks: readonly TTask[];
};

export function buildInitialResults<
  TCase extends CaseWithTasks<{ taskId: string }>,
  TResult
>(
  cases: readonly TCase[],
  createInitialValue: () => TResult
): Record<string, TResult> {
  const out: Record<string, TResult> = {};
  for (const c of cases) {
    for (const t of c.tasks) {
      out[`${c.caseId}:${t.taskId}`] = createInitialValue();
    }
  }
  return out;
}

export function useTestingTaskFlow<TCase extends CaseWithTasks<{ taskId: string }>>(
  cases: readonly TCase[],
  onBeforeStepChange: () => void
) {
  const [stepIndex, setStepIndex] = useState<number>(0);
  const pendingAutoLoadStepRef = useRef<number | null>(null);

  const activeCase = cases[stepIndex];
  const activeTask = activeCase.tasks[0] as TCase["tasks"][number];
  const stepKey = `${activeCase.caseId}:${activeTask.taskId}`;

  const requestStep = useCallback(
    (idx: number) => {
      if (idx < 0 || idx >= cases.length) return;
      onBeforeStepChange();
      pendingAutoLoadStepRef.current = idx;
      setStepIndex(idx);
    },
    [cases.length, onBeforeStepChange]
  );

  return useMemo(
    () => ({
      activeCase,
      activeTask,
      pendingAutoLoadStepRef,
      requestStep,
      stepIndex,
      stepKey,
    }),
    [activeCase, activeTask, requestStep, stepIndex, stepKey]
  );
}