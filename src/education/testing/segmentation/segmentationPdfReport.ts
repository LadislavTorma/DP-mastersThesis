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
};

export type SegmentationPdfImagePair = {
  viewportId: string;
  label: string;
  yourSolutionUrl?: string;
  referenceSolutionUrl?: string;
};

export type SegmentationPdfReportData = {
  title: string;
  subtitle: string;
  status: "PASS" | "FAIL";
  overallScore: number | null;
  mainProblem: string;
  volumeDiffPct: number | null;
  centroidDiffMm: number | null;
  improvementHints: string[];
  comparison: {
    yourSolutionTitle: string;
    referenceSolutionTitle: string;
    yourCompositeUrl?: string;
    referenceCompositeUrl?: string;
    viewportPairs: SegmentationPdfImagePair[];
  };
  technical: {
    testId: string;
    caseId: string;
    taskId: string;
    message?: string;
    volumeTolerancePct: number;
    centroidToleranceMm: number;
    yourVoxelCount: number | null;
    referenceVoxelCount: number | null;
    yourCentroidMm: string;
    referenceCentroidMm: string;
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

function drawMetricRow(doc: jsPDF, x: number, y: number, w: number, label: string, value: string | null, tolerance: string, scorePercent: number | null) {
  drawRoundedPanel(doc, x, y, w, 68, COLORS.panel);
  setFill(doc, COLORS.blue);
  doc.roundedRect(x + 12, y + 14, 4, 40, 4, 4, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  setText(doc, COLORS.text);
  doc.text(label, x + 26, y + 24);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  setText(doc, COLORS.muted);
  doc.text(`Measured: ${value ?? "n/a"}   Tolerance: ${tolerance}`, x + 26, y + 40);

  drawProgressBar(doc, x + 26, y + 48, w - 130, 8, scorePercent, COLORS.blue);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  setText(doc, COLORS.text);
  doc.text(formatNumber(scorePercent, 1, "%"), x + w - 16, y + 29, { align: "right" });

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

export function buildSegmentationImprovementHints(data: {
  stepPassed: boolean;
  volumeDiffPct: number | null;
  volumeTolerancePct: number;
  centroidDiffMm: number | null;
  centroidToleranceMm: number;
}): string[] {
  const hints: string[] = [];

  if (data.stepPassed) {
    hints.push("Your segmentation is within the accepted volume and centroid tolerances.");
  }

  if (typeof data.volumeDiffPct === "number") {
    if (data.volumeDiffPct <= data.volumeTolerancePct) {
      hints.push("Volume difference is within tolerance. Keep your segmentation approach.");
    } else {
      hints.push(
        `Volume difference (${data.volumeDiffPct.toFixed(1)}%) exceeds tolerance (${data.volumeTolerancePct}%). Adjust the segmented area to match the reference size.`
      );
    }
  }

  if (typeof data.centroidDiffMm === "number") {
    if (data.centroidDiffMm <= data.centroidToleranceMm) {
      hints.push("Centroid placement is within tolerance across all axes.");
    } else {
      hints.push(
        `Centroid position is ${data.centroidDiffMm.toFixed(2)} mm away from reference (tolerance: ${data.centroidToleranceMm} mm). Shift the segmentation to align the center of mass.`
      );
    }
  }

  if (!data.stepPassed) {
    hints.push("Refine both size and position until both metrics are within the specified tolerances before resubmission.");
  }

  return hints.slice(0, 4);
}

export async function renderSegmentationPdfReport(doc: jsPDF, data: SegmentationPdfReportData) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 40;
  const contentWidth = pageWidth - margin * 2;

  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageWidth, pageHeight, "F");

  let y = margin;

  // Header with title, status badge, and main summary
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
  doc.text("Volume diff", margin + 220, y + 74);
  doc.text("Centroid diff", margin + 420, y + 74);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  setText(doc, COLORS.text);
  doc.text(doc.splitTextToSize(data.mainProblem, 170), margin + 20, y + 90);
  doc.text(formatNumber(data.volumeDiffPct, 1, "%"), margin + 220, y + 90);
  doc.text(formatNumber(data.centroidDiffMm, 2, " mm"), margin + 420, y + 90);

  y += 130;

  // Summary cards
  const cardGap = 12;
  const cardWidth = (contentWidth - cardGap * 2) / 3;
  drawSummaryCard(
    doc,
    margin,
    y,
    cardWidth,
    "Overall score",
    formatNumber(data.overallScore, 1, "%"),
    "Based on volume and centroid metrics"
  );
  drawSummaryCard(
    doc,
    margin + cardWidth + cardGap,
    y,
    cardWidth,
    "Volume accuracy",
    formatNumber(data.volumeDiffPct, 1, "%"),
    `Tolerance: ${data.technical.volumeTolerancePct}%`
  );
  drawSummaryCard(
    doc,
    margin + (cardWidth + cardGap) * 2,
    y,
    cardWidth,
    "Position accuracy",
    formatNumber(data.centroidDiffMm, 2, " mm"),
    `Tolerance: ${data.technical.centroidToleranceMm} mm`
  );

  y += 104;
  y = drawSectionTitle(doc, margin, y, "Metric evaluation", "Segmentation accuracy scores");

  // Volume metric row
  drawMetricRow(
    doc,
    margin,
    y,
    contentWidth,
    "Volume",
    formatNumber(data.volumeDiffPct, 1, "%"),
    `±${data.technical.volumeTolerancePct}%`,
    data.volumeDiffPct !== null ? Math.max(0, 100 - (data.volumeDiffPct / data.technical.volumeTolerancePct) * 100) : null
  );
  y += 78;

  // Centroid metric row
  drawMetricRow(
    doc,
    margin,
    y,
    contentWidth,
    "Centroid",
    formatNumber(data.centroidDiffMm, 2, " mm"),
    `±${data.technical.centroidToleranceMm} mm`,
    data.centroidDiffMm !== null ? Math.max(0, 100 - (data.centroidDiffMm / data.technical.centroidToleranceMm) * 100) : null
  );
  y += 78;

  y += 2;
  drawRoundedPanel(doc, margin, y, contentWidth, 98, COLORS.blueSoft);
  y = drawSectionTitle(doc, margin + 16, y + 18, "What to improve");
  y = drawBulletList(doc, margin + 16, y + 4, contentWidth - 32, data.improvementHints.length ? data.improvementHints : ["Continue refining the segmentation until both metrics pass."] );
  y += 10;

  // Comparison images
  const comparisonTop = y;
  drawSectionTitle(doc, margin, comparisonTop + 10, "Comparison", "Your segmentation and the reference side by side");
  const imageCardTop = comparisonTop + 28;
  const imageGap = 14;
  const imageWidth = (contentWidth - imageGap) / 2;
  await drawImageCard(doc, margin, imageCardTop, imageWidth, 198, data.comparison.yourSolutionTitle, data.comparison.yourCompositeUrl);
  await drawImageCard(doc, margin + imageWidth + imageGap, imageCardTop, imageWidth, 198, data.comparison.referenceSolutionTitle, data.comparison.referenceCompositeUrl);

  // Second page with viewport pairs
  doc.addPage();
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageWidth, pageHeight, "F");

  y = margin;
  y = drawSectionTitle(doc, margin, y, "Detailed views", "Per-viewport comparison");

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

  // Technical details page
  doc.addPage();
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageWidth, pageHeight, "F");

  y = margin;
  y = drawSectionTitle(doc, margin, y, "Technical details", "Expert/debug data for review and validation");

  const technicalRows: Array<[string, string]> = [
    ["Test", data.technical.testId],
    ["Case", data.technical.caseId],
    ["Task", `${data.technical.taskId} - ${data.subtitle}`],
    ["Result", data.status],
    ["Message", data.technical.message ?? "n/a"],
    ["Volume tolerance", `±${data.technical.volumeTolerancePct}%`],
    ["Centroid tolerance", `±${data.technical.centroidToleranceMm} mm`],
    ["Your voxel count", data.technical.yourVoxelCount !== null ? data.technical.yourVoxelCount.toString() : "n/a"],
    ["Reference voxel count", data.technical.referenceVoxelCount !== null ? data.technical.referenceVoxelCount.toString() : "n/a"],
    ["Your centroid (mm)", data.technical.yourCentroidMm],
    ["Reference centroid (mm)", data.technical.referenceCentroidMm],
    ["Volume difference", formatNumber(data.volumeDiffPct, 2, "%")],
    ["Centroid difference", formatNumber(data.centroidDiffMm, 2, " mm")],
  ];

  y = drawTechnicalTable(doc, margin, y, contentWidth, technicalRows);
  y += 6;

  if (y < pageHeight - 40) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    setText(doc, COLORS.muted);
    doc.text("Generated from the interactive Segmentation test workflow.", margin, pageHeight - 24);
  }
}
