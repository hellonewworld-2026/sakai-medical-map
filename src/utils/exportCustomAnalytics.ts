import type PptxGenJS from 'pptxgenjs';
import type { CustomAnalyticsTable, DatasetMeta, PageOrientation } from '../types/medical';
import { getAxisLabel, getMetricLabel } from './customAnalytics';

const FONT_STACK = 'system-ui, -apple-system, "Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", sans-serif';
const FONT_JP = 'Meiryo';
const NAVY = '0F172A';

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(out + '…').width > maxW) {
    out = out.slice(0, -1);
  }
  return out + '…';
}

function formatMetricVal(val: number, metric: CustomAnalyticsTable['metric']): string {
  if (metric === 'row_pct' || metric === 'col_pct') return `${val}%`;
  return val.toLocaleString();
}

export function getCustomAnalyticsPageCount(
  table: CustomAnalyticsTable,
  orientation: PageOrientation
): number {
  const perPage = orientation === 'portrait' ? 28 : 18;
  return Math.max(1, Math.ceil(table.rows.length / perPage));
}

export function renderCustomAnalyticsPdfPages(
  table: CustomAnalyticsTable,
  title: string,
  subtitle: string | undefined,
  meta: DatasetMeta,
  updatedJp: string,
  orientation: PageOrientation,
  startPageNum: number,
  totalPages: number
): string[] {
  const isPortrait = orientation === 'portrait';
  const PAGE_W = isPortrait ? 1448 : 2048;
  const PAGE_H = isPortrait ? 2048 : 1448;
  const PAD = 52;
  const perPage = isPortrait ? 28 : 18;
  const chunkCount = Math.max(1, Math.ceil(table.rows.length / perPage));
  const out: string[] = [];

  const rowLabel = getAxisLabel(table.rowAxis);
  const colLabel = getAxisLabel(table.colAxis);
  const metricLabel = getMetricLabel(table.metric);

  for (let p = 0; p < chunkCount; p++) {
    const pageNum = startPageNum + p;
    const slice = table.rows.slice(p * perPage, (p + 1) * perPage);
    const c = document.createElement('canvas');
    c.width = PAGE_W;
    c.height = PAGE_H;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);

    // Header chrome
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, PAGE_W, 118);
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(0, 118, PAGE_W, 8);

    const heading =
      chunkCount > 1
        ? `${title || `${rowLabel} × ${colLabel} 集計`}（${p + 1}/${chunkCount}）`
        : title || `${rowLabel} × ${colLabel} 集計`;
    const sub =
      subtitle ||
      `指標: ${metricLabel} ｜ 対象: ${table.scopeLabel}（計 ${table.totalFacilities.toLocaleString()}施設）`;

    ctx.fillStyle = '#ffffff';
    ctx.font = `800 32px ${FONT_STACK}`;
    ctx.textBaseline = 'top';
    ctx.fillText(truncateText(ctx, heading, PAGE_W - 360), PAD, 20);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = `500 18px ${FONT_STACK}`;
    ctx.fillText(truncateText(ctx, sub, PAGE_W - 360), PAD, 72);

    ctx.fillStyle = '#93c5fd';
    ctx.font = `700 18px ${FONT_STACK}`;
    ctx.textAlign = 'right';
    ctx.fillText(meta.versionLabel, PAGE_W - PAD, 28);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = `600 16px ${FONT_STACK}`;
    ctx.fillText(`最終更新: ${updatedJp}`, PAGE_W - PAD, 64);
    ctx.textAlign = 'left';

    // Footer
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(PAD, PAGE_H - 56);
    ctx.lineTo(PAGE_W - PAD, PAGE_H - 56);
    ctx.stroke();

    ctx.fillStyle = '#64748b';
    ctx.font = `500 15px ${FONT_STACK}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(
      truncateText(ctx, `堺市 全医科医療機関マップ ｜ 最終更新: ${updatedJp} ｜ 出典: ${meta.sourceNote}`, PAGE_W - 220),
      PAD,
      PAGE_H - 28
    );
    ctx.textAlign = 'right';
    ctx.fillText(`${pageNum} / ${totalPages}`, PAGE_W - PAD, PAGE_H - 28);
    ctx.textAlign = 'left';

    // Table area
    const usableW = PAGE_W - PAD * 2;
    const ty = 154;
    const headH = 54;
    const rowH = isPortrait ? 56 : 54;
    const cols = table.cols.slice(0, isPortrait ? 8 : 14);
    const firstColW = Math.min(340, Math.max(200, Math.round(usableW * 0.2)));
    const totalColW = 120;
    const remW = usableW - firstColW - totalColW;
    const eachColW = cols.length > 0 ? remW / cols.length : remW;

    // Header row
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(PAD, ty, usableW, headH);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${cols.length > 9 ? 14 : 16}px ${FONT_STACK}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(truncateText(ctx, `${rowLabel}＼${colLabel}`, firstColW - 16), PAD + 10, ty + headH / 2);

    cols.forEach((col, i) => {
      const cx = PAD + firstColW + i * eachColW;
      ctx.textAlign = 'right';
      ctx.fillText(truncateText(ctx, col.label, eachColW - 10), cx + eachColW - 8, ty + headH / 2);
      ctx.textAlign = 'left';
    });

    ctx.textAlign = 'right';
    ctx.fillText('合計', PAD + usableW - 10, ty + headH / 2);
    ctx.textAlign = 'left';

    // Body rows
    slice.forEach((r, rIdx) => {
      const ry = ty + headH + rIdx * rowH;
      ctx.fillStyle = rIdx % 2 === 1 ? '#f8fafc' : '#ffffff';
      ctx.fillRect(PAD, ry, usableW, rowH);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.strokeRect(PAD, ry, usableW, rowH);

      ctx.fillStyle = '#0f172a';
      ctx.font = `700 16px ${FONT_STACK}`;
      ctx.fillText(truncateText(ctx, r.label, firstColW - 16), PAD + 10, ry + rowH / 2);

      cols.forEach((col, cIdx) => {
        const val = r.cells[col.key] ?? 0;
        const cx = PAD + firstColW + cIdx * eachColW;
        if (val > 0) {
          const ratio = table.maxCell > 0 ? val / table.maxCell : 0;
          ctx.fillStyle = `rgba(37, 99, 235, ${(0.06 + ratio * 0.28).toFixed(2)})`;
          ctx.fillRect(cx + 1, ry + 1, eachColW - 2, rowH - 2);
        }
        ctx.fillStyle = val === 0 ? '#94a3b8' : '#0f172a';
        ctx.font = `${val > 0 ? '600' : '400'} ${cols.length > 9 ? 14 : 16}px ${FONT_STACK}`;
        ctx.textAlign = 'right';
        ctx.fillText(formatMetricVal(val, table.metric), cx + eachColW - 8, ry + rowH / 2);
        ctx.textAlign = 'left';
      });

      // Row total
      ctx.fillStyle = '#eff6ff';
      ctx.fillRect(PAD + usableW - totalColW + 1, ry + 1, totalColW - 2, rowH - 2);
      ctx.fillStyle = '#1e3a8a';
      ctx.font = `800 16px ${FONT_STACK}`;
      ctx.textAlign = 'right';
      ctx.fillText(formatMetricVal(r.rowTotal, table.metric), PAD + usableW - 10, ry + rowH / 2);
      ctx.textAlign = 'left';
    });

    // Col totals row on last chunk
    if (p === chunkCount - 1) {
      const ry = ty + headH + slice.length * rowH;
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(PAD, ry, usableW, rowH);
      ctx.strokeStyle = '#94a3b8';
      ctx.strokeRect(PAD, ry, usableW, rowH);

      ctx.fillStyle = '#0f172a';
      ctx.font = `800 16px ${FONT_STACK}`;
      ctx.fillText('列合計', PAD + 10, ry + rowH / 2);

      cols.forEach((col, cIdx) => {
        const cx = PAD + firstColW + cIdx * eachColW;
        ctx.textAlign = 'right';
        ctx.fillText(formatMetricVal(col.colTotal, table.metric), cx + eachColW - 8, ry + rowH / 2);
        ctx.textAlign = 'left';
      });

      ctx.fillStyle = '#1d4ed8';
      ctx.textAlign = 'right';
      ctx.fillText(formatMetricVal(table.grandTotal, table.metric), PAD + usableW - 10, ry + rowH / 2);
      ctx.textAlign = 'left';
    }

    out.push(c.toDataURL('image/jpeg', 0.92));
  }

  return out;
}

export function renderCustomAnalyticsPptxSlides(
  pptx: PptxGenJS,
  addHeader: (slide: PptxGenJS.Slide, heading: string, sub?: string) => void,
  table: CustomAnalyticsTable,
  title: string,
  subtitle: string | undefined,
  isPortrait: boolean,
  W: number
): void {
  const perSlide = isPortrait ? 22 : 14;
  const chunkCount = Math.max(1, Math.ceil(table.rows.length / perSlide));
  const rowLabel = getAxisLabel(table.rowAxis);
  const colLabel = getAxisLabel(table.colAxis);
  const metricLabel = getMetricLabel(table.metric);
  const cols = table.cols.slice(0, isPortrait ? 7 : 12);

  for (let p = 0; p < chunkCount; p++) {
    const slice = table.rows.slice(p * perSlide, (p + 1) * perSlide);
    const s = pptx.addSlide();
    s.background = { color: 'FFFFFF' };

    const heading =
      chunkCount > 1
        ? `${title || `${rowLabel} × ${colLabel} 集計`}（${p + 1}/${chunkCount}）`
        : title || `${rowLabel} × ${colLabel} 集計`;
    const sub =
      subtitle ||
      `指標: ${metricLabel} ｜ 対象: ${table.scopeLabel}（計 ${table.totalFacilities.toLocaleString()}施設）`;
    addHeader(s, heading, sub);

    const headerRow: PptxGenJS.TableRow = [
      { text: `${rowLabel}＼${colLabel}`, options: { bold: true, color: 'FFFFFF', fill: { color: NAVY } } },
      ...cols.map((c) => ({
        text: c.label,
        options: { bold: true, color: 'FFFFFF', fill: { color: NAVY }, align: 'right' as const },
      })),
      { text: '合計', options: { bold: true, color: 'FFFFFF', fill: { color: '1E3A8A' }, align: 'right' as const } },
    ];

    const bodyRows: PptxGenJS.TableRow[] = slice.map((r, idx) => {
      const bg = idx % 2 === 1 ? 'F8FAFC' : 'FFFFFF';
      return [
        { text: r.label, options: { bold: true, fill: { color: bg }, color: NAVY } },
        ...cols.map((c) => {
          const v = r.cells[c.key] ?? 0;
          return {
            text: formatMetricVal(v, table.metric),
            options: {
              align: 'right' as const,
              fill: { color: v > 0 ? bg : 'FFFFFF' },
              color: v === 0 ? '94A3B8' : '0F172A',
              bold: v > 0,
            },
          };
        }),
        {
          text: formatMetricVal(r.rowTotal, table.metric),
          options: { align: 'right' as const, bold: true, fill: { color: 'EFF6FF' }, color: '1E3A8A' },
        },
      ];
    });

    const allRows = [...bodyRows];
    if (p === chunkCount - 1) {
      allRows.push([
        { text: '列合計', options: { bold: true, fill: { color: 'E2E8F0' }, color: NAVY } },
        ...cols.map((c) => ({
          text: formatMetricVal(c.colTotal, table.metric),
          options: { align: 'right' as const, bold: true, fill: { color: 'E2E8F0' }, color: NAVY },
        })),
        {
          text: formatMetricVal(table.grandTotal, table.metric),
          options: { align: 'right' as const, bold: true, fill: { color: 'DBEAFE' }, color: '1D4ED8' },
        },
      ]);
    }

    const totalW = W - 0.76;
    const firstW = Math.min(2.1, Math.max(1.3, totalW * 0.2));
    const sumW = 0.85;
    const eachW = cols.length > 0 ? (totalW - firstW - sumW) / cols.length : totalW - firstW - sumW;

    s.addTable([headerRow, ...allRows], {
      x: 0.38,
      y: isPortrait ? 1.02 : 0.96,
      w: totalW,
      fontFace: FONT_JP,
      fontSize: cols.length > 8 ? 7.2 : 8.2,
      color: '1E293B',
      border: { type: 'solid', color: 'CBD5E1', pt: 0.5 },
      colW: [firstW, ...cols.map(() => eachW), sumW],
      rowH: isPortrait ? 0.36 : 0.35,
      valign: 'middle',
    });
  }
}
