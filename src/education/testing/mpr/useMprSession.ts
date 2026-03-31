import { useState } from "react";

import type { MprTask, MprTestDefinition } from "./mprConfig";
import type { MprReferenceEntry } from "./mprStorage";
import {
  loadMprReferencesFromCache,
  saveMprReference,
} from "./mprStorage";
import { normalDiffDeg, originDiffMm } from "../measuring/mpr";

export type StepStatus = "todo" | "inProgress" | "submitted";

export type StepResult = {
  status: StepStatus;
  tries: number;
  passed?: boolean;
  message?: string;
};

export type MprCandidate = {
  viewportId?: string;
  viewportOrientation?: "AXIAL" | "SAGITTAL" | "CORONAL" | "UNKNOWN";
  mprPlanes?: {
    viewportId: string;
    origin: number[] | null;
    normal: number[] | null;
  }[];
  viewportCameras?: {
    viewportId: string;
    focalPoint: number[] | null;
    position: number[] | null;
    viewPlaneNormal: number[] | null;
    viewUp: number[] | null;
    parallelScale?: number | null;
  }[];
};

type MprPlane = { viewportId: string; origin: number[] | null; normal: number[] | null };

type MprRefMap = Record<string, Record<string, MprReferenceEntry>>;

const normalizeOrientationFromViewportId = (viewportId?: string): MprCandidate["viewportOrientation"] => {
  if (!viewportId) return "UNKNOWN";
  const id = viewportId.toLowerCase();
  if (id.includes("axial")) return "AXIAL";
  if (id.includes("sagittal")) return "SAGITTAL";
  if (id.includes("coronal")) return "CORONAL";
  return "UNKNOWN";
};

const toPlaneMap = (planes?: MprPlane[]) => {
  const map = new Map<string, { origin: number[] | null; normal: number[] | null }>();
  (planes ?? []).forEach((p) => map.set(p.viewportId, { origin: p.origin, normal: p.normal }));
  return map;
};

export function useMprSession(params: {
  test: MprTestDefinition;
  activeCaseId: string;
  activeTaskId: string;
  activeTask: MprTask;
  author: boolean;
  stepKey: string;
  setResults: React.Dispatch<React.SetStateAction<Record<string, StepResult>>>;
  setRefs: React.Dispatch<React.SetStateAction<MprRefMap>>;
  onError: (msg: string | null) => void;
  onOpenResult: () => void;
  getMprPlanes: () => MprPlane[] | undefined;
  getViewportCameras: () => MprCandidate["viewportCameras"] | undefined;
  getActiveViewportId: () => string | undefined;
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
    getActiveViewportId,
  } = params;

  const [candidate, setCandidate] = useState<MprCandidate | null>(null);
  const [submittedCandidate, setSubmittedCandidate] = useState<MprCandidate | null>(null);

  const captureCandidate = (): MprCandidate | null => {
    const mprPlanes = getMprPlanes();
    if (!mprPlanes || !mprPlanes.length) return null;
    const viewportId = getActiveViewportId();
    return {
      viewportId,
      viewportOrientation: normalizeOrientationFromViewportId(viewportId),
      mprPlanes,
      viewportCameras: getViewportCameras(),
    };
  };

  const saveRef = async (acceptedDeviation?: {
    mprOriginToleranceMm?: number;
    mprNormalToleranceDeg?: number;
    referenceCompositeDataUrl?: string;
  }) => {
    const captured = captureCandidate();
    if (!captured) {
      onError("Set the MPR planes before saving a reference.");
      return;
    }

    try {
      await saveMprReference(test.testId, activeCaseId, activeTaskId, {
        viewportId: captured.viewportId,
        viewportOrientation: captured.viewportOrientation,
        mprOriginToleranceMm:
          typeof acceptedDeviation?.mprOriginToleranceMm === "number"
            ? acceptedDeviation.mprOriginToleranceMm
            : activeTask.mprOriginToleranceMm,
        mprNormalToleranceDeg:
          typeof acceptedDeviation?.mprNormalToleranceDeg === "number"
            ? acceptedDeviation.mprNormalToleranceDeg
            : activeTask.mprNormalToleranceDeg,
        referenceCompositeDataUrl: acceptedDeviation?.referenceCompositeDataUrl,
        mprPlanes: captured.mprPlanes,
        viewportCameras: captured.viewportCameras,
      });
      setRefs(loadMprReferencesFromCache(test.testId));
      setCandidate(captured);
      onError(null);
    } catch (error) {
      setRefs(loadMprReferencesFromCache(test.testId));
      onError(error instanceof Error ? error.message : "Failed to save reference.");
    }
  };

  const submit = () => {
    const captured = captureCandidate();
    if (!captured) {
      onError("Set the MPR planes before submitting.");
      return;
    }

    const latestRefs = loadMprReferencesFromCache(test.testId);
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
            message: "Missing reference. Open ?author=1 and save a reference.",
          },
        };
      });
      onError(null);
      onOpenResult();
      return;
    }

    let passed = true;
    let message = "OK";

    if (ref?.mprPlanes && captured.mprPlanes) {
      const mprOriginTolMm =
        typeof ref.mprOriginToleranceMm === "number"
          ? ref.mprOriginToleranceMm
          : activeTask.mprOriginToleranceMm;
      const mprNormalTolDeg =
        typeof ref.mprNormalToleranceDeg === "number"
          ? ref.mprNormalToleranceDeg
          : activeTask.mprNormalToleranceDeg;

      const refMap = toPlaneMap(ref.mprPlanes as MprPlane[]);
      const candMap = toPlaneMap(captured.mprPlanes as MprPlane[]);

      for (const [vpId, r] of refMap.entries()) {
        const c = candMap.get(vpId);
        if (!c) {
          passed = false;
          message = `Missing MPR plane ${vpId}.`;
          break;
        }

        const originDiff = originDiffMm(r.origin, c.origin);
        const normalDiff = normalDiffDeg(r.normal, c.normal);

        if (originDiff !== null && originDiff > mprOriginTolMm) {
          passed = false;
          message = "MPR origin is outside the allowed tolerance.";
          break;
        }

        if (normalDiff !== null && normalDiff > mprNormalTolDeg) {
          passed = false;
          message = "MPR normal is outside the allowed tolerance.";
          break;
        }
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
