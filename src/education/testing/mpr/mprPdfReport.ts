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
  axial: [191, 33, 47] as const,
  sagittal: [0, 111, 60] as const,
  coronal: [38, 75, 150] as const,
};

const REPORT_VIEWPORT_ORDER = ["CT_AXIAL", "CT_SAGITTAL", "CT_CORONAL", "VOLUME_3D"] as const;

export type MprPdfPlaneMetric = {
  viewportId: string;
  label: string;
  scorePercent: number | null;
  shiftErrMm: number | null;
  angleErrDeg: number | null;
  candidateOriginText: string;
  candidateNormalText: string;
  referenceOriginText: string;
  referenceNormalText: string;
};

export type MprPdfImagePair = {
  viewportId: string;
  label: string;
  yourSolutionUrl?: string;
  referenceSolutionUrl?: string;
};

export type MprPdfReportData = {
  title: string;
  subtitle: string;
  status: "PASS" | "FAIL";
  overallScore: number | null;
  mainProblem: string;
  biggestDeviation: string;
  weakestPlane: string;
  maxRotationError: number | null;
  planeMetrics: MprPdfPlaneMetric[];
  improvementHints: string[];
  comparison: {
    yourSolutionTitle: string;
    referenceSolutionTitle: string;
    yourCompositeUrl?: string;
    referenceCompositeUrl?: string;
    viewportPairs: MprPdfImagePair[];
  };
  technical: {
    testId: string;
    caseId: string;
    taskId: string;
    viewportId?: string;
    message?: string;
    originToleranceMm: number;
    normalToleranceDeg: number;
    toleranceLabel?: string;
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

function formatNumber(value: number | null | undefined, decimals = 1, suffix = "") {
  if (typeof value !== "number" || !Number.isFinite(value)) return "n/a";
  return `${value.toFixed(decimals)}${suffix}`;
}

export function formatPlaneLabel(viewportId: string) {
  if (viewportId.includes("AXIAL")) return "Axial";
  if (viewportId.includes("SAGITTAL")) return "Sagittal";
  if (viewportId.includes("CORONAL")) return "Coronal";
  if (viewportId.includes("3D")) return "3D";
  return viewportId;
}

function planeColor(viewportId: string) {
  if (viewportId.includes("AXIAL")) return COLORS.axial;
  if (viewportId.includes("SAGITTAL")) return COLORS.sagittal;
  if (viewportId.includes("CORONAL")) return COLORS.coronal;
  return COLORS.blue;
}

function planeMetricSort(a: MprPdfPlaneMetric, b: MprPdfPlaneMetric) {
  return REPORT_VIEWPORT_ORDER.indexOf(a.viewportId as (typeof REPORT_VIEWPORT_ORDER)[number]) - REPORT_VIEWPORT_ORDER.indexOf(b.viewportId as (typeof REPORT_VIEWPORT_ORDER)[number]);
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

function drawSectionTitle(doc: jsPDF, x: number, y: number, title: string, subtitle?: string) {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  setText(doc, COLORS.text);
  doc.text(title, x, y);
  if (subtitle) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    setText(doc, COLORS.muted);
    doc.text(subtitle, x, y + 12);
    return y + 20;
  }
  return y + 10;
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

function drawProgressBar(doc: jsPDF, x: number, y: number, w: number, h: number, value: number | null, color: readonly [number, number, number]) {
  setFill(doc, COLORS.panelStrong);
  doc.roundedRect(x, y, w, h, 8, 8, "F");
  if (typeof value !== "number" || !Number.isFinite(value)) return;
  const safeValue = Math.max(0, Math.min(100, value));
  setFill(doc, color);
  doc.roundedRect(x, y, (w * safeValue) / 100, h, 8, 8, "F");
}

function drawPlaneRow(doc: jsPDF, x: number, y: number, w: number, plane: MprPdfPlaneMetric) {
  drawRoundedPanel(doc, x, y, w, 68, COLORS.panel);
  const accent = planeColor(plane.viewportId);
  setFill(doc, accent);
  doc.roundedRect(x + 12, y + 14, 4, 40, 4, 4, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  setText(doc, COLORS.text);
  doc.text(plane.label, x + 26, y + 24);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  setText(doc, COLORS.muted);
  doc.text(
    `Shift ${formatNumber(plane.shiftErrMm, 2, " mm")}   Angle ${formatNumber(plane.angleErrDeg, 2, "°")}`,
    x + 26,
    y + 40
  );

  drawProgressBar(doc, x + 26, y + 48, w - 130, 8, plane.scorePercent, accent);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  setText(doc, COLORS.text);
  doc.text(formatNumber(plane.scorePercent, 1, "%"), x + w - 16, y + 29, { align: "right" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  setText(doc, COLORS.muted);
  doc.text("Score", x + w - 16, y + 42, { align: "right" });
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

function drawLegend(doc: jsPDF, x: number, y: number) {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  setText(doc, COLORS.text);
  doc.text("Line legend", x, y);

  const items = [
    { label: "Axial", color: COLORS.axial },
    { label: "Sagittal", color: COLORS.sagittal },
    { label: "Coronal", color: COLORS.coronal },
  ];

  let cursorX = x;
  items.forEach((item) => {
    setFill(doc, item.color);
    doc.roundedRect(cursorX, y + 10, 10, 10, 3, 3, "F");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    setText(doc, COLORS.text);
    doc.text(item.label, cursorX + 16, y + 18);
    cursorX += 84;
  });

  return y + 30;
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

export function buildMprImprovementHints(
  planeMetrics: MprPdfPlaneMetric[],
  originToleranceMm: number,
  normalToleranceDeg: number,
  passed: boolean
) {
  const metrics = [...planeMetrics].sort(planeMetricSort);
  if (!metrics.length) {
    return ["No plane metrics are available for this report."];
  }

  const scored = metrics.filter((item) => typeof item.scorePercent === "number");
  const weakest = scored.length
    ? scored.reduce((worst, current) => ((current.scorePercent ?? 0) < (worst.scorePercent ?? 100) ? current : worst), scored[0])
    : metrics[0];
  const strongest = scored.length
    ? scored.reduce((best, current) => ((current.scorePercent ?? 0) > (best.scorePercent ?? 0) ? current : best), scored[0])
    : metrics[0];
  const maxShift = metrics.reduce((best, current) => {
    const value = current.shiftErrMm ?? -1;
    return value > (best.shiftErrMm ?? -1) ? current : best;
  }, metrics[0]);
  const maxAngle = metrics.reduce((best, current) => {
    const value = current.angleErrDeg ?? -1;
    return value > (best.angleErrDeg ?? -1) ? current : best;
  }, metrics[0]);

  const shiftRatio = typeof maxShift.shiftErrMm === "number" ? maxShift.shiftErrMm / Math.max(originToleranceMm, 0.001) : 0;
  const angleRatio = typeof maxAngle.angleErrDeg === "number" ? maxAngle.angleErrDeg / Math.max(normalToleranceDeg, 0.001) : 0;

  if (passed) {
    return [
      "Your MPR lines are within tolerance across all evaluated planes.",
      `${strongest.label} is the strongest-aligned plane in this submission.`,
      "Use the technical details on the next page if you want to inspect the exact raw vectors and coordinates.",
    ];
  }

  const hints: string[] = [];
  if (shiftRatio >= angleRatio) {
    hints.push("Adjust the MPR center position closer to the reference point. The larger issue is translation rather than rotation.");
  }
  if (angleRatio > shiftRatio * 0.9) {
    hints.push("Refine the plane orientation after correcting the center. Rotation error is still visible in at least one plane.");
  }
  if (weakest && weakest.label) {
    hints.push(`${weakest.label} is currently the weakest plane and should be corrected first.`);
  }
  if (strongest && strongest.label && strongest.viewportId !== weakest.viewportId) {
    hints.push(`${strongest.label} is closest to the reference, so use it as the anchor when rebalancing the other planes.`);
  }
  if ((maxShift.shiftErrMm ?? 0) > originToleranceMm) {
    hints.push(`The largest positional error is ${formatNumber(maxShift.shiftErrMm, 2, " mm")} in ${maxShift.label}.`);
  }
  if ((maxAngle.angleErrDeg ?? 0) > normalToleranceDeg) {
    hints.push(`The largest angular error is ${formatNumber(maxAngle.angleErrDeg, 2, "°")} in ${maxAngle.label}.`);
  }

  return hints.slice(0, 4);
}

export async function renderMprPdfReport(doc: jsPDF, data: MprPdfReportData) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 40;
  const contentWidth = pageWidth - margin * 2;

  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageWidth, pageHeight, "F");

  let y = margin;

  drawRoundedPanel(doc, margin, y, contentWidth, 112, COLORS.panel);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  setText(doc, COLORS.text);
  doc.text(data.title, margin + 20, y + 28);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(12);
  setText(doc, COLORS.muted);
  doc.text(data.subtitle, margin + 20, y + 48);
  drawStatusBadge(doc, pageWidth - margin - 88, y + 16, data.status);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  setText(doc, COLORS.muted);
  doc.text("Main issue", margin + 20, y + 74);
  doc.text("Largest deviation", margin + 220, y + 74);
  doc.text("Overall score", margin + 420, y + 74);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  setText(doc, COLORS.text);
  doc.text(doc.splitTextToSize(data.mainProblem, 170), margin + 20, y + 90);
  doc.text(data.biggestDeviation, margin + 220, y + 90);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text(formatNumber(data.overallScore, 1, "%"), margin + 420, y + 92);

  y += 130;

  const cardGap = 12;
  const cardWidth = (contentWidth - cardGap * 2) / 3;
  drawSummaryCard(doc, margin, y, cardWidth, "Overall score", formatNumber(data.overallScore, 1, "%"), "Average of evaluated plane scores");
  drawSummaryCard(doc, margin + cardWidth + cardGap, y, cardWidth, "Weakest plane", data.weakestPlane, "Plane with the lowest current score");
  drawSummaryCard(doc, margin + (cardWidth + cardGap) * 2, y, cardWidth, "Rotation error", data.maxRotationError !== null ? `max ${formatNumber(data.maxRotationError, 2, "°")}` : "n/a", "Maximum angular deviation across planes");

  y += 104;
  y = drawSectionTitle(doc, margin, y, "Plane evaluation", "Score, shift, and angular error by plane");

  [...data.planeMetrics].sort(planeMetricSort).forEach((plane) => {
    drawPlaneRow(doc, margin, y, contentWidth, plane);
    y += 78;
  });

  y += 2;
  drawRoundedPanel(doc, margin, y, contentWidth, 98, COLORS.blueSoft);
  y = drawSectionTitle(doc, margin + 16, y + 18, "What to improve");
  y = drawBulletList(doc, margin + 16, y + 4, contentWidth - 32, data.improvementHints.length ? data.improvementHints : ["No automatic feedback is available for this report."]);
  y += 10;

  const comparisonTop = y;
  drawSectionTitle(doc, margin, comparisonTop + 10, "Comparison", "Your solution and the saved reference side by side");
  const imageCardTop = comparisonTop + 28;
  const imageGap = 14;
  const imageWidth = (contentWidth - imageGap) / 2;
  await drawImageCard(doc, margin, imageCardTop, imageWidth, 198, data.comparison.yourSolutionTitle, data.comparison.yourCompositeUrl);
  await drawImageCard(doc, margin + imageWidth + imageGap, imageCardTop, imageWidth, 198, data.comparison.referenceSolutionTitle, data.comparison.referenceCompositeUrl);

  doc.addPage();
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageWidth, pageHeight, "F");

  y = margin;
  y = drawSectionTitle(doc, margin, y, "Detailed views", "Per-viewport comparison pairs");

  const pairGapY = 12;
  const pairHeight = 108;
  for (const pair of data.comparison.viewportPairs) {
    drawRoundedPanel(doc, margin, y, contentWidth, pairHeight, COLORS.panel);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    setText(doc, COLORS.text);
    doc.text(pair.label, margin + 14, y + 18);
    const pairInnerGap = 10;
    const pairInnerWidth = (contentWidth - 14 * 2 - pairInnerGap) / 2;
    await drawImageCard(doc, margin + 12, y + 24, pairInnerWidth, 76, "Your solution", pair.yourSolutionUrl);
    await drawImageCard(doc, margin + 12 + pairInnerWidth + pairInnerGap, y + 24, pairInnerWidth, 76, "Reference solution", pair.referenceSolutionUrl);
    y += pairHeight + pairGapY;
  }

  y = drawLegend(doc, margin, y);
  y += 8;
  y = drawSectionTitle(doc, margin, y, "Technical details", "Expert/debug data kept below the student-facing summary");

  const technicalRows: Array<[string, string]> = [
    ["Test", data.technical.testId],
    ["Case", data.technical.caseId],
    ["Task", `${data.technical.taskId} - ${data.subtitle}`],
    ["Result", data.status],
    ["Message", data.technical.message ?? "n/a"],
    ["Viewport", data.technical.viewportId ?? "n/a"],
    [
      "Tolerance",
      data.technical.toleranceLabel ??
        `origin +/-${formatNumber(data.technical.originToleranceMm, 1, " mm")}, normal +/-${formatNumber(
          data.technical.normalToleranceDeg,
          1,
          "°"
        )}`,
    ],
  ];

  y = drawTechnicalTable(doc, margin, y, contentWidth, technicalRows);
  y += 6;

  for (const plane of [...data.planeMetrics].sort(planeMetricSort)) {
    if (y > pageHeight - 170) {
      doc.addPage();
      doc.setFillColor(255, 255, 255);
      doc.rect(0, 0, pageWidth, pageHeight, "F");
      y = margin;
      y = drawSectionTitle(doc, margin, y, "Technical details continued");
    }

    drawRoundedPanel(doc, margin, y, contentWidth, 92, COLORS.panel);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    setText(doc, COLORS.text);
    doc.text(plane.label, margin + 14, y + 18);
    doc.setFont("courier", "normal");
    doc.setFontSize(8);
    setText(doc, COLORS.text);
    doc.text(`Candidate origin: ${plane.candidateOriginText}`, margin + 14, y + 34);
    doc.text(`Candidate normal: ${plane.candidateNormalText}`, margin + 14, y + 46);
    doc.text(`Reference origin: ${plane.referenceOriginText}`, margin + 14, y + 58);
    doc.text(`Reference normal: ${plane.referenceNormalText}`, margin + 14, y + 70);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    setText(doc, COLORS.muted);
    doc.text(
      `Shift ${formatNumber(plane.shiftErrMm, 2, " mm")} | Angle ${formatNumber(plane.angleErrDeg, 2, "°")} | Score ${formatNumber(plane.scorePercent, 1, "%")}`,
      margin + 14,
      y + 84
    );
    y += 102;
  }
}