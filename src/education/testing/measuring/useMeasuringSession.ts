import { useState } from "react";

import type { MeasuringTask } from "./measuringConfig";
import type { MeasurementCandidate } from "./measuringCandidate";
import type { MeasuringTestDefinition } from "../../measuringTest/measuringTestConfig";
import type { ReferenceMap } from "../../measuringTest/measuringTestStorage";
import { evaluateMeasuringCandidate } from "./measuringEvaluation";
import { loadReferences, saveReference } from "../../measuringTest/measuringTestStorage";

export type StepStatus = "todo" | "inProgress" | "submitted";

export type StepResult = {
  status: StepStatus;
  tries: number;
  measured?: number;
  unit?: string;
  passed?: boolean;
  message?: string;
};

type MprPlane = { viewportId: string; origin: number[] | null; normal: number[] | null };

export function useMeasuringSession(params: {
  test: MeasuringTestDefinition;
  activeCaseId: string;
  activeTaskId: string;
  activeTask: MeasuringTask;
  author: boolean;
  stepKey: string;
  setResults: React.Dispatch<React.SetStateAction<Record<string, StepResult>>>;
  setRefs: React.Dispatch<React.SetStateAction<ReferenceMap>>;
  onError: (msg: string | null) => void;
  onOpenResult: () => void;
  getMprPlanes: () => MprPlane[] | undefined;
}) {
  const {
    test,
    activeCaseId,
    activeTaskId,
    activeTask,
    author,
    stepKey,
    setResults,
    setRefs,
    onError,
    onOpenResult,
    getMprPlanes,
  } = params;

  const [candidate, setCandidate] = useState<MeasurementCandidate | null>(null);
  const [submittedCandidate, setSubmittedCandidate] = useState<MeasurementCandidate | null>(null);
  const [hasAnnotations, setHasAnnotations] = useState(false);

  const saveRef = (acceptedDeviation?: {
    acceptedTolerance?: number;
    acceptedLocationToleranceMm?: number;
  }) => {
    if (!candidate) {
      onError("Create a measurement before saving a reference.");
      return;
    }

    const mprPlanes = getMprPlanes();

    saveReference(test, activeCaseId, activeTaskId, {
      toolKey: candidate.toolKey,
      value: candidate.value,
      unit: candidate.unit,
      acceptedTolerance:
        typeof acceptedDeviation?.acceptedTolerance === "number"
          ? acceptedDeviation.acceptedTolerance
          : activeTask.tolerance,
      acceptedLocationToleranceMm:
        typeof acceptedDeviation?.acceptedLocationToleranceMm === "number"
          ? acceptedDeviation.acceptedLocationToleranceMm
          : activeTask.locationToleranceMm,
      pointsWorld: candidate.pointsWorld,
      viewportOrientation: candidate.viewportOrientation,
      viewportId: candidate.viewportId,
      mprPlanes,
    });
    setRefs(loadReferences(test));
    onError(null);
  };

  const submit = () => {
    if (!candidate) {
      onError("Create a measurement before submitting.");
      return;
    }

    const latestRefs = loadReferences(test);
    const ref = latestRefs?.[activeCaseId]?.[activeTaskId];

    const { passed, message } = evaluateMeasuringCandidate({
      candidate,
      task: activeTask,
      reference: ref as any,
      authorMode: author,
    });

    const mprPlanes = getMprPlanes();
    setSubmittedCandidate({ ...(candidate as any), mprPlanes });

    setResults((prev) => {
      const prevStep = prev[stepKey] ?? { status: "todo", tries: 0 };
      return {
        ...prev,
        [stepKey]: {
          status: "submitted",
          tries: (prevStep.tries ?? 0) + 1,
          measured: candidate.value,
          unit: candidate.unit,
          passed,
          message,
        },
      };
    });

    onError(null);
    onOpenResult();
  };

  const onMeasurementChange = (c: MeasurementCandidate) => {
    setCandidate(c);
    setHasAnnotations(true);
    onError(null);
  };

  return {
    candidate,
    submittedCandidate,
    hasAnnotations,
    setCandidate,
    setSubmittedCandidate,
    setHasAnnotations,
    saveRef,
    submit,
    onMeasurementChange,
  };
}
