import type { TestConfig, TestCase } from "../core/types";

import {
  MEASURING_TEST,
  type MeasuringTestCase,
  type MeasuringTestTask,
} from "../../measuringTest/measuringTestConfig";

export type MeasuringTask = MeasuringTestTask;
export type MeasuringCase = TestCase<MeasuringTask> & MeasuringTestCase;

export const MEASURING_TEST_CONFIG: TestConfig<MeasuringCase> = {
  testKey: MEASURING_TEST.testId,
  title: MEASURING_TEST.title,
  description: MEASURING_TEST.description,
  cases: MEASURING_TEST.cases as unknown as MeasuringCase[],
};

export { MEASURING_TEST };
