import { useState } from "react";

import type { MeasuringTask } from "./measuringConfig";
import type { MeasurementCandidate } from "./measuringCandidate";
import type { MeasuringTestDefinition } from "../../measuringTest/measuringTestConfig";
import type { ReferenceMap } from "../../measuringTest/measuringTestStorage";
import { evaluateMeasuringCandidate } from "./measuringEvaluation";
import {
  loadReferencesFromCache,
  saveReference,
} from "../../measuringTest/measuringTestStorage";
import type { ViewportCameraState } from "./mpr";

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

export type MeasuringSubmittedCandidate = MeasurementCandidate & {
  mprPlanes?: MprPlane[];
  viewportCameras?: ViewportCameraState[];
};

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
  getViewportCameras?: () => ViewportCameraState[] | undefined;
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
    getViewportCameras,
  } = params;

  const [candidate, setCandidate] = useState<MeasurementCandidate | null>(null);
  const [submittedCandidate, setSubmittedCandidate] = useState<MeasuringSubmittedCandidate | null>(null);
  const [hasAnnotations, setHasAnnotations] = useState(false);

  const saveRef = async (acceptedDeviation?: {
    acceptedTolerance?: number;
    acceptedLocationToleranceMm?: number;
    referenceCompositeDataUrl?: string;
  }) => {
    if (!candidate) {
      onError("Create a measurement before saving a reference.");
      return;
    }

    const mprPlanes = getMprPlanes();

    try {
      await saveReference(test, activeCaseId, activeTaskId, {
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
        referenceCompositeDataUrl: acceptedDeviation?.referenceCompositeDataUrl,
        pointsWorld: candidate.pointsWorld,
        viewportOrientation: candidate.viewportOrientation,
        viewportId: candidate.viewportId,
        mprPlanes,
        viewportCameras: getViewportCameras?.(),
      });
      setRefs(loadReferencesFromCache(test));
      onError(null);
    } catch (error) {
      setRefs(loadReferencesFromCache(test));
      onError(error instanceof Error ? error.message : "Failed to save reference.");
    }
  };

  const submit = () => {
    if (!candidate) {
      onError("Create a measurement before submitting.");
      return;
    }

    const latestRefs = loadReferencesFromCache(test);
    const ref = latestRefs?.[activeCaseId]?.[activeTaskId];

    const { passed, message } = evaluateMeasuringCandidate({
      candidate,
      task: activeTask,
      reference: ref as any,
      authorMode: author,
    });

    const mprPlanes = getMprPlanes();
  const viewportCameras = getViewportCameras?.();
  setSubmittedCandidate({ ...(candidate as any), mprPlanes, viewportCameras });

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
