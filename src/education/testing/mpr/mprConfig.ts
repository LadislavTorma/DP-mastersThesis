import type { TestConfig, TestCase } from "../core/types";
import type { OrientationRequirement } from "../../measuringTest/measuringTestConfig";

export type MprTask = {
  taskId: string;
  title: string;
  hint: string;
  requiredOrientation: OrientationRequirement;
  mprOriginToleranceMm: number;
  mprNormalToleranceDeg: number;
};

export type MprCase = TestCase<MprTask>;

export type MprTestDefinition = {
  testId: string;
  title: string;
  description: string;
  cases: MprCase[];
};

export const MPR_TEST: MprTestDefinition = {
  testId: "mpr_exam_1",
  title: "MPR lines test",
  description: "3 tasks, 3 dataset ZIP files. Only MPR planes are evaluated.",
  cases: [
    {
      caseId: "step-1",
      title: "Step 1",
      assetPath: "/education/segmentation/step1.zip",
      tasks: [
        {
          taskId: "t1",
          title: "Set MPR planes (Step 1)",
          hint: "Set the coronal plane so it passes through the center of the spine. Please check all planes to make sure it is correct.",
          requiredOrientation: "ANY",
          mprOriginToleranceMm: 1,
          mprNormalToleranceDeg: 1,
        },
      ],
    },
    {
      caseId: "step-2",
      title: "Step 2",
      assetPath: "/education/segmentation/step2.zip",
      tasks: [
        {
          taskId: "t2",
          title: "Set MPR planes (Step 2)",
          hint: "Set the MPR axes so they are going throught the sternum.",
          requiredOrientation: "ANY",
          mprOriginToleranceMm: 1,
          mprNormalToleranceDeg: 1,
        },
      ],
    },
    {
      caseId: "step-3",
      title: "Step 3",
      assetPath: "/education/segmentation/step3.zip",
      tasks: [
        {
          taskId: "t3",
          title: "Set MPR planes (Step 3)",
          hint: "Fine-tune the MPR planes so they align with the reference.",
          requiredOrientation: "ANY",
          mprOriginToleranceMm: 1,
          mprNormalToleranceDeg: 1,
        },
      ],
    },
  ],
};

export const MPR_TEST_CONFIG: TestConfig<MprCase> = {
  testKey: MPR_TEST.testId,
  title: MPR_TEST.title,
  description: MPR_TEST.description,
  cases: MPR_TEST.cases as unknown as MprCase[],
};
