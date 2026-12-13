import PDFDocument from 'pdfkit';
import { IAnalysis } from '../models/Analysis';
import { IReport } from '../models/Report';
import { IRepository } from '../models/Repository';

const PAGE_MARGIN = 48;
const PAGE_WIDTH = 595.28; // A4 width in pt
const PAGE_HEIGHT = 841.89; // A4 height in pt
const CONTENT_WIDTH = PAGE_WIDTH - PAGE_MARGIN * 2; // 499.28 pt
const FOOTER_Y = PAGE_HEIGHT - 34;
const BOTTOM_LIMIT = PAGE_HEIGHT - 56; // Reserve room for footer without triggering auto-page-break

const COLORS = {
  brand: '#4C1D95',
  accent: '#5B21B6',
  text: '#0F172A',
  secondary: '#334155',
  muted: '#64748B',
  rule: '#CBD5E1',
  subtleBg: '#F8FAFC',
  subtleBorder: '#E2E8F0',
  measured: '#0E7490',
  heuristic: '#1D4ED8',
  unknown: '#B45309',
  critical: '#BE123C',
  high: '#C2410C',
  medium: '#B45309',
  low: '#047857',
};

function severityColor(severity: string): string {
  switch (severity) {
    case 'Critical':
      return COLORS.critical;
    case 'High':
      return COLORS.high;
    case 'Medium':
      return COLORS.medium;
    default:
      return COLORS.low;
  }
}

function statusColor(status: string): string {
  if (status === 'measured') return COLORS.measured;
  if (status === 'heuristic') return COLORS.heuristic;
  return COLORS.unknown;
}

function statusLabel(status: string): string {
  if (status === 'measured') return 'MEASURED';
  if (status === 'heuristic') return 'HEURISTIC';
  return 'UNKNOWN';
}

