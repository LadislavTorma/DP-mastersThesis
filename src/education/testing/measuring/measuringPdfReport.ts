import { jsPDF } from "jspdf";

const COLORS = {
  text: [31, 41, 55] as const,
  muted: [107, 114, 128] as const,
  border: [226, 232, 240] as const,
  panel: [248, 250, 252] as const,
  panelStrong: [241, 245, 249] as const,
  blue: [37, 99, 235] as const,
  blueSoft: [239, 246, 255] as const,
  green: [22, 163, 74] as const,
  greenSoft: [240, 253, 244] as const,
  red: [220, 38, 38] as const,
  redSoft: [254, 242, 242] as const,
  amber: [217, 119, 6] as const,
};

export type MeasuringPdfImagePair = {
  viewportId: string;
  label: string;
  yourSolutionUrl?: string;
  referenceSolutionUrl?: string;
};

export type MeasuringPdfPlaneMetric = {
  viewportId: string;
  label: string;
  shiftErrMm: number | null;
  angleErrDeg: number | null;
  candidateOriginText: string;
  candidateNormalText: string;
  referenceOriginText: string;
  referenceNormalText: string;
};

export type MeasuringPdfReportData = {
  title: string;
  subtitle: string;
  status: "PASS" | "FAIL";
  score: number | null;
  mainProblem: string;
  measuredValue: string;
  referenceValue: string;
  difference: string;
  locationSummary: string;
  improvementHints: string[];
  comparison: {
    yourSolutionTitle: string;
    referenceSolutionTitle: string;
    yourCompositeUrl?: string;
    referenceCompositeUrl?: string;
    viewportPairs: MeasuringPdfImagePair[];
  };
  planeMetrics: MeasuringPdfPlaneMetric[];
  technical: {
    testId: string;
    caseId: string;
    taskId: string;
    viewportId?: string;
    toolKey?: string;
    message?: string;
    valueToleranceLabel: string;
    locationToleranceLabel: string;
    measurementPoints: string;
    referencePoints: string;
  };
};

function setFill(doc: jsPDF, color: readonly [number, number, number]) {
  doc.setFillColor(color[0], color[1], color[2]);
}

function setDraw(doc: jsPDF, color: readonly [number, number, number]) {
  doc.setDrawColor(color[0], color[1], color[2]);
}

function setText(doc: jsPDF, color: readonly [number, number, number]) {
  doc.setTextColor(color[0], color[1], color[2]);
}

function drawRoundedPanel(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: readonly [number, number, number] = COLORS.panel
) {
  setFill(doc, fill);
  setDraw(doc, COLORS.border);
  doc.roundedRect(x, y, w, h, 16, 16, "FD");
}

function drawSummaryCard(doc: jsPDF, x: number, y: number, w: number, title: string, value: string, meta?: string) {
  drawRoundedPanel(doc, x, y, w, 84, COLORS.panel);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  setText(doc, COLORS.muted);
  doc.text(title, x + 14, y + 18);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  setText(doc, COLORS.text);
  doc.text(value, x + 14, y + 46);
  if (meta) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    setText(doc, COLORS.muted);
    const lines = doc.splitTextToSize(meta, w - 28);
    doc.text(lines, x + 14, y + 64);
  }
}

function drawSectionTitle(doc: jsPDF, x: number, y: number, title: string, subtitle?: string) {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  setText(doc, COLORS.text);
  doc.text(title, x, y);
  if (!subtitle) return y + 10;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  setText(doc, COLORS.muted);
  doc.text(subtitle, x, y + 12);
  return y + 20;
}

function drawStatusBadge(doc: jsPDF, x: number, y: number, status: "PASS" | "FAIL") {
  const fill = status === "PASS" ? COLORS.greenSoft : COLORS.redSoft;
  const text = status === "PASS" ? COLORS.green : COLORS.red;
  drawRoundedPanel(doc, x, y, 88, 36, fill);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  setText(doc, text);
  doc.text(status, x + 44, y + 23, { align: "center" });
}

