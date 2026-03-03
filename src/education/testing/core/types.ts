export type TestMode = "student" | "author";

export type StepStatus = "todo" | "inProgress" | "submitted";

export type SubmissionEntry = {
  status: StepStatus;
  tries: number;
  measured?: number;
  unit?: string;
  passed?: boolean;
  message?: string;
};

export type ReferenceEntry = {
  toolKey: string;
  value: number;
  unit: string;
  acceptedTolerance?: number;
  acceptedLocationToleranceMm?: number;
  pointsWorld?: number[][];
  viewportOrientation?: "AXIAL" | "SAGITTAL" | "CORONAL" | "UNKNOWN";
  viewportId?: string;
  mprPlanes?: {
    viewportId: string;
    origin: number[] | null;
    normal: number[] | null;
  }[];
};

export type TestTask = {
  taskId: string;
  title: string;
  hint: string;
};

export type TestCase<TTask extends TestTask = TestTask> = {
  caseId: string;
  title: string;
  assetPath: string;
  tasks: TTask[];
};

export type TestConfig<TCase extends TestCase = TestCase> = {
  testKey: string;
  title: string;
  description?: string;
  cases: TCase[];
};
