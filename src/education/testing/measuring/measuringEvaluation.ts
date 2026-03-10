import type { MeasuringTask } from "./measuringConfig";
import type { ReferenceEntry } from "../core/types";
import { normalizeViewportOrientationFromId, pointsMatchWithinTolerance, type MeasurementCandidate } from "./measuringCandidate";

export type MeasuringChecks = {
  orientation?: { expected: MeasuringTask["requiredOrientation"]; actual: string; ok: boolean };
  value?: { measured: number; reference: number; diff: number; tolerance: number; ok: boolean };
  location?: { toleranceMm: number; ok: boolean };
};

export function evaluateMeasuringCandidate(params: {
  candidate: MeasurementCandidate;
  task: MeasuringTask;
  reference?: ReferenceEntry;
  authorMode: boolean;
}): { passed: boolean; message: string; checks: MeasuringChecks } {
  const { candidate, task, reference: ref, authorMode } = params;
  const valueTolerance =
    typeof ref?.acceptedTolerance === "number" ? ref.acceptedTolerance : task.tolerance;
  const locationToleranceMm =
    typeof ref?.acceptedLocationToleranceMm === "number"
      ? ref.acceptedLocationToleranceMm
      : task.locationToleranceMm;

  if (candidate.toolKey !== task.toolKey) {
    return {
      passed: false,
      message: `Use the ${task.toolKey} tool. You used ${candidate.toolKey}.`,
      checks: {},
    };
  }

  if (!ref && !authorMode) {
    return {
      passed: false,
      message: "Missing reference. Open the page with ?author=1 and save a reference, or import JSON.",
      checks: {},
    };
  }

  let passed = true;
  let msg = "OK";
  const checks: MeasuringChecks = {};

  if (task.requiredOrientation !== "ANY") {
    const actual = candidate.viewportOrientation ?? normalizeViewportOrientationFromId(candidate.viewportId);
    const ok = actual === task.requiredOrientation;
    checks.orientation = { expected: task.requiredOrientation, actual: actual ?? "UNKNOWN", ok };
    if (!ok) {
      passed = false;
      msg = `Wrong plane. Expected ${task.requiredOrientation}, but measured in ${actual}.`;
    }
  }

  if (passed && ref) {
    const diff = Math.abs(candidate.value - ref.value);
    const ok = diff <= valueTolerance;
    checks.value = {
      measured: candidate.value,
      reference: ref.value,
      diff,
      tolerance: valueTolerance,
      ok,
    };

    if (!ok) {
      passed = false;
      msg = `Outside tolerance. Difference ${diff.toFixed(2)} ${task.unit}, tolerance ${valueTolerance} ${task.unit}.`;
    }

    if (passed && locationToleranceMm && ref.pointsWorld && candidate.pointsWorld) {
      const locOk = pointsMatchWithinTolerance(candidate.pointsWorld, ref.pointsWorld, locationToleranceMm);
      checks.location = { toleranceMm: locationToleranceMm, ok: locOk };
      if (!locOk) {
        passed = false;
        msg = "The measurement is probably in a different location. Try clicking closer to the target.";
      }
    }
  }

  return { passed, message: msg, checks };
}