function drawBulletList(doc: jsPDF, x: number, y: number, w: number, items: string[]) {
  let cursorY = y;
  items.forEach((item) => {
    setFill(doc, COLORS.blue);
    doc.circle(x + 4, cursorY + 4, 2, "F");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    setText(doc, COLORS.text);
    const lines = doc.splitTextToSize(item, w - 18);
    doc.text(lines, x + 12, cursorY + 8);
    cursorY += Math.max(18, lines.length * 11);
  });
  return cursorY;
}

async function loadImage(dataUrl: string) {
  const img = new Image();
  await new Promise<void>((resolve) => {
    img.onload = () => resolve();
    img.onerror = () => resolve();
    img.src = dataUrl;
  });
  return img;
}

async function drawImageCard(doc: jsPDF, x: number, y: number, w: number, h: number, title: string, dataUrl?: string) {
  drawRoundedPanel(doc, x, y, w, h, COLORS.panel);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  setText(doc, COLORS.text);
  doc.text(title, x + 14, y + 18);

  const frameX = x + 12;
  const frameY = y + 26;
  const frameW = w - 24;
  const frameH = h - 38;
  setDraw(doc, COLORS.border);
  doc.roundedRect(frameX, frameY, frameW, frameH, 12, 12, "S");

  if (!dataUrl) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    setText(doc, COLORS.muted);
    doc.text("Image unavailable", frameX + frameW / 2, frameY + frameH / 2, { align: "center" });
    return;
  }

  const img = await loadImage(dataUrl);
  if (!img.width || !img.height) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    setText(doc, COLORS.muted);
    doc.text("Image unavailable", frameX + frameW / 2, frameY + frameH / 2, { align: "center" });
    return;
  }

  const ratio = img.width / img.height || 1;
  let drawW = frameW - 8;
  let drawH = drawW / ratio;
  if (drawH > frameH - 8) {
    drawH = frameH - 8;
    drawW = drawH * ratio;
  }
  const drawX = frameX + (frameW - drawW) / 2;
  const drawY = frameY + (frameH - drawH) / 2;
  doc.addImage(dataUrl, "PNG", drawX, drawY, drawW, drawH);
}

function drawPlaneRow(doc: jsPDF, x: number, y: number, w: number, plane: MeasuringPdfPlaneMetric) {
  drawRoundedPanel(doc, x, y, w, 56, COLORS.panel);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  setText(doc, COLORS.text);
  doc.text(plane.label, x + 14, y + 20);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  setText(doc, COLORS.muted);
  doc.text(
    `Shift ${plane.shiftErrMm !== null ? plane.shiftErrMm.toFixed(2) + " mm" : "n/a"}   Angle ${plane.angleErrDeg !== null ? plane.angleErrDeg.toFixed(2) + "°" : "n/a"}`,
    x + 14,
    y + 36
  );
}

function drawTechnicalTable(doc: jsPDF, x: number, y: number, w: number, rows: Array<[string, string]>) {
  let cursorY = y;
  rows.forEach(([label, value]) => {
    drawRoundedPanel(doc, x, cursorY, w, 24, COLORS.panel);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    setText(doc, COLORS.muted);
    doc.text(label, x + 12, cursorY + 15);
    doc.setFont("courier", "normal");
    doc.setFontSize(8);
    setText(doc, COLORS.text);
    const lines = doc.splitTextToSize(value || "n/a", w - 130);
    doc.text(lines, x + 120, cursorY + 15);
    cursorY += Math.max(28, 12 + lines.length * 9);
  });
  return cursorY;
}

export function buildMeasuringImprovementHints(data: {
  stepPassed: boolean;
  valueDiff: number | null;
  valueTolerance: number;
  locationDistanceMm: number | null;
  locationToleranceMm: number | null;
  worstPlane?: MeasuringPdfPlaneMetric | null;
}) {
  const hints: string[] = [];
  if (data.stepPassed) {
    hints.push("The measured value and placement are within the accepted tolerance.");
  }

  if (typeof data.valueDiff === "number") {
    hints.push(
      data.valueDiff <= data.valueTolerance
        ? `Your measured value is within tolerance. Keep the same tool and placement strategy.`
        : `The measured value deviates by ${data.valueDiff.toFixed(2)}, which is above the allowed tolerance of ${data.valueTolerance.toFixed(2)}.`
    );
  }

  if (typeof data.locationDistanceMm === "number" && typeof data.locationToleranceMm === "number") {
    hints.push(
      data.locationDistanceMm <= data.locationToleranceMm
        ? `Measurement placement is within the allowed location tolerance.`
        : `The measurement is placed too far from the reference geometry (${data.locationDistanceMm.toFixed(2)} mm).`
    );
  }

  if (data.worstPlane && (data.worstPlane.shiftErrMm !== null || data.worstPlane.angleErrDeg !== null)) {
    hints.push(
      `The largest MPR mismatch is in ${data.worstPlane.label}. Re-align that viewport before placing the measurement.`
    );
  }

  return hints.slice(0, 4);
}

