export type OrientationRequirement = "ANY" | "AXIAL" | "SAGITTAL" | "CORONAL";

export type MeasuringValueKind = "lengthMm" | "angleDeg" | "meanHu";

export type MeasuringTestTask = {
  taskId: string;
  title: string;
  hint: string;
  toolKey: "Length" | "CobbAngle" | "EllipticalROI" | "RectangleROI" | "Probe" | "Bidirectional";
  valueKind: MeasuringValueKind;
  requiredOrientation: OrientationRequirement;
  tolerance: number;
  unit: "mm" | "deg" | "HU";
  locationToleranceMm?: number;
};

export type MeasuringTestCase = {
  caseId: string;
  title: string;
  assetPath: string;
  tasks: MeasuringTestTask[];
};

export type MeasuringTestDefinition = {
  testId: string;
  title: string;
  description: string;
  cases: MeasuringTestCase[];
};

/**
 * Measuring test používa tie isté 3 ZIPy ako Segmentation testing stránka.
 * Ulož ich sem:
 * public/education/segmentation/step1.zip
 * public/education/segmentation/step2.zip
 * public/education/segmentation/step3.zip
 */
export const MEASURING_TEST: MeasuringTestDefinition = {
  testId: "measuring_exam_1",
  title: "Measuring exam 1",
  description: "3 úlohy, 3 dataset ZIPy. Každá úloha vyžaduje konkrétny tool a vyhodnocuje sa podľa referencie.",
  cases: [
    {
      caseId: "step-1",
      title: "Step 1",
      assetPath: "/education/segmentation/step1.zip",
      tasks: [
        {
          taskId: "t1",
          title: "Zmeraj vzdialenosť medzi dvoma bodmi (Length)",
          hint: "Použi Length. Odmeraj priemer alebo dĺžku štruktúry, ktorú máš v zadanej scéne.",
          toolKey: "Length",
          valueKind: "lengthMm",
          requiredOrientation: "ANY",
          tolerance: 5,
          unit: "mm",
          locationToleranceMm: 15,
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
          title: "Zmeraj uhol (CobbAngle)",
          hint: "Použi CobbAngle. Sprav 2 čiary a odmeraj uhol medzi nimi.",
          toolKey: "CobbAngle",
          valueKind: "angleDeg",
          requiredOrientation: "ANY",
          tolerance: 5,
          unit: "deg",
          locationToleranceMm: 25,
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
          title: "Zmeraj priemernú HU hodnotu v ROI (EllipticalROI)",
          hint: "Použi EllipticalROI. Nakresli ROI do homogénnej oblasti a odčítaj mean HU.",
          toolKey: "EllipticalROI",
          valueKind: "meanHu",
          requiredOrientation: "ANY",
          tolerance: 15,
          unit: "HU",
        },
      ],
    },
  ],
};

// Developer debug print (range, tolerance, units)
(() => {
  try {
    console.groupCollapsed("[MEASURING_TEST] config overview");
    MEASURING_TEST.cases.forEach((c) => {
      c.tasks.forEach((t) => {
        const range =
          t.valueKind === "lengthMm"
            ? `${Math.max(0, -t.tolerance)}..${t.tolerance} mm`
            : t.valueKind === "angleDeg"
            ? `${-t.tolerance}..${t.tolerance} deg`
            : `${-t.tolerance}..${t.tolerance} HU`;

        console.log(
          `[${c.caseId}/${t.taskId}] tool=${t.toolKey} kind=${t.valueKind} orientation=${t.requiredOrientation} tol=${t.tolerance}${t.unit} locationTol=${t.locationToleranceMm ?? "n/a"} range=${range}`
        );
      });
    });
    console.groupEnd();
  } catch (e) {
    console.warn("[MEASURING_TEST] debug print failed", e);
  }
})();
