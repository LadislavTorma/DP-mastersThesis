import { useState } from "react";

import type { SegmentationTask, SegmentationTestDefinition } from "./segmentationConfig";
import type { SegmentationReferenceEntry } from "./segmentationStorage";
import {
  loadSegmentationReferencesFromCache,
  saveSegmentationReference,
} from "./segmentationStorage";
import type { SegmentationStats } from "./segmentationUtils";

export type StepStatus = "todo" | "inProgress" | "submitted";

export type StepResult = {
  status: StepStatus;
  tries: number;
  passed?: boolean;
  message?: string;
  voxelCount?: number;
  centroidDiffMm?: number | null;
  volumeDiffPct?: number | null;
};

export type SegmentationCandidate = {
  voxelCount: number;
  centroidMm: [number, number, number] | null;
};

type ReferenceMap = Record<string, Record<string, SegmentationReferenceEntry>>;

const distanceMm = (a?: number[] | null, b?: number[] | null) => {
  if (!a || !b || a.length < 3 || b.length < 3) return null;
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
};

export function useSegmentationSession(params: {
  test: SegmentationTestDefinition;
  activeCaseId: string;
  activeTaskId: string;
  activeTask: SegmentationTask;
  author: boolean;
  stepKey: string;
  setResults: React.Dispatch<React.SetStateAction<Record<string, StepResult>>>;
  setRefs: React.Dispatch<React.SetStateAction<ReferenceMap>>;
  onError: (msg: string | null) => void;
  onOpenResult: () => void;
  getSegmentationStats: () => SegmentationStats | null;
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
    getSegmentationStats,
  } = params;

  const [candidate, setCandidate] = useState<SegmentationCandidate | null>(null);
  const [submittedCandidate, setSubmittedCandidate] = useState<SegmentationCandidate | null>(null);

  const captureCandidate = (): SegmentationCandidate | null => {
    const stats = getSegmentationStats();
    if (!stats) return null;
    return {
      voxelCount: stats.voxelCount,
      centroidMm: stats.centroidMm ?? null,
    };
  };

  const saveRef = async (acceptedDeviation?: {
    acceptedVolumeTolerancePct?: number;
    acceptedCentroidToleranceMm?: number;
  }) => {
    const captured = candidate ?? captureCandidate();
    if (!captured || captured.voxelCount === 0) {
      onError("Create a segmentation first, then save reference.");
      return;
    }

    try {
      await saveSegmentationReference(test.testId, activeCaseId, activeTaskId, {
        voxelCount: captured.voxelCount,
        centroidMm: captured.centroidMm ?? null,
        acceptedVolumeTolerancePct:
          typeof acceptedDeviation?.acceptedVolumeTolerancePct === "number"
            ? acceptedDeviation.acceptedVolumeTolerancePct
            : activeTask.volumeTolerancePct,
        acceptedCentroidToleranceMm:
          typeof acceptedDeviation?.acceptedCentroidToleranceMm === "number"
            ? acceptedDeviation.acceptedCentroidToleranceMm
            : activeTask.centroidToleranceMm,
      });
      setRefs(loadSegmentationReferencesFromCache(test.testId));
      setCandidate(captured);
      onError(null);
    } catch (error) {
      setRefs(loadSegmentationReferencesFromCache(test.testId));
      onError(error instanceof Error ? error.message : "Failed to save reference.");
    }
  };

  const submit = () => {
    const captured = candidate ?? captureCandidate();
    if (!captured || captured.voxelCount === 0) {
      onError("Create a segmentation first, then submit.");
      return;
    }

    const latestRefs = loadSegmentationReferencesFromCache(test.testId);
    const ref = latestRefs?.[activeCaseId]?.[activeTaskId];

    if (!ref && !author) {
      setResults((prev) => {
        const prevStep = prev[stepKey] ?? { status: "todo", tries: 0 };
        return {
          ...prev,
          [stepKey]: {
            status: "submitted",
            tries: (prevStep.tries ?? 0) + 1,
            passed: false,
            message: "Reference is missing. Open ?author=1 and save a reference.",
          },
        };
      });
      onError(null);
      onOpenResult();
      return;
    }

    let passed = true;
    let message = "OK";

    let volumeDiffPct: number | null = null;
    let centroidDiffMm: number | null = null;

    if (ref) {
      const volumeTolerancePct =
        typeof ref.acceptedVolumeTolerancePct === "number"
          ? ref.acceptedVolumeTolerancePct
          : activeTask.volumeTolerancePct;
      const centroidToleranceMm =
        typeof ref.acceptedCentroidToleranceMm === "number"
          ? ref.acceptedCentroidToleranceMm
          : activeTask.centroidToleranceMm;

      if (ref.voxelCount > 0) {
        volumeDiffPct = (Math.abs(ref.voxelCount - captured.voxelCount) / ref.voxelCount) * 100;
        if (volumeDiffPct > volumeTolerancePct) {
          passed = false;
          message = "Segmentation volume is outside tolerance.";
        }
      }

      centroidDiffMm = distanceMm(ref.centroidMm, captured.centroidMm);
      if (centroidDiffMm !== null && centroidDiffMm > centroidToleranceMm) {
        passed = false;
        message = "Segmentation centroid is outside tolerance.";
      }
    }

    setSubmittedCandidate(captured);
    setResults((prev) => {
      const prevStep = prev[stepKey] ?? { status: "todo", tries: 0 };
      return {
        ...prev,
        [stepKey]: {
          status: "submitted",
          tries: (prevStep.tries ?? 0) + 1,
          passed,
          message,
          voxelCount: captured.voxelCount,
          centroidDiffMm,
          volumeDiffPct,
        },
      };
    });

    onError(null);
    onOpenResult();
  };

  return {
    candidate,
    submittedCandidate,
    saveRef,
    submit,
    setCandidate,
    setSubmittedCandidate,
  };
}
