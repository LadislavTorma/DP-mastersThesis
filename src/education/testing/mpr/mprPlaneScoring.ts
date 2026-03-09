export type Vec3 = [number, number, number];

export type PlanePose = {
	p: Vec3;
	n: Vec3;
};

export type PlaneScoreResult = {
	score: number;
	angleErrDeg: number;
	shiftErrMm: number;
	sAngle: number;
	sShift: number;
};

export type PlaneTolerances = {
	tolAngleDeg: number;
	tolShiftMm: number;
	wAngle?: number;
	wShift?: number;
};

function isFiniteNumber(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value);
}

function toVec3(value: unknown, fieldName: string): Vec3 {
	if (Array.isArray(value) && value.length >= 3) {
		const x = Number(value[0]);
		const y = Number(value[1]);
		const z = Number(value[2]);
		if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
			return [x, y, z];
		}
	}

	if (value && typeof value === "object") {
		const maybe = value as { x?: unknown; y?: unknown; z?: unknown };
		const x = Number(maybe.x);
		const y = Number(maybe.y);
		const z = Number(maybe.z);
		if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
			return [x, y, z];
		}
	}

	throw new Error(`Invalid ${fieldName} vector.`);
}

export function dot(a: Vec3, b: Vec3): number {
	return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function sub(a: Vec3, b: Vec3): Vec3 {
	return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function norm(a: Vec3): number {
	return Math.sqrt(dot(a, a));
}

export function normalize(a: Vec3): Vec3 {
	const len = norm(a);
	if (!Number.isFinite(len) || len <= 0) {
		throw new Error("Cannot normalize zero-length vector.");
	}

	return [a[0] / len, a[1] / len, a[2] / len];
}

export function clamp(x: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, x));
}

function normalizeWeights(wAngle?: number, wShift?: number): { wAngle: number; wShift: number } {
	const rawAngle = isFiniteNumber(wAngle) ? Math.max(0, wAngle) : 0.7;
	const rawShift = isFiniteNumber(wShift) ? Math.max(0, wShift) : 0.3;
	const sum = rawAngle + rawShift;

	if (sum <= 0) {
		return { wAngle: 0.7, wShift: 0.3 };
	}

	return {
		wAngle: rawAngle / sum,
		wShift: rawShift / sum,
	};
}

export function scorePlanePose(
	ref: PlanePose,
	user: PlanePose,
	tol: PlaneTolerances
): PlaneScoreResult {
	if (!isFiniteNumber(tol?.tolAngleDeg) || tol.tolAngleDeg <= 0) {
		throw new Error("tolAngleDeg must be a positive number.");
	}
	if (!isFiniteNumber(tol?.tolShiftMm) || tol.tolShiftMm <= 0) {
		throw new Error("tolShiftMm must be a positive number.");
	}

	const nRef = normalize(ref.n);
	const nUser = normalize(user.n);
	const pRef = ref.p;
	const pUser = user.p;

	const dotAbs = clamp(Math.abs(dot(nRef, nUser)), 0, 1);
	const angleErr = Math.acos(dotAbs);
	const angleErrDeg = (angleErr * 180) / Math.PI;

	const delta = sub(pUser, pRef);
	const shiftErrMm = Math.abs(dot(delta, nRef));

	const sAngle = clamp(1 - angleErrDeg / tol.tolAngleDeg, 0, 1);
	const sShift = clamp(1 - shiftErrMm / tol.tolShiftMm, 0, 1);

	const { wAngle, wShift } = normalizeWeights(tol.wAngle, tol.wShift);
	const baseScore = clamp(100 * (wAngle * sAngle + wShift * sShift), 0, 100);
	const withinTolerance = angleErrDeg <= tol.tolAngleDeg && shiftErrMm <= tol.tolShiftMm;
	const weightedErr = clamp(
		wAngle * (angleErrDeg / tol.tolAngleDeg) +
			wShift * (shiftErrMm / tol.tolShiftMm),
		0,
		1
	);
	const score = withinTolerance
		? clamp(95 + 5 * (1 - Math.sqrt(weightedErr)), 95, 100)
		: baseScore;

	return {
		score,
		angleErrDeg,
		shiftErrMm,
		sAngle,
		sShift,
	};
}

export function getPlanePoseFromViewport(viewport: any): PlanePose {
	const camera = viewport?.getCamera?.();
	if (!camera) {
		throw new Error("Viewport camera is not available.");
	}

	const p = toVec3(camera.focalPoint, "camera.focalPoint");
	const n = normalize(toVec3(camera.viewPlaneNormal, "camera.viewPlaneNormal"));

	return { p, n };
}

/*
Minimal integration example
===========================

1) Capture and store reference pose in the existing reference JSON format

import { getPlanePoseFromViewport } from "./mprPlaneScoring";

const viewport = renderingEngine.getViewport(activeViewportId);
const refPose = getPlanePoseFromViewport(viewport);

saveMprReference(testId, caseId, taskId, {
	viewportId: activeViewportId,
	viewportOrientation: "AXIAL",
	mprPlanes: [
		{
			viewportId: activeViewportId,
			origin: refPose.p,
			normal: refPose.n,
		},
	],
});

2) Capture user pose on submit and score against the reference

import { getPlanePoseFromViewport, scorePlanePose } from "./mprPlaneScoring";

const refPose = {
	p: refEntry.mprPlanes?.[0]?.origin as [number, number, number],
	n: refEntry.mprPlanes?.[0]?.normal as [number, number, number],
};

const userPose = getPlanePoseFromViewport(renderingEngine.getViewport(activeViewportId));

const planeResult = scorePlanePose(refPose, userPose, {
	tolAngleDeg: 5,
	tolShiftMm: 5,
	wAngle: 0.7,
	wShift: 0.3,
});

const summaryJson = {
	mpr: {
		angleErrDeg: planeResult.angleErrDeg,
		shiftErrMm: planeResult.shiftErrMm,
		scorePlane: planeResult.score,
	},
};

3) Invalid normals

try {
	const pose = getPlanePoseFromViewport(viewport);
	const result = scorePlanePose(refPose, pose, { tolAngleDeg: 5, tolShiftMm: 5 });
} catch (error) {
	// Zero-length normal or malformed camera data.
	// You can treat this as score 0 in submit handling if preferred.
}
*/