export async function renderMeasuringPdfReport(doc: jsPDF, data: MeasuringPdfReportData) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const left = 40;
  const contentWidth = pageWidth - left * 2;

  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageWidth, pageHeight, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  setText(doc, COLORS.text);
  doc.text(data.title, left, 44);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  setText(doc, COLORS.muted);
  doc.text(data.subtitle, left, 60);

  drawStatusBadge(doc, pageWidth - 128, 26, data.status);

  const scoreText = typeof data.score === "number" ? `${data.score.toFixed(1)}%` : "n/a";
  drawSummaryCard(doc, left, 86, 160, "Estimated score", scoreText, data.mainProblem);
  drawSummaryCard(doc, left + 172, 86, 160, "Measured value", data.measuredValue, "Your submitted measurement");
  drawSummaryCard(doc, left + 344, 86, 160, "Difference", data.difference, data.locationSummary);

  let y = drawSectionTitle(doc, left, 196, "What to improve", "A short student-facing summary of the evaluation.");
  y = drawBulletList(doc, left, y + 6, contentWidth, data.improvementHints);

  y = drawSectionTitle(doc, left, Math.max(y + 10, 286), "Visual comparison", "Your current viewer state against the stored reference.");
  await drawImageCard(doc, left, y + 6, (contentWidth - 16) / 2, 200, data.comparison.yourSolutionTitle, data.comparison.yourCompositeUrl);
  await drawImageCard(doc, left + (contentWidth - 16) / 2 + 16, y + 6, (contentWidth - 16) / 2, 200, data.comparison.referenceSolutionTitle, data.comparison.referenceCompositeUrl);

  doc.addPage();
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageWidth, pageHeight, "F");

  let secondY = drawSectionTitle(doc, left, 40, "Viewport details", "Detailed view pairs and technical metrics.");

  const pairs = data.comparison.viewportPairs.slice(0, 2);
  for (const pair of pairs) {
    await drawImageCard(doc, left, secondY + 6, (contentWidth - 16) / 2, 162, `${pair.label} - your solution`, pair.yourSolutionUrl);
    await drawImageCard(doc, left + (contentWidth - 16) / 2 + 16, secondY + 6, (contentWidth - 16) / 2, 162, `${pair.label} - reference`, pair.referenceSolutionUrl);
    secondY += 178;
  }

  secondY = drawSectionTitle(doc, left, secondY + 6, "MPR alignment", "Plane deltas captured with the measurement.");
  let planeY = secondY + 6;
  data.planeMetrics.forEach((plane) => {
    drawPlaneRow(doc, left, planeY, contentWidth, plane);
    planeY += 64;
  });

  doc.addPage();
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageWidth, pageHeight, "F");
  let techY = drawSectionTitle(doc, left, 40, "Technical details", "Raw values preserved for review and debugging.");
  techY = drawTechnicalTable(doc, left, techY + 6, contentWidth, [
    ["Test", data.technical.testId],
    ["Case", data.technical.caseId],
    ["Task", data.technical.taskId],
    ["Viewport", data.technical.viewportId ?? "n/a"],
    ["Tool", data.technical.toolKey ?? "n/a"],
    ["Value tolerance", data.technical.valueToleranceLabel],
    ["Location tolerance", data.technical.locationToleranceLabel],
    ["Measurement points", data.technical.measurementPoints],
    ["Reference points", data.technical.referencePoints],
    ["Message", data.technical.message ?? "n/a"],
  ]);

  if (techY < pageHeight - 40) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    setText(doc, COLORS.muted);
    doc.text("Generated from the interactive Measuring test workflow.", left, pageHeight - 24);
  }
}