export function buildPassportPdfBuffer(
  report: IReport,
  analysis: IAnalysis,
  repo: IRepository
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      margin: PAGE_MARGIN,
      size: 'A4',
      bufferPages: true,
      info: {
        Title: `PatchTrail Change Impact Passport — ${repo.fullName}`,
        Author: 'PatchTrail',
        Subject: `Change Impact Passport ${String(report._id)}`,
      },
    });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const ensureSpace = (neededHeight: number): void => {
      if (doc.y + neededHeight > BOTTOM_LIMIT) {
        doc.addPage();
        doc.x = PAGE_MARGIN;
        doc.y = PAGE_MARGIN + 10;
      }
    };

    const measureText = (
      text: string,
      font: 'Helvetica' | 'Helvetica-Bold',
      fontSize: number,
      width = CONTENT_WIDTH,
      lineGap = 2
    ): number => {
      doc.font(font).fontSize(fontSize);
      return doc.heightOfString(text, { width, lineGap });
    };

    const drawTextBlock = (
      text: string,
      options: {
        font?: 'Helvetica' | 'Helvetica-Bold';
        fontSize?: number;
        color?: string;
        x?: number;
        width?: number;
        lineGap?: number;
        afterGap?: number;
      } = {}
    ): void => {
      const font = options.font ?? 'Helvetica';
      const fontSize = options.fontSize ?? 9.5;
      const color = options.color ?? COLORS.text;
      const x = options.x ?? PAGE_MARGIN;
      const width = options.width ?? CONTENT_WIDTH;
      const lineGap = options.lineGap ?? 2;
      const afterGap = options.afterGap ?? 3;

      const h = measureText(text, font, fontSize, width, lineGap);
      ensureSpace(h + afterGap);
      doc
        .font(font)
        .fontSize(fontSize)
        .fillColor(color)
        .text(text, x, doc.y, { width, lineGap });
      doc.y += afterGap;
      doc.x = PAGE_MARGIN;
    };

    const addSectionHeading = (num: string, title: string, minFollowingHeight = 44): void => {
      const headingBlockHeight = 28;
      const topGap = doc.y > PAGE_MARGIN + 16 ? 12 : 0;
      ensureSpace(topGap + headingBlockHeight + minFollowingHeight);
      if (topGap > 0) {
        doc.y += topGap;
      }

      doc
        .font('Helvetica-Bold')
        .fontSize(11.5)
        .fillColor(COLORS.accent)
        .text(`${num}. ${title}`, PAGE_MARGIN, doc.y, { width: CONTENT_WIDTH });

      const ruleY = doc.y + 3;
      doc
        .moveTo(PAGE_MARGIN, ruleY)
        .lineTo(PAGE_MARGIN + CONTENT_WIDTH, ruleY)
        .strokeColor(COLORS.rule)
        .lineWidth(0.75)
        .stroke();

      doc.y = ruleY + 8;
      doc.x = PAGE_MARGIN;
      doc.font('Helvetica').fontSize(9.5).fillColor(COLORS.text);
    };

    // Document Header Banner
    doc
      .font('Helvetica-Bold')
      .fontSize(17)
      .fillColor(COLORS.brand)
      .text('PATCHTRAIL — CHANGE IMPACT PASSPORT', PAGE_MARGIN, PAGE_MARGIN, {
        width: CONTENT_WIDTH,
      });

    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor(COLORS.muted)
      .text(
        `Generated: ${new Date(report.createdAt).toUTCString()}   |   Passport ID: ${report._id}`,
        PAGE_MARGIN,
        doc.y + 2,
        { width: CONTENT_WIDTH }
      );

    const bannerRuleY = doc.y + 8;
    doc
      .moveTo(PAGE_MARGIN, bannerRuleY)
      .lineTo(PAGE_MARGIN + CONTENT_WIDTH, bannerRuleY)
      .strokeColor(COLORS.accent)
      .lineWidth(1.25)
      .stroke();
    doc.y = bannerRuleY + 10;

    // 1. Repository & Change Metadata
    addSectionHeading('1', 'Repository & Change Metadata', 52);
    drawTextBlock(`Repository: ${repo.fullName} (${repo.githubUrl})`);
    drawTextBlock(
      `Primary Language: ${repo.primaryLanguage}   |   Default Branch: ${repo.defaultBranch}   |   Scanned Modules: ${repo.scannedFileCount}`
    );
    if (analysis.pullRequestNumber) {
      drawTextBlock(
        `Pull Request: #${analysis.pullRequestNumber}${
          analysis.pullRequestTitle ? ` — ${analysis.pullRequestTitle}` : ''
        } (${analysis.baseBranch || 'base'} <- ${analysis.headBranch || 'head'})`
      );
    } else if (analysis.baseBranch && analysis.headBranch) {
      drawTextBlock(`Branch Comparison: ${analysis.baseBranch} ... ${analysis.headBranch}`);
    }
    drawTextBlock(`Commit SHA: ${analysis.commitSha}`);
    if (analysis.isDemo) {
      drawTextBlock(
        'Analysis Mode: DEMO REPOSITORY (Sample workspace provisioned by PatchTrail)',
        { color: COLORS.unknown, font: 'Helvetica-Bold', fontSize: 9 }
      );
    }

    // 2. Risk Score & Contributing Factors
    addSectionHeading('2', 'Risk Score & Contributing Factors', 68);
    drawTextBlock(
      `Overall Estimated Risk Score: ${analysis.riskScore}/100 (${analysis.severity} Severity)`,
      {
        font: 'Helvetica-Bold',
        fontSize: 11,
        color: severityColor(analysis.severity),
        afterGap: 3,
      }
    );
    drawTextBlock(
      'Scoring Basis: Weighted static-analysis estimate (Dependency Impact 35% + Module Criticality 30% + Test Coverage 20% + Code Complexity 15%). Factors are explicitly tagged as MEASURED, HEURISTIC, or UNKNOWN; missing runtime test coverage applies a conservative uncertainty penalty rather than assuming code is covered.',
      { fontSize: 8.5, color: COLORS.muted, afterGap: 6 }
    );

    for (const factor of report.riskFactors) {
      const headerLine = `${factor.name} (${Math.round(factor.weight * 100)}% weight)  —  ${factor.score}/100 risk (${factor.weightedContribution} weighted pts)  [${statusLabel(factor.status)}]`;
      const headerH = measureText(headerLine, 'Helvetica-Bold', 9.2, CONTENT_WIDTH - 14, 1.5);
      const detailH = measureText(factor.detail, 'Helvetica', 8.8, CONTENT_WIDTH - 14, 1.5);
      const boxH = headerH + detailH + 14;

      ensureSpace(boxH + 5);
      const boxTop = doc.y;

      doc
        .save()
        .roundedRect(PAGE_MARGIN, boxTop, CONTENT_WIDTH, boxH, 4)
        .fillAndStroke(COLORS.subtleBg, COLORS.subtleBorder)
        .restore();

      doc
        .font('Helvetica-Bold')
        .fontSize(9.2)
        .fillColor(statusColor(factor.status))
        .text(headerLine, PAGE_MARGIN + 7, boxTop + 5, {
          width: CONTENT_WIDTH - 14,
          lineGap: 1.5,
        });

      doc
        .font('Helvetica')
        .fontSize(8.8)
        .fillColor(COLORS.secondary)
        .text(factor.detail, PAGE_MARGIN + 7, doc.y + 2, {
          width: CONTENT_WIDTH - 14,
          lineGap: 1.5,
        });

      doc.y = boxTop + boxH + 5;
      doc.x = PAGE_MARGIN;
    }

    // 3. Modified Files
    addSectionHeading('3', `Modified Files (${analysis.modifiedFiles.length})`, 32);
    if (analysis.modifiedFiles.length === 0) {
      drawTextBlock('No modified files recorded.', { color: COLORS.muted });
    } else {
      const modLimit = 100;
      const shownMods = analysis.modifiedFiles.slice(0, modLimit);
      for (const mod of shownMods) {
        drawTextBlock(
          `• [${mod.status.toUpperCase()}] ${mod.path}  (+${mod.additions} / -${mod.deletions})`,
          { fontSize: 9, afterGap: 2 }
        );
      }
      if (analysis.modifiedFiles.length > modLimit) {
        drawTextBlock(
          `... and ${analysis.modifiedFiles.length - modLimit} additional modified file(s) omitted for brevity.`,
          { fontSize: 8.5, color: COLORS.muted }
        );
      }
    }

    // 4. Potentially Affected Modules
    addSectionHeading('4', `Potentially Affected Modules (${analysis.affectedFiles.length})`, 36);
    if (analysis.affectedFiles.length === 0) {
      drawTextBlock('No downstream affected modules identified in the parsed dependency graph.', {
        color: COLORS.muted,
      });
    } else {
      const affLimit = 100;
      const shownAff = analysis.affectedFiles.slice(0, affLimit);
      for (const aff of shownAff) {
        const titleLine = `• [${aff.impactType.toUpperCase()} d=${aff.depth} | ${aff.confidence}] ${aff.path} (${aff.moduleRole})`;
        const pathLine =
          aff.dependencyPath.length > 0 ? `  Path: ${aff.dependencyPath.join(' -> ')}` : '';
        const h1 = measureText(titleLine, 'Helvetica-Bold', 9, CONTENT_WIDTH, 1.5);
        const h2 = pathLine
          ? measureText(pathLine, 'Helvetica', 8.3, CONTENT_WIDTH - 10, 1.5)
          : 0;

        ensureSpace(h1 + h2 + 6);
        doc
          .font('Helvetica-Bold')
          .fontSize(9)
          .fillColor(COLORS.text)
          .text(titleLine, PAGE_MARGIN, doc.y, { width: CONTENT_WIDTH, lineGap: 1.5 });
        if (pathLine) {
          doc
            .font('Helvetica')
            .fontSize(8.3)
            .fillColor(COLORS.muted)
            .text(pathLine, PAGE_MARGIN + 8, doc.y + 1, {
              width: CONTENT_WIDTH - 8,
              lineGap: 1.5,
            });
        }
        doc.y += 4;
        doc.x = PAGE_MARGIN;
      }
      if (analysis.affectedFiles.length > affLimit) {
        drawTextBlock(
          `... and ${analysis.affectedFiles.length - affLimit} additional affected module(s) omitted for brevity.`,
          { fontSize: 8.5, color: COLORS.muted }
        );
      }
    }

    // 5. Related Tests & Recommendations
    addSectionHeading(
      '5',
      `Related Tests & Recommendations (${analysis.relatedTests.length} linked tests)`,
      40
    );
    if (analysis.relatedTests.length === 0) {
      drawTextBlock(
        '• No statically linked or naming-matched test files were detected. Line/branch coverage remains Unknown.',
        { color: COLORS.unknown, fontSize: 9, afterGap: 4 }
      );
    } else {
      for (const t of analysis.relatedTests.slice(0, 50)) {
        drawTextBlock(`• ${t.path} [${t.relationType}] -> covers ${t.coversFile}`, {
          fontSize: 9,
          afterGap: 2,
        });
      }
      doc.y += 3;
    }

    for (const rec of report.recommendations) {
      drawTextBlock(`• ${rec}`, { fontSize: 9, color: COLORS.secondary, afterGap: 3 });
    }

    // 6. Technical Explanation
    addSectionHeading('6', `Technical Explanation (Mode: ${report.aiMode.toUpperCase()})`, 44);
    drawTextBlock(report.summary, { font: 'Helvetica-Bold', fontSize: 9.3, afterGap: 5 });

    const explanationBlocks = report.aiExplanation
      .split(/\n{2,}/)
      .map((b) => b.trim())
      .filter(Boolean);
    for (const block of explanationBlocks) {
      const subLines = block.split('\n');
      for (const line of subLines) {
        const clean = line.trim();
        if (!clean) continue;
        drawTextBlock(clean, { fontSize: 9, color: COLORS.secondary, afterGap: 2.5 });
      }
      doc.y += 3;
    }

    // 7. Reviewer Sign-Off Checklist
    addSectionHeading('7', 'Reviewer Sign-Off Checklist', 36);
    if (report.testChecklist.length === 0) {
      drawTextBlock('No checklist items recorded.', { color: COLORS.muted });
    } else {
      for (const item of report.testChecklist) {
        const box = item.checked ? '[x]' : '[ ]';
        drawTextBlock(`${box} (${item.category.toUpperCase()}) ${item.label}`, {
          font: item.checked ? 'Helvetica' : 'Helvetica',
          fontSize: 9,
          color: item.checked ? COLORS.low : COLORS.text,
          afterGap: 3,
        });
      }
    }

    // Stamp consistent header (pages 2+) and page numbers on every page without overflowing
    const range = doc.bufferedPageRange();
    const totalPages = range.count;
    for (let i = range.start; i < range.start + totalPages; i++) {
      doc.switchToPage(i);
      const savedBottomMargin = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;

      if (i > range.start) {
        doc
          .font('Helvetica')
          .fontSize(8)
          .fillColor(COLORS.muted)
          .text(
            `PatchTrail — Change Impact Passport  ·  ${repo.fullName}`,
            PAGE_MARGIN,
            24,
            { width: CONTENT_WIDTH, lineBreak: false }
          );
      }

      doc
        .moveTo(PAGE_MARGIN, FOOTER_Y - 6)
        .lineTo(PAGE_MARGIN + CONTENT_WIDTH, FOOTER_Y - 6)
        .strokeColor(COLORS.subtleBorder)
        .lineWidth(0.6)
        .stroke();

      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor(COLORS.muted)
        .text(`Report ID: ${report._id}`, PAGE_MARGIN, FOOTER_Y, {
          width: CONTENT_WIDTH * 0.65,
          lineBreak: false,
        })
        .text(`Page ${i - range.start + 1} of ${totalPages}`, PAGE_MARGIN, FOOTER_Y, {
          width: CONTENT_WIDTH,
          align: 'right',
          lineBreak: false,
        });

      doc.page.margins.bottom = savedBottomMargin;
    }

    doc.end();
  });
}
