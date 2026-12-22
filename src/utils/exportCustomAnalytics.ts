import type PptxGenJS from 'pptxgenjs';
import type { CustomAnalyticsTable, DatasetMeta, PageOrientation } from '../types/medical';
import { CHART_PALETTE, getAxisLabel, getMetricLabel } from './customAnalytics';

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
  const firstPageRows = orientation === 'portrait' ? 16 : 10;
  const nextPageRows = orientation === 'portrait' ? 26 : 17;
  if (table.rows.length <= firstPageRows) return 1;
  return 1 + Math.ceil((table.rows.length - firstPageRows) / nextPageRows);
}

/** Render a crisp visual chart onto a canvas region for PDF or standalone PPTX image */
function drawAnalyticsChartOnCtx(
  ctx: CanvasRenderingContext2D,
  table: CustomAnalyticsTable,
  x: number,
  y: number,
  w: number,
  h: number
) {
  ctx.save();
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.fill();
  ctx.stroke();

  const pad = 22;
  const chartRows = table.rows.slice(0, 10);
  const isSingle = table.mode === 'single';
  const chartType = table.chartType || (isSingle ? 'bar' : 'stacked');

  if (isSingle && chartType === 'donut') {
    // Donut chart on left + legend on right
    const cx = x + Math.min(h * 0.48, w * 0.28) + 24;
    const cy = y + h / 2;
    const outerR = Math.min(h * 0.39, 145);
    const innerR = outerR * 0.54;
    const topItems = table.rows.slice(0, 8);
    const restSum = table.rows.slice(8).reduce((s, r) => s + r.rowTotal, 0);
    const slices = [
      ...topItems.map((r, i) => ({
        label: r.label,
        val: r.rowTotal,
        pct: r.rowPctOfSum,
        color: CHART_PALETTE[i % CHART_PALETTE.length],
      })),
      ...(restSum > 0
        ? [
            {
              label: `その他 (${table.rows.length - 8}項目)`,
              val: restSum,
              pct: table.grandCellSum > 0 ? Math.round((restSum / table.grandCellSum) * 1000) / 10 : 0,
              color: '#cbd5e1',
            },
          ]
        : []),
    ];
    const totalVal = Math.max(1, slices.reduce((s, sl) => s + sl.val, 0));
    let angle = -Math.PI / 2;
    for (const sl of slices) {
      const sweep = (sl.val / totalVal) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, outerR, angle, angle + sweep);
      ctx.closePath();
      ctx.fillStyle = sl.color;
      ctx.fill();
      angle += sweep;
    }
    ctx.beginPath();
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();

    ctx.fillStyle = '#64748b';
    ctx.font = `700 15px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(table.isRowMulti ? '延べ合計' : '合計', cx, cy - 18);
    ctx.fillStyle = '#0f172a';
    ctx.font = `800 28px ${FONT_STACK}`;
    ctx.fillText(table.grandCellSum.toLocaleString(), cx, cy + 10);
    if (table.isRowMulti) {
      ctx.fillStyle = '#1d4ed8';
      ctx.font = `700 14px ${FONT_STACK}`;
      ctx.fillText(`実施設 ${table.grandUniqueCount.toLocaleString()}件`, cx, cy + 38);
    }
    ctx.textAlign = 'left';

    // Legend on right
    const lx = cx + outerR + 40;
    const lyStart = y + 28;
    const colW = (x + w - lx - 20) / 2;
    slices.forEach((sl, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const ix = lx + col * colW;
      const iy = lyStart + row * 42;
      if (iy + 24 > y + h) return;
      ctx.fillStyle = sl.color;
      ctx.fillRect(ix, iy, 16, 16);
      ctx.fillStyle = '#0f172a';
      ctx.font = `700 15px ${FONT_STACK}`;
      ctx.textBaseline = 'top';
      ctx.fillText(truncateText(ctx, `${sl.label}  ${sl.val.toLocaleString()} (${sl.pct}%)`, colW - 28), ix + 24, iy);
    });
  } else if (isSingle) {
    // 1D Horizontal Bar Ranking
    const maxVal = Math.max(1, ...chartRows.map((r) => r.rowTotal));
    const labelW = Math.min(260, w * 0.25);
    const valW = 165;
    const barMaxW = w - pad * 2 - labelW - valW - 20;
    const rowStep = Math.min(34, (h - pad * 2) / Math.max(1, chartRows.length));
    const barH = Math.max(16, rowStep - 10);

    chartRows.forEach((r, i) => {
      const ry = y + pad + i * rowStep;
      const color = CHART_PALETTE[i % CHART_PALETTE.length];
      ctx.fillStyle = '#334155';
      ctx.font = `700 15px ${FONT_STACK}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(truncateText(ctx, `${i + 1}. ${r.label}`, labelW - 10), x + pad + labelW - 8, ry + barH / 2);

      const bx = x + pad + labelW + 6;
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.roundRect(bx, ry, barMaxW, barH, 5);
      ctx.fill();

      const bw = Math.max(6, (r.rowTotal / maxVal) * barMaxW);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(bx, ry, bw, barH, 5);
      ctx.fill();

      ctx.textAlign = 'left';
      ctx.fillStyle = '#0f172a';
      ctx.font = `800 15px ${FONT_STACK}`;
      const suffix = table.isRowMulti ? ` (保有${r.rowPctOfUnique}%)` : ` (${r.rowPctOfUnique}%)`;
      ctx.fillText(`${formatMetricVal(r.rowTotal, table.metric)}${suffix}`, bx + barMaxW + 10, ry + barH / 2);
    });
    ctx.textAlign = 'left';
  } else {
    // 2D Stacked or 100% Stacked Horizontal Bar
    const is100 = chartType === 'stacked100';
    const cols = table.cols.slice(0, 10);
    // Legend at top
    let legX = x + pad;
    const legY = y + 14;
    ctx.font = `700 13px ${FONT_STACK}`;
    ctx.textBaseline = 'top';
    for (let i = 0; i < cols.length; i++) {
      const lbl = cols[i].label;
      const tw = ctx.measureText(lbl).width + 26;
      if (legX + tw > x + w - pad) break;
      ctx.fillStyle = CHART_PALETTE[i % CHART_PALETTE.length];
      ctx.fillRect(legX, legY + 2, 12, 12);
      ctx.fillStyle = '#334155';
      ctx.fillText(lbl, legX + 16, legY);
      legX += tw + 8;
    }

    const barTop = y + 42;
    const availH = h - 56;
    const maxRowSum = Math.max(1, ...chartRows.map((r) => r.rowCellSum));
    const labelW = Math.min(230, w * 0.22);
    const valW = 140;
    const barMaxW = w - pad * 2 - labelW - valW - 18;
    const rowStep = Math.min(34, availH / Math.max(1, chartRows.length));
    const barH = Math.max(16, rowStep - 9);

    chartRows.forEach((r, i) => {
      const ry = barTop + i * rowStep;
      ctx.fillStyle = '#334155';
      ctx.font = `700 15px ${FONT_STACK}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(truncateText(ctx, r.label, labelW - 10), x + pad + labelW - 8, ry + barH / 2);

      const bx = x + pad + labelW + 6;
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(bx, ry, barMaxW, barH);

      const totalW = is100 ? barMaxW : (r.rowCellSum / maxRowSum) * barMaxW;
      let curX = bx;
      if (r.rowCellSum > 0) {
        cols.forEach((c, cIdx) => {
          const rv = r.rawCells[c.key] ?? 0;
          if (rv <= 0) return;
          const segW = (rv / r.rowCellSum) * totalW;
          ctx.fillStyle = CHART_PALETTE[cIdx % CHART_PALETTE.length];
          ctx.fillRect(curX, ry, segW, barH);
          curX += segW;
        });
      }

      ctx.textAlign = 'left';
      ctx.fillStyle = '#0f172a';
      ctx.font = `800 14px ${FONT_STACK}`;
      const lbl = table.isColMulti ? `延${r.rowCellSum} (実${r.rowRawCount})` : `${r.rowCellSum.toLocaleString()}`;
      ctx.fillText(lbl, bx + barMaxW + 10, ry + barH / 2);
    });
    ctx.textAlign = 'left';
  }
  ctx.restore();
}

export function renderCustomAnalyticsChartDataUrl(
  table: CustomAnalyticsTable,
  width: number,
  height: number
): string {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  drawAnalyticsChartOnCtx(ctx, table, 0, 0, width, height);
  return c.toDataURL('image/png');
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
  const firstPageRows = isPortrait ? 16 : 10;
  const nextPageRows = isPortrait ? 26 : 17;

  const chunks: CustomAnalyticsTable['rows'][] = [];
  if (table.rows.length <= firstPageRows) {
    chunks.push(table.rows);
  } else {
    chunks.push(table.rows.slice(0, firstPageRows));
    for (let i = firstPageRows; i < table.rows.length; i += nextPageRows) {
      chunks.push(table.rows.slice(i, i + nextPageRows));
    }
  }

  const chunkCount = Math.max(1, chunks.length);
  const out: string[] = [];

  const rowLabel = getAxisLabel(table.rowAxis);
  const colLabel = getAxisLabel(table.colAxis);
  const metricLabel = getMetricLabel(table.metric);
  const defaultTitle =
    table.mode === 'single' ? `${rowLabel}別 集計` : `${rowLabel} × ${colLabel} クロス集計`;

  chunks.forEach((slice, p) => {
    const pageNum = startPageNum + p;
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
      chunkCount > 1 ? `${title || defaultTitle}（${p + 1}/${chunkCount}）` : title || defaultTitle;
    const multiNote =
      table.isRowMulti || table.isColMulti
        ? ` ｜ 延べ合算 ${table.grandCellSum.toLocaleString()}・実施設 ${table.grandUniqueCount.toLocaleString()}施設`
        : ` ｜ 対象 ${table.grandUniqueCount.toLocaleString()}施設`;
    const sub =
      subtitle ||
      `指標: ${metricLabel} ｜ ${table.scopeLabel}${table.filterSummary ? ` ｜ 絞込: ${table.filterSummary}` : ''}${multiNote}`;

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

    const usableW = PAGE_W - PAD * 2;
    let ty = 148;

    // Draw visual chart on Page 1
    if (p === 0 && table.rows.length > 0) {
      const chartH = isPortrait ? 430 : 390;
      drawAnalyticsChartOnCtx(ctx, table, PAD, ty, usableW, chartH);
      ty += chartH + 24;
    }

    const headH = 48;
    const rowH = isPortrait ? 52 : 50;

    if (table.mode === 'single') {
      // 1D Table
      const colDefs = table.isRowMulti
        ? [
            { lbl: '順位', ratio: 0.06, align: 'center' as const },
            { lbl: rowLabel, ratio: 0.34, align: 'left' as const },
            { lbl: metricLabel, ratio: 0.16, align: 'right' as const },
            { lbl: '実施設保有率', ratio: 0.16, align: 'right' as const },
            { lbl: '延べ構成比', ratio: 0.14, align: 'right' as const },
            { lbl: '総病床数', ratio: 0.14, align: 'right' as const },
          ]
        : [
            { lbl: '順位', ratio: 0.08, align: 'center' as const },
            { lbl: rowLabel, ratio: 0.42, align: 'left' as const },
            { lbl: metricLabel, ratio: 0.18, align: 'right' as const },
            { lbl: '構成比', ratio: 0.16, align: 'right' as const },
            { lbl: '総病床数', ratio: 0.16, align: 'right' as const },
          ];
      const xs: number[] = [PAD];
      for (const cd of colDefs) xs.push(xs[xs.length - 1] + Math.round(usableW * cd.ratio));
      xs[xs.length - 1] = PAD + usableW;

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(PAD, ty, usableW, headH);
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 17px ${FONT_STACK}`;
      ctx.textBaseline = 'middle';
      colDefs.forEach((cd, i) => {
        if (cd.align === 'left') {
          ctx.textAlign = 'left';
          ctx.fillText(cd.lbl, xs[i] + 10, ty + headH / 2);
        } else if (cd.align === 'center') {
          ctx.textAlign = 'center';
          ctx.fillText(cd.lbl, (xs[i] + xs[i + 1]) / 2, ty + headH / 2);
        } else {
          ctx.textAlign = 'right';
          ctx.fillText(cd.lbl, xs[i + 1] - 10, ty + headH / 2);
        }
      });
      ctx.textAlign = 'left';

      const baseRank = p === 0 ? 0 : firstPageRows + (p - 1) * nextPageRows;
      slice.forEach((r, rIdx) => {
        const ry = ty + headH + rIdx * rowH;
        ctx.fillStyle = rIdx % 2 === 1 ? '#f8fafc' : '#ffffff';
        ctx.fillRect(PAD, ry, usableW, rowH);
        ctx.strokeStyle = '#e2e8f0';
        ctx.strokeRect(PAD, ry, usableW, rowH);

        const vals = table.isRowMulti
          ? [
              String(baseRank + rIdx + 1),
              r.label,
              formatMetricVal(r.rowTotal, table.metric),
              `${r.rowPctOfUnique}%`,
              `${r.rowPctOfSum}%`,
              r.rowBeds > 0 ? `${r.rowBeds.toLocaleString()}床` : '—',
            ]
          : [
              String(baseRank + rIdx + 1),
              r.label,
              formatMetricVal(r.rowTotal, table.metric),
              `${r.rowPctOfUnique}%`,
              r.rowBeds > 0 ? `${r.rowBeds.toLocaleString()}床` : '—',
            ];
        colDefs.forEach((cd, i) => {
          ctx.fillStyle = i === 2 ? '#0f172a' : i === 3 ? '#1e40af' : '#334155';
          ctx.font = `${i === 1 || i === 2 ? '800' : '600'} 16px ${FONT_STACK}`;
          if (cd.align === 'left') {
            ctx.textAlign = 'left';
            ctx.fillText(truncateText(ctx, vals[i], xs[i + 1] - xs[i] - 16), xs[i] + 10, ry + rowH / 2);
          } else if (cd.align === 'center') {
            ctx.textAlign = 'center';
            ctx.fillText(vals[i], (xs[i] + xs[i + 1]) / 2, ry + rowH / 2);
          } else {
            ctx.textAlign = 'right';
            ctx.fillText(vals[i], xs[i + 1] - 10, ry + rowH / 2);
          }
        });
        ctx.textAlign = 'left';
      });

      if (p === chunkCount - 1) {
        let fy = ty + headH + slice.length * rowH;
        if (table.isRowMulti) {
          // Row 1: Sum (延べ計)
          ctx.fillStyle = '#fef3c7';
          ctx.fillRect(PAD, fy, usableW, rowH);
          ctx.strokeStyle = '#f59e0b';
          ctx.strokeRect(PAD, fy, usableW, rowH);
          const sumVals = ['Σ', '延べ合計（各項目の合算）', table.grandCellSum.toLocaleString(), '—', '100.0%', '—'];
          colDefs.forEach((cd, i) => {
            ctx.fillStyle = '#78350f';
            ctx.font = `800 16px ${FONT_STACK}`;
            ctx.textAlign = cd.align;
            const px = cd.align === 'left' ? xs[i] + 10 : cd.align === 'center' ? (xs[i] + xs[i + 1]) / 2 : xs[i + 1] - 10;
            ctx.fillText(sumVals[i], px, fy + rowH / 2);
          });
          fy += rowH;
          // Row 2: Unique Facilities (実施設数)
          ctx.fillStyle = '#dbeafe';
          ctx.fillRect(PAD, fy, usableW, rowH);
          ctx.strokeStyle = '#3b82f6';
          ctx.strokeRect(PAD, fy, usableW, rowH);
          const uniqVals = [
            '実',
            '実施設数（重複除く）',
            table.grandUniqueCount.toLocaleString(),
            '100.0%',
            '—',
            `${table.totalBeds.toLocaleString()}床`,
          ];
          colDefs.forEach((cd, i) => {
            ctx.fillStyle = '#1e3a8a';
            ctx.font = `800 16px ${FONT_STACK}`;
            ctx.textAlign = cd.align;
            const px = cd.align === 'left' ? xs[i] + 10 : cd.align === 'center' ? (xs[i] + xs[i + 1]) / 2 : xs[i + 1] - 10;
            ctx.fillText(uniqVals[i], px, fy + rowH / 2);
          });
          ctx.textAlign = 'left';
        } else {
          ctx.fillStyle = '#e2e8f0';
          ctx.fillRect(PAD, fy, usableW, rowH);
          ctx.strokeStyle = '#94a3b8';
          ctx.strokeRect(PAD, fy, usableW, rowH);
          const totVals = ['計', '合計', formatMetricVal(table.grandTotal, table.metric), '100.0%', `${table.totalBeds.toLocaleString()}床`];
          colDefs.forEach((cd, i) => {
            ctx.fillStyle = '#0f172a';
            ctx.font = `800 16px ${FONT_STACK}`;
            ctx.textAlign = cd.align;
            const px = cd.align === 'left' ? xs[i] + 10 : cd.align === 'center' ? (xs[i] + xs[i + 1]) / 2 : xs[i + 1] - 10;
            ctx.fillText(totVals[i], px, fy + rowH / 2);
          });
          ctx.textAlign = 'left';
        }
      }
    } else {
      // 2D Crosstab Table
      const cols = table.cols.slice(0, isPortrait ? 7 : 12);
      const firstColW = Math.min(310, Math.max(190, Math.round(usableW * 0.19)));
      const totalColW = 110;
      const uniqColW = table.isColMulti ? 100 : 0;
      const remW = usableW - firstColW - totalColW - uniqColW;
      const eachColW = cols.length > 0 ? remW / cols.length : remW;

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(PAD, ty, usableW, headH);
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${cols.length > 9 ? 14 : 16}px ${FONT_STACK}`;
      ctx.textBaseline = 'middle';
      ctx.fillText(truncateText(ctx, `${rowLabel}＼${colLabel}`, firstColW - 14), PAD + 10, ty + headH / 2);

      cols.forEach((col, i) => {
        const cx = PAD + firstColW + i * eachColW;
        ctx.textAlign = 'right';
        ctx.fillText(truncateText(ctx, col.label, eachColW - 8), cx + eachColW - 8, ty + headH / 2);
      });

      const sumColX = PAD + usableW - uniqColW - totalColW;
      ctx.textAlign = 'right';
      ctx.fillText(table.isColMulti ? '延べ計' : '合計', sumColX + totalColW - 8, ty + headH / 2);
      if (table.isColMulti) {
        ctx.fillStyle = '#93c5fd';
        ctx.fillText('実施設', PAD + usableW - 8, ty + headH / 2);
      }
      ctx.textAlign = 'left';

      slice.forEach((r, rIdx) => {
        const ry = ty + headH + rIdx * rowH;
        ctx.fillStyle = rIdx % 2 === 1 ? '#f8fafc' : '#ffffff';
        ctx.fillRect(PAD, ry, usableW, rowH);
        ctx.strokeStyle = '#e2e8f0';
        ctx.strokeRect(PAD, ry, usableW, rowH);

        ctx.fillStyle = '#0f172a';
        ctx.font = `700 15px ${FONT_STACK}`;
        ctx.fillText(truncateText(ctx, r.label, firstColW - 14), PAD + 10, ry + rowH / 2);

        cols.forEach((col, cIdx) => {
          const val = r.cells[col.key] ?? 0;
          const cx = PAD + firstColW + cIdx * eachColW;
          if (val > 0) {
            const ratio = table.maxCell > 0 ? val / table.maxCell : 0;
            ctx.fillStyle = `rgba(37, 99, 235, ${(0.06 + ratio * 0.26).toFixed(2)})`;
            ctx.fillRect(cx + 1, ry + 1, eachColW - 2, rowH - 2);
          }
          ctx.fillStyle = val === 0 ? '#94a3b8' : '#0f172a';
          ctx.font = `${val > 0 ? '600' : '400'} ${cols.length > 9 ? 14 : 15}px ${FONT_STACK}`;
          ctx.textAlign = 'right';
          ctx.fillText(formatMetricVal(val, table.metric), cx + eachColW - 8, ry + rowH / 2);
        });

        ctx.fillStyle = '#fef3c7';
        ctx.fillRect(sumColX + 1, ry + 1, totalColW - 2, rowH - 2);
        ctx.fillStyle = '#0f172a';
        ctx.font = `800 15px ${FONT_STACK}`;
        ctx.textAlign = 'right';
        ctx.fillText(formatMetricVal(r.rowTotal, table.metric), sumColX + totalColW - 8, ry + rowH / 2);

        if (table.isColMulti) {
          ctx.fillStyle = '#eff6ff';
          ctx.fillRect(PAD + usableW - uniqColW + 1, ry + 1, uniqColW - 2, rowH - 2);
          ctx.fillStyle = '#1e3a8a';
          ctx.fillText(r.rowRawCount.toLocaleString(), PAD + usableW - 8, ry + rowH / 2);
        }
        ctx.textAlign = 'left';
      });

      if (p === chunkCount - 1) {
        let fy = ty + headH + slice.length * rowH;
        // Row 1: Column Sum (延べ計 / 列合計)
        ctx.fillStyle = '#fef3c7';
        ctx.fillRect(PAD, fy, usableW, rowH);
        ctx.strokeStyle = '#94a3b8';
        ctx.strokeRect(PAD, fy, usableW, rowH);
        ctx.fillStyle = '#0f172a';
        ctx.font = `800 15px ${FONT_STACK}`;
        ctx.fillText(table.isRowMulti ? '延べ計（列合算）' : '列合計', PAD + 10, fy + rowH / 2);
        cols.forEach((col, cIdx) => {
          const cx = PAD + firstColW + cIdx * eachColW;
          ctx.textAlign = 'right';
          ctx.fillText(formatMetricVal(col.colTotal, table.metric), cx + eachColW - 8, fy + rowH / 2);
        });
        ctx.textAlign = 'right';
        ctx.fillStyle = '#b45309';
        ctx.fillText(formatMetricVal(table.grandTotal, table.metric), sumColX + totalColW - 8, fy + rowH / 2);
        if (table.isColMulti) {
          ctx.fillStyle = '#1e3a8a';
          ctx.fillText(table.grandUniqueCount.toLocaleString(), PAD + usableW - 8, fy + rowH / 2);
        }
        ctx.textAlign = 'left';

        // Row 2: Unique Facilities (if multi-value)
        if (table.isRowMulti || table.isColMulti) {
          fy += rowH;
          ctx.fillStyle = '#dbeafe';
          ctx.fillRect(PAD, fy, usableW, rowH);
          ctx.strokeStyle = '#3b82f6';
          ctx.strokeRect(PAD, fy, usableW, rowH);
          ctx.fillStyle = '#1e3a8a';
          ctx.font = `800 15px ${FONT_STACK}`;
          ctx.fillText('実施設数（重複除）', PAD + 10, fy + rowH / 2);
          cols.forEach((col, cIdx) => {
            const cx = PAD + firstColW + cIdx * eachColW;
            ctx.textAlign = 'right';
            ctx.fillText(col.colRawCount.toLocaleString(), cx + eachColW - 8, fy + rowH / 2);
          });
          ctx.textAlign = 'right';
          ctx.fillText(`計 ${table.grandUniqueCount.toLocaleString()}施設`, PAD + usableW - 8, fy + rowH / 2);
          ctx.textAlign = 'left';
        }
      }
    }

    out.push(c.toDataURL('image/jpeg', 0.92));
  });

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
  const rowLabel = getAxisLabel(table.rowAxis);
  const colLabel = getAxisLabel(table.colAxis);
  const metricLabel = getMetricLabel(table.metric);
  const defaultTitle =
    table.mode === 'single' ? `${rowLabel}別 集計` : `${rowLabel} × ${colLabel} クロス集計`;

  const multiNote =
    table.isRowMulti || table.isColMulti
      ? ` ｜ 延べ合算 ${table.grandCellSum.toLocaleString()}・実施設 ${table.grandUniqueCount.toLocaleString()}施設`
      : ` ｜ 計 ${table.grandUniqueCount.toLocaleString()}施設`;
  const sub =
    subtitle ||
    `指標: ${metricLabel} ｜ ${table.scopeLabel}${table.filterSummary ? ` ｜ 絞込: ${table.filterSummary}` : ''}${multiNote}`;

  const firstPageRows = isPortrait ? 12 : 8;
  const nextPageRows = isPortrait ? 20 : 13;
  const chunks: CustomAnalyticsTable['rows'][] = [];
  if (table.rows.length <= firstPageRows) {
    chunks.push(table.rows);
  } else {
    chunks.push(table.rows.slice(0, firstPageRows));
    for (let i = firstPageRows; i < table.rows.length; i += nextPageRows) {
      chunks.push(table.rows.slice(i, i + nextPageRows));
    }
  }
  const chunkCount = Math.max(1, chunks.length);
  const totalW = W - 0.76;

  chunks.forEach((slice, p) => {
    const s = pptx.addSlide();
    s.background = { color: 'FFFFFF' };
    const heading =
      chunkCount > 1 ? `${title || defaultTitle}（${p + 1}/${chunkCount}）` : title || defaultTitle;
    addHeader(s, heading, sub);

    let tableY = isPortrait ? 1.02 : 0.96;

    // On first slide, embed rendered high-DPI chart image at top!
    if (p === 0 && table.rows.length > 0) {
      const chartH = isPortrait ? 3.2 : 2.55;
      const chartImg = renderCustomAnalyticsChartDataUrl(table, isPortrait ? 1200 : 1600, isPortrait ? 520 : 420);
      s.addImage({ data: chartImg, x: 0.38, y: tableY, w: totalW, h: chartH });
      tableY += chartH + 0.16;
    }

    if (table.mode === 'single') {
      const headerRow: PptxGenJS.TableRow = table.isRowMulti
        ? ['順位', rowLabel, metricLabel, '実施設保有率', '延べ構成比', '総病床数'].map((h, i) => ({
            text: h,
            options: { bold: true, color: 'FFFFFF', fill: { color: NAVY }, align: i === 1 ? 'left' : i === 0 ? 'center' : 'right' },
          }))
        : ['順位', rowLabel, metricLabel, '構成比', '総病床数'].map((h, i) => ({
            text: h,
            options: { bold: true, color: 'FFFFFF', fill: { color: NAVY }, align: i === 1 ? 'left' : i === 0 ? 'center' : 'right' },
          }));

      const baseRank = p === 0 ? 0 : firstPageRows + (p - 1) * nextPageRows;
      const bodyRows: PptxGenJS.TableRow[] = slice.map((r, idx) => {
        const bg = idx % 2 === 1 ? 'F8FAFC' : 'FFFFFF';
        const baseCells: PptxGenJS.TableRow = [
          { text: String(baseRank + idx + 1), options: { align: 'center', fill: { color: bg }, color: '64748B' } },
          { text: r.label, options: { bold: true, fill: { color: bg }, color: NAVY } },
          { text: formatMetricVal(r.rowTotal, table.metric), options: { align: 'right', bold: true, fill: { color: bg }, color: NAVY } },
          { text: `${r.rowPctOfUnique}%`, options: { align: 'right', bold: true, fill: { color: bg }, color: '1E40AF' } },
        ];
        if (table.isRowMulti) {
          baseCells.push({ text: `${r.rowPctOfSum}%`, options: { align: 'right', fill: { color: bg }, color: '475569' } });
        }
        baseCells.push({
          text: r.rowBeds > 0 ? `${r.rowBeds.toLocaleString()}床` : '—',
          options: { align: 'right', fill: { color: bg }, color: '475569' },
        });
        return baseCells;
      });

      if (p === chunkCount - 1) {
        if (table.isRowMulti) {
          bodyRows.push([
            { text: 'Σ', options: { align: 'center', bold: true, fill: { color: 'FEF3C7' }, color: '78350F' } },
            { text: '延べ合計（各項目の合算）', options: { bold: true, fill: { color: 'FEF3C7' }, color: '78350F' } },
            { text: table.grandCellSum.toLocaleString(), options: { align: 'right', bold: true, fill: { color: 'FEF3C7' }, color: '78350F' } },
            { text: '—', options: { align: 'right', fill: { color: 'FEF3C7' }, color: '92400E' } },
            { text: '100.0%', options: { align: 'right', bold: true, fill: { color: 'FEF3C7' }, color: '78350F' } },
            { text: '—', options: { align: 'right', fill: { color: 'FEF3C7' }, color: '92400E' } },
          ]);
          bodyRows.push([
            { text: '実', options: { align: 'center', bold: true, fill: { color: 'DBEAFE' }, color: '1E3A8A' } },
            { text: '実施設数（重複除く）', options: { bold: true, fill: { color: 'DBEAFE' }, color: '1E3A8A' } },
            { text: table.grandUniqueCount.toLocaleString(), options: { align: 'right', bold: true, fill: { color: 'DBEAFE' }, color: '1E3A8A' } },
            { text: '100.0%', options: { align: 'right', bold: true, fill: { color: 'DBEAFE' }, color: '1E3A8A' } },
            { text: '—', options: { align: 'right', fill: { color: 'DBEAFE' }, color: '1E3A8A' } },
            { text: `${table.totalBeds.toLocaleString()}床`, options: { align: 'right', bold: true, fill: { color: 'DBEAFE' }, color: '1E3A8A' } },
          ]);
        } else {
          bodyRows.push([
            { text: '計', options: { align: 'center', bold: true, fill: { color: 'E2E8F0' }, color: NAVY } },
            { text: '合計', options: { bold: true, fill: { color: 'E2E8F0' }, color: NAVY } },
            { text: formatMetricVal(table.grandTotal, table.metric), options: { align: 'right', bold: true, fill: { color: 'DBEAFE' }, color: '1D4ED8' } },
            { text: '100.0%', options: { align: 'right', bold: true, fill: { color: 'E2E8F0' }, color: NAVY } },
            { text: `${table.totalBeds.toLocaleString()}床`, options: { align: 'right', bold: true, fill: { color: 'E2E8F0' }, color: NAVY } },
          ]);
        }
      }

      const colW = table.isRowMulti
        ? [totalW * 0.06, totalW * 0.34, totalW * 0.16, totalW * 0.16, totalW * 0.14, totalW * 0.14]
        : [totalW * 0.08, totalW * 0.42, totalW * 0.18, totalW * 0.16, totalW * 0.16];

      s.addTable([headerRow, ...bodyRows], {
        x: 0.38,
        y: tableY,
        w: totalW,
        fontFace: FONT_JP,
        fontSize: 8.2,
        color: '1E293B',
        border: { type: 'solid', color: 'CBD5E1', pt: 0.5 },
        colW,
        rowH: 0.31,
        valign: 'middle',
      });
    } else {
      const cols = table.cols.slice(0, isPortrait ? 6 : 11);
      const headerRow: PptxGenJS.TableRow = [
        { text: `${rowLabel}＼${colLabel}`, options: { bold: true, color: 'FFFFFF', fill: { color: NAVY } } },
        ...cols.map((c) => ({
          text: c.label,
          options: { bold: true, color: 'FFFFFF', fill: { color: NAVY }, align: 'right' as const },
        })),
        {
          text: table.isColMulti ? '延べ計' : '合計',
          options: { bold: true, color: 'FFFFFF', fill: { color: '1E3A8A' }, align: 'right' as const },
        },
        ...(table.isColMulti
          ? [{ text: '実施設', options: { bold: true, color: 'BFDBFE', fill: { color: '172554' }, align: 'right' as const } }]
          : []),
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
            options: { align: 'right' as const, bold: true, fill: { color: 'FEF3C7' }, color: '78350F' },
          },
          ...(table.isColMulti
            ? [
                {
                  text: r.rowRawCount.toLocaleString(),
                  options: { align: 'right' as const, bold: true, fill: { color: 'EFF6FF' }, color: '1E3A8A' },
                },
              ]
            : []),
        ];
      });

      if (p === chunkCount - 1) {
        bodyRows.push([
          { text: table.isRowMulti ? '延べ計（列合算）' : '列合計', options: { bold: true, fill: { color: 'FEF3C7' }, color: '78350F' } },
          ...cols.map((c) => ({
            text: formatMetricVal(c.colTotal, table.metric),
            options: { align: 'right' as const, bold: true, fill: { color: 'FEF3C7' }, color: '78350F' },
          })),
          {
            text: formatMetricVal(table.grandTotal, table.metric),
            options: { align: 'right' as const, bold: true, fill: { color: 'FDE68A' }, color: '78350F' },
          },
          ...(table.isColMulti
            ? [{ text: table.grandUniqueCount.toLocaleString(), options: { align: 'right' as const, bold: true, fill: { color: 'DBEAFE' }, color: '1E3A8A' } }]
            : []),
        ]);
        if (table.isRowMulti || table.isColMulti) {
          bodyRows.push([
            { text: '実施設数（重複除）', options: { bold: true, fill: { color: 'DBEAFE' }, color: '1E3A8A' } },
            ...cols.map((c) => ({
              text: c.colRawCount.toLocaleString(),
              options: { align: 'right' as const, bold: true, fill: { color: 'DBEAFE' }, color: '1E3A8A' },
            })),
            {
              text: `${table.grandUniqueCount.toLocaleString()}施設`,
              options: { align: 'right' as const, bold: true, fill: { color: 'BFDBFE' }, color: '1E3A8A', colspan: table.isColMulti ? 2 : 1 },
            },
          ]);
        }
      }

      const firstW = Math.min(2.0, Math.max(1.2, totalW * 0.19));
      const sumW = 0.78;
      const uniqW = table.isColMulti ? 0.72 : 0;
      const eachW = cols.length > 0 ? (totalW - firstW - sumW - uniqW) / cols.length : totalW - firstW - sumW - uniqW;

      s.addTable([headerRow, ...bodyRows], {
        x: 0.38,
        y: tableY,
        w: totalW,
        fontFace: FONT_JP,
        fontSize: cols.length > 7 ? 7.0 : 8.0,
        color: '1E293B',
        border: { type: 'solid', color: 'CBD5E1', pt: 0.5 },
        colW: [firstW, ...cols.map(() => eachW), sumW, ...(table.isColMulti ? [uniqW] : [])],
        rowH: 0.3,
        valign: 'middle',
      });
    }
  });
}
