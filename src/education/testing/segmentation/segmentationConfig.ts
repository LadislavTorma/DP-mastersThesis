import type { TestConfig, TestCase } from "../core/types";

export type SegmentationTask = {
  taskId: string;
  title: string;
  hint: string;
  requiredToolKey: string;
  volumeTolerancePct: number;
  centroidToleranceMm: number;
};

export type SegmentationCase = TestCase<SegmentationTask>;

export type SegmentationTestDefinition = {
  testId: string;
  title: string;
  description: string;
  cases: SegmentationCase[];
};

export const SEGMENTATION_TEST: SegmentationTestDefinition = {
  testId: "segmentation_exam_1",
  title: "Segmentation test",
  description: "3 ulohy, 3 dataset ZIPy. Hodnoti sa cista segmentacia.",
  cases: [
    {
      caseId: "step-1",
      title: "Step 1",
      assetPath: "/education/segmentation/step1.zip",
      tasks: [
        {
          taskId: "s1",
          title: "Segmentuj oblast (Step 1)",
          hint: "Pouzi Brush/Eraser a vytvor segmentaciu v pozadovanej oblasti.",
          requiredToolKey: "SphereBrush",
          volumeTolerancePct: 15,
          centroidToleranceMm: 5,
        },
      ],
    },
    {
      caseId: "step-2",
      title: "Step 2",
      assetPath: "/education/segmentation/step2.zip",
      tasks: [
        {
          taskId: "s2",
          title: "Segmentuj oblast (Step 2)",
          hint: "Uprav segmentaciu tak, aby pokryvala spravnu strukturu.",
          requiredToolKey: "SphereBrush",
          volumeTolerancePct: 15,
          centroidToleranceMm: 5,
        },
      ],
    },
    {
      caseId: "step-3",
      title: "Step 3",
      assetPath: "/education/segmentation/step3.zip",
      tasks: [
        {
          taskId: "s3",
          title: "Segmentuj oblast (Step 3)",
          hint: "Dokonci segmentaciu a porovnaj s referenciou.",
          requiredToolKey: "SphereBrush",
          volumeTolerancePct: 15,
          centroidToleranceMm: 5,
        },
      ],
    },
  ],
};

export const SEGMENTATION_TEST_CONFIG: TestConfig<SegmentationCase> = {
  testKey: SEGMENTATION_TEST.testId,
  title: SEGMENTATION_TEST.title,
  description: SEGMENTATION_TEST.description,
  cases: SEGMENTATION_TEST.cases as unknown as SegmentationCase[],
};
