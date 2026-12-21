import { jsPDF } from 'jspdf';
import type { DatasetMeta, Facility, FilterState } from '../types/medical';
import { DEPT_GROUPS, WARD_ORDER } from '../constants/categories';
import { describeFilterSummary, formatDateJp, matchesStatus } from './filters';
import { renderMapSnapshotDataUrl, type WardsGeoJson } from './mapRenderer';
import type { ExportOptions } from './exportPptx';
import { getCustomAnalyticsPageCount, renderCustomAnalyticsPdfPages } from './exportCustomAnalytics';

const FONT_STACK = 'system-ui, -apple-system, "Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", sans-serif';

function makePageCanvas(pageW: number, pageH: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = pageW;
  c.height = pageH;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, pageW, pageH);
  return [c, ctx];
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(out + '…').width > maxW) {
    out = out.slice(0, -1);
  }
  return out + '…';
}

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = dataUrl;
  });
}

function drawPageChrome(
  ctx: CanvasRenderingContext2D,
  pageW: number,
  pageH: number,
  title: string,
  subtitle: string,
  meta: DatasetMeta,
  updatedJp: string,
  pageNum: number,
  totalPages: number
) {
  const pad = 52;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, pageW, 118);
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(0, 118, pageW, 8);

  ctx.fillStyle = '#ffffff';
  ctx.font = `800 32px ${FONT_STACK}`;
  ctx.textBaseline = 'top';
  ctx.fillText(truncateText(ctx, title, pageW - 360), pad, 20);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = `500 18px ${FONT_STACK}`;
  ctx.fillText(truncateText(ctx, subtitle, pageW - 360), pad, 72);

  ctx.fillStyle = '#93c5fd';
  ctx.font = `700 18px ${FONT_STACK}`;
  ctx.textAlign = 'right';
  ctx.fillText(meta.versionLabel, pageW - pad, 28);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = `600 16px ${FONT_STACK}`;
  ctx.fillText(`最終更新: ${updatedJp}`, pageW - pad, 64);
  ctx.textAlign = 'left';

  // Footer
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pad, pageH - 56);
  ctx.lineTo(pageW - pad, pageH - 56);
  ctx.stroke();

  ctx.fillStyle = '#64748b';
  ctx.font = `500 15px ${FONT_STACK}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(
    truncateText(ctx, `堺市 全医科医療機関マップ ｜ 最終更新: ${updatedJp} ｜ 出典: ${meta.sourceNote}`, pageW - 220),
    pad,
    pageH - 28
  );
  ctx.textAlign = 'right';
  ctx.fillText(`${pageNum} / ${totalPages}`, pageW - pad, pageH - 28);
  ctx.textAlign = 'left';
}

/**
 * A4横 (landscape) / A4縦 (portrait) の両方に完全最適化した高精細PDF資料を生成します。
 * 地図のみ・統計のみ・一覧のみ・表紙付フル資料のどの組み合わせにも対応。
 */
export async function generatePdfReport(
  filteredFacilities: Facility[],
  allFacilities: Facility[],
  wardsGeo: WardsGeoJson,
  meta: DatasetMeta,
  filter: FilterState,
  options: ExportOptions
): Promise<void> {
  const isPortrait = options.orientation === 'portrait';
  const PAGE_W = isPortrait ? 1448 : 2048;
  const PAGE_H = isPortrait ? 2048 : 1448;
  const updatedJp = formatDateJp(meta.updatedAt) || meta.updatedAt;
  const rowsPerPage = isPortrait ? 26 : 20;
  const pages: string[] = [];

  if (options.pages && options.pages.length > 0) {
    let totalPages = 0;
    for (const item of options.pages) {
      if (item.kind === 'seven_wards') {
        totalPages += WARD_ORDER.length;
      } else if (item.kind === 'custom_analytics') {
        if (item.analyticsTable) {
          totalPages += getCustomAnalyticsPageCount(item.analyticsTable, options.orientation);
        }
      } else if (item.kind === 'facility_list') {
        const facs = item.facilitiesSnapshot || filteredFacilities;
        const limit = item.maxListRows ?? options.maxListRows;
        const target = limit > 0 ? facs.slice(0, limit) : facs;
        totalPages += target.length > 0 ? Math.ceil(target.length / rowsPerPage) : 0;
      } else if (item.kind === 'bfr') {
        if (meta.bfrSummary?.reported && meta.bfrSummary?.needed2025) totalPages += 1;
      } else {
        totalPages += 1;
      }
    }
    if (totalPages === 0) {
      throw new Error('出力するページを1つ以上追加してください');
    }

    let currentPage = 0;
    for (const item of options.pages) {
      const itemFilter = item.filterSnapshot || filter;
      const itemFacs = item.facilitiesSnapshot || filteredFacilities;
      const itemSchoolGeo =
        itemFilter.schoolDistrictType === 'junior_high'
          ? options.juniorHighGeo || options.schoolDistrictGeo
          : options.elementaryGeo || options.schoolDistrictGeo;

      if (item.kind === 'custom_analytics') {
        if (!item.analyticsTable) continue;
        const customImgs = renderCustomAnalyticsPdfPages(
          item.analyticsTable,
          item.title,
          item.subtitle,
          meta,
          updatedJp,
          options.orientation,
          currentPage + 1,
          totalPages
        );
        pages.push(...customImgs);
        currentPage += customImgs.length;
      } else {
        const itemOpts: ExportOptions = {
          ...options,
          pages: undefined,
          title: item.title || options.title,
          subtitle: item.subtitle ?? item.filterDescSnapshot ?? options.subtitle,
          basemap: item.basemapSnapshot ?? options.basemap,
          showHospitalLabels: item.showHospitalLabelsSnapshot ?? options.showHospitalLabels,
          hazards: item.hazardsSnapshot ?? options.hazards,
          hazardOpacity: item.hazardOpacitySnapshot ?? options.hazardOpacity,
          hazardHighContrast: item.hazardHighContrastSnapshot ?? options.hazardHighContrast,
          wardColorFill: item.wardColorFillSnapshot ?? options.wardColorFill,
          schoolDistrictGeo: itemSchoolGeo,
          maxListRows: item.maxListRows ?? options.maxListRows,
          includeCover: item.kind === 'cover',
          includeMap: item.kind === 'map',
          includeSevenWards: item.kind === 'seven_wards',
          includeWardSummary: item.kind === 'ward_summary',
          includeDeptBreakdown: item.kind === 'dept_breakdown',
          includeBfrSlide: item.kind === 'bfr',
          includeCrossTabSlide: item.kind === 'crosstab',
          includeHazardBcpSlide: item.kind === 'hazard_bcp',
          includeFacilityList: item.kind === 'facility_list',
        };
        currentPage = await appendPdfPages(
          pages,
          itemFacs,
          allFacilities,
          wardsGeo,
          meta,
          itemFilter,
          itemOpts,
          currentPage,
          totalPages
        );
      }
    }
  } else {
    const listTarget = options.includeFacilityList
      ? options.maxListRows > 0
        ? filteredFacilities.slice(0, options.maxListRows)
        : filteredFacilities
      : [];
    const listPageCount = listTarget.length > 0 ? Math.ceil(listTarget.length / rowsPerPage) : 0;
    const hasStatsPage = options.includeWardSummary || options.includeDeptBreakdown;
    const hasPolicyPage = Boolean(options.includeBfrSlide || options.includeCrossTabSlide || options.includeHazardBcpSlide);
    const totalPages =
      (options.includeCover ? 1 : 0) +
      (options.includeMap ? 1 : 0) +
      (options.includeSevenWards ? WARD_ORDER.length : 0) +
      (hasStatsPage ? 1 : 0) +
      (hasPolicyPage ? 1 : 0) +
      listPageCount;

    if (totalPages === 0) {
      throw new Error('出力するセクションを1つ以上選択してください');
    }

    await appendPdfPages(pages, filteredFacilities, allFacilities, wardsGeo, meta, filter, options, 0, totalPages);
  }

  // Assemble A4 PDF (Portrait or Landscape)
  const pdf = new jsPDF({
    orientation: isPortrait ? 'portrait' : 'landscape',
    unit: 'mm',
    format: 'a4',
  });
  const pdfW = isPortrait ? 210 : 297;
  const pdfH = isPortrait ? 297 : 210;

  pages.forEach((imgData, idx) => {
    if (idx > 0) pdf.addPage('a4', isPortrait ? 'portrait' : 'landscape');
    pdf.addImage(imgData, 'JPEG', 0, 0, pdfW, pdfH, undefined, 'FAST');
  });

  const ds = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const orientSuffix = isPortrait ? 'A4tate' : 'A4yoko';
  pdf.save(`sakai_medical_map_${orientSuffix}_${ds}.pdf`);
}

async function appendPdfPages(
  pages: string[],
  filteredFacilities: Facility[],
  allFacilities: Facility[],
  wardsGeo: WardsGeoJson,
  meta: DatasetMeta,
  filter: FilterState,
  options: ExportOptions,
  startPage: number,
  totalPages: number
): Promise<number> {
  const isPortrait = options.orientation === 'portrait';
  const PAGE_W = isPortrait ? 1448 : 2048;
  const PAGE_H = isPortrait ? 2048 : 1448;
  const PAD = 52;

  const filterDesc = describeFilterSummary(filter);
  const updatedJp = formatDateJp(meta.updatedAt) || meta.updatedAt;
  const dateStr = new Date().toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' });

  const listTarget = options.includeFacilityList
    ? options.maxListRows > 0
      ? filteredFacilities.slice(0, options.maxListRows)
      : filteredFacilities
    : [];
  const rowsPerPage = isPortrait ? 26 : 20;
  const listPageCount = listTarget.length > 0 ? Math.ceil(listTarget.length / rowsPerPage) : 0;

  const hasStatsPage = options.includeWardSummary || options.includeDeptBreakdown;
  const hasPolicyPage = Boolean(options.includeBfrSlide || options.includeCrossTabSlide || options.includeHazardBcpSlide);

  let currentPage = startPage;
  const hospCount = filteredFacilities.filter((f) => f.type === '病院').length;
  const bedClinicCount = filteredFacilities.filter((f) => f.type === '有床診療所').length;
  const noBedClinicCount = filteredFacilities.length - hospCount - bedClinicCount;
  const suspCount = filteredFacilities.filter((f) => f.status === '休止').length;
  const totalBeds = filteredFacilities.reduce((s, f) => s + (f.total_beds || 0), 0);

  // ==================== OPTIONAL COVER PAGE ====================
  if (options.includeCover) {
    currentPage++;
    const [c, ctx] = makePageCanvas(PAGE_W, PAGE_H);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);

    if (isPortrait) {
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(0, 0, PAGE_W, 44);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(110, 260, 240, 14);
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 58px ${FONT_STACK}`;
      ctx.textBaseline = 'top';
      ctx.fillText(truncateText(ctx, options.title || '堺市 医療機関マップ資料', PAGE_W - 220), 110, 320);

      ctx.fillStyle = '#bfdbfe';
      ctx.font = `600 28px ${FONT_STACK}`;
      ctx.fillText(truncateText(ctx, options.subtitle || filterDesc, PAGE_W - 220), 110, 430);

      const kpis = [
        ['抽出医療機関数', `${filteredFacilities.length.toLocaleString()} 施設`, '#38bdf8'],
        ['病院 / 診療所', `病院 ${hospCount} ・ 診療所 ${filteredFacilities.length - hospCount}`, '#34d399'],
        ['有床診療所 / 総病床数', `有床 ${bedClinicCount} ・ ${totalBeds.toLocaleString()} 床`, '#fbbf24'],
        ['データ基準 / 最終更新', `${meta.versionLabel}（更新 ${updatedJp}）`, '#a78bfa'],
      ];
      kpis.forEach(([lbl, val, acc], i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const kx = 110 + col * 630;
        const ky = 620 + row * 250;
        ctx.fillStyle = '#1e293b';
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(kx, ky, 590, 210, 18);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = acc;
        ctx.fillRect(kx, ky, 590, 12);
        ctx.fillStyle = '#94a3b8';
        ctx.font = `600 22px ${FONT_STACK}`;
        ctx.fillText(lbl, kx + 32, ky + 42);
        ctx.fillStyle = '#ffffff';
        ctx.font = `800 32px ${FONT_STACK}`;
        ctx.fillText(truncateText(ctx, val, 526), kx + 32, ky + 102);
      });

      ctx.fillStyle = '#94a3b8';
      ctx.font = `500 22px ${FONT_STACK}`;
      ctx.fillText(`出力日: ${dateStr}${options.author ? ` ／ 作成: ${options.author}` : ''}`, 110, 1520);
      ctx.fillText(`データ更新日: ${updatedJp}（基準時点: ${meta.versionLabel}）`, 110, 1568);
      ctx.fillText(truncateText(ctx, `出典: ${meta.sourceNote}`, PAGE_W - 220), 110, 1616);
    } else {
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(0, 0, 48, PAGE_H);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(140, 240, 220, 14);
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 62px ${FONT_STACK}`;
      ctx.textBaseline = 'top';
      ctx.fillText(truncateText(ctx, options.title || '堺市 医療機関マップ資料', PAGE_W - 280), 140, 290);

      ctx.fillStyle = '#bfdbfe';
      ctx.font = `600 30px ${FONT_STACK}`;
      ctx.fillText(truncateText(ctx, options.subtitle || filterDesc, PAGE_W - 280), 140, 410);

      const kpis = [
        ['抽出医療機関数', `${filteredFacilities.length.toLocaleString()} 施設`, '#38bdf8'],
        ['病院 / 診療所', `${hospCount} / ${filteredFacilities.length - hospCount}`, '#34d399'],
        ['有床診 / 総病床数', `${bedClinicCount} / ${totalBeds.toLocaleString()}床`, '#fbbf24'],
        ['データ更新日', updatedJp, '#a78bfa'],
      ];
      kpis.forEach(([lbl, val, acc], i) => {
        const kx = 140 + i * 455;
        const ky = 590;
        ctx.fillStyle = '#1e293b';
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(kx, ky, 425, 220, 18);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = acc;
        ctx.fillRect(kx, ky, 425, 12);
        ctx.fillStyle = '#94a3b8';
        ctx.font = `600 22px ${FONT_STACK}`;
        ctx.fillText(lbl, kx + 28, ky + 40);
        ctx.fillStyle = '#ffffff';
        ctx.font = `800 34px ${FONT_STACK}`;
        ctx.fillText(truncateText(ctx, val, 370), kx + 28, ky + 104);
      });

      ctx.fillStyle = '#94a3b8';
      ctx.font = `500 22px ${FONT_STACK}`;
      ctx.fillText(`出力日: ${dateStr}${options.author ? ` ／ 作成: ${options.author}` : ''}`, 140, 1080);
      ctx.fillText(`データ基準日: ${meta.versionLabel} ／ 最終更新日: ${updatedJp}`, 140, 1128);
      ctx.fillText(truncateText(ctx, `出典: ${meta.sourceNote}`, PAGE_W - 280), 140, 1176);
    }

    pages.push(c.toDataURL('image/jpeg', 0.92));
  }

  // ==================== MAP PAGE ====================
  if (options.includeMap) {
    currentPage++;
    const mapUrl = await renderMapSnapshotDataUrl(filteredFacilities, wardsGeo, {
      width: isPortrait ? 1344 : 1440,
      height: isPortrait ? 1140 : 1070,
      selectedWard: filter.selectedWard,
      basemap: options.basemap,
      showHospitalLabels: options.showHospitalLabels,
      showWardLabels: true,
      hazards: options.hazards,
      hazardOpacity: options.hazardOpacity,
      hazardHighContrast: options.hazardHighContrast,
      wardColorFill: options.wardColorFill,
      schoolDistrictGeo: options.schoolDistrictGeo,
      selectedSchoolDistricts: filter.selectedSchoolDistricts,
      schoolDistrictType: filter.schoolDistrictType,
      choropleth: options.choropleth,
    });
    const mapImg = await loadImage(mapUrl);

    const [c, ctx] = makePageCanvas(PAGE_W, PAGE_H);
    drawPageChrome(
      ctx,
      PAGE_W,
      PAGE_H,
      options.title || '堺市 医療機関分布マップ',
      options.subtitle || filterDesc,
      meta,
      updatedJp,
      currentPage,
      totalPages
    );

    const statItems = [
      ['抽出施設 合計', `${filteredFacilities.length.toLocaleString()} 件`, '#1d4ed8'],
      ['病院', `${hospCount} 施設`, '#0f172a'],
      ['有床診療所', `${bedClinicCount} 施設`, '#0f172a'],
      ['無床診療所', `${noBedClinicCount} 施設`, '#0f172a'],
      ['うち休止中', `${suspCount} 施設`, '#b45309'],
      ['一般救急告示', `${filteredFacilities.filter((f) => f.tags.includes('emergency_general')).length} 施設`, '#dc2626'],
      ['透析実施・管理', `${filteredFacilities.filter((f) => f.tags.includes('dialysis')).length} 施設`, '#0d9488'],
      ['総病床数', `${totalBeds.toLocaleString()} 床`, '#0f172a'],
    ];

    if (isPortrait) {
      // Portrait: Large crisp map on top, 2-column summary + ward breakdown below
      ctx.drawImage(mapImg, PAD, 152, PAGE_W - PAD * 2, 1140);

      const boxY = 1318;
      const boxH = 620;
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(PAD, boxY, PAGE_W - PAD * 2, boxH, 16);
      ctx.fill();
      ctx.stroke();

      // Left column inside bottom card: KPI rows
      const leftX = PAD + 28;
      const colW = 630;
      ctx.fillStyle = '#0f172a';
      ctx.font = `800 24px ${FONT_STACK}`;
      ctx.textBaseline = 'top';
      ctx.fillText('抽出サマリー', leftX, boxY + 24);

      statItems.forEach(([k, v, col], idx) => {
        const ry = boxY + 68 + idx * 54;
        ctx.fillStyle = idx % 2 === 0 ? '#ffffff' : '#f1f5f9';
        ctx.fillRect(leftX, ry, colW, 46);
        ctx.fillStyle = '#475569';
        ctx.font = `600 19px ${FONT_STACK}`;
        ctx.textBaseline = 'middle';
        ctx.fillText(k, leftX + 16, ry + 23);
        ctx.fillStyle = col;
        ctx.font = `800 21px ${FONT_STACK}`;
        ctx.textAlign = 'right';
        ctx.fillText(v, leftX + colW - 16, ry + 23);
        ctx.textAlign = 'left';
      });

      // Right column inside bottom card: Ward counts bar chart
      const rightX = leftX + colW + 40;
      const rightW = PAGE_W - PAD - 28 - rightX;
      ctx.fillStyle = '#0f172a';
      ctx.font = `800 24px ${FONT_STACK}`;
      ctx.textBaseline = 'top';
      ctx.fillText('行政区別件数', rightX, boxY + 24);

      WARD_ORDER.forEach((w, idx) => {
        const cnt = filteredFacilities.filter((f) => f.ward === w).length;
        const wy = boxY + 74 + idx * 62;
        const pct = filteredFacilities.length ? cnt / filteredFacilities.length : 0;
        ctx.fillStyle = '#334155';
        ctx.font = `700 20px ${FONT_STACK}`;
        ctx.fillText(w, rightX, wy);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(rightX + 90, wy + 4, rightW - 190, 24);
        ctx.fillStyle = '#2563eb';
        ctx.fillRect(rightX + 90, wy + 4, Math.max(4, (rightW - 190) * pct), 24);
        ctx.fillStyle = '#0f172a';
        ctx.font = `800 20px ${FONT_STACK}`;
        ctx.textAlign = 'right';
        ctx.fillText(`${cnt}件`, rightX + rightW, wy);
        ctx.textAlign = 'left';
      });

      ctx.fillStyle = '#64748b';
      ctx.font = `500 16px ${FONT_STACK}`;
      ctx.fillText(
        `出力日: ${dateStr}${options.author ? ` ／ 作成: ${options.author}` : ''} ／ 条件: ${truncateText(ctx, filterDesc, 700)}`,
        PAD,
        1954
      );
    } else {
      // Landscape: Wide map on left, summary sidebar on right
      ctx.drawImage(mapImg, PAD, 152, 1430, 1062);
      const sx = 1510;
      const sw = PAGE_W - sx - PAD;
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(sx, 152, sw, 1062, 16);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.font = `800 25px ${FONT_STACK}`;
      ctx.textBaseline = 'top';
      ctx.fillText('抽出サマリー', sx + 24, 178);

      statItems.forEach(([k, v, col], idx) => {
        const ry = 224 + idx * 54;
        ctx.fillStyle = idx % 2 === 0 ? '#ffffff' : '#f1f5f9';
        ctx.fillRect(sx + 18, ry, sw - 36, 46);
        ctx.fillStyle = '#475569';
        ctx.font = `600 19px ${FONT_STACK}`;
        ctx.textBaseline = 'middle';
        ctx.fillText(k, sx + 30, ry + 23);
        ctx.fillStyle = col;
        ctx.font = `800 21px ${FONT_STACK}`;
        ctx.textAlign = 'right';
        ctx.fillText(v, sx + sw - 30, ry + 23);
        ctx.textAlign = 'left';
      });

      ctx.fillStyle = '#0f172a';
      ctx.font = `800 23px ${FONT_STACK}`;
      ctx.textBaseline = 'top';
      ctx.fillText('行政区別件数', sx + 24, 682);

      WARD_ORDER.forEach((w, idx) => {
        const cnt = filteredFacilities.filter((f) => f.ward === w).length;
        const wy = 724 + idx * 52;
        const pct = filteredFacilities.length ? cnt / filteredFacilities.length : 0;
        ctx.fillStyle = '#334155';
        ctx.font = `700 19px ${FONT_STACK}`;
        ctx.fillText(w, sx + 24, wy);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(sx + 104, wy + 4, sw - 208, 22);
        ctx.fillStyle = '#2563eb';
        ctx.fillRect(sx + 104, wy + 4, Math.max(4, (sw - 208) * pct), 22);
        ctx.fillStyle = '#0f172a';
        ctx.font = `700 19px ${FONT_STACK}`;
        ctx.textAlign = 'right';
        ctx.fillText(`${cnt}件`, sx + sw - 24, wy);
        ctx.textAlign = 'left';
      });

      ctx.fillStyle = '#64748b';
      ctx.font = `500 17px ${FONT_STACK}`;
      ctx.fillText(`出力日: ${dateStr}${options.author ? ` ／ 作成: ${options.author}` : ''}`, PAD, 1244);
      ctx.fillText(`絞り込み条件: ${filterDesc}`, PAD, 1278);
    }

    pages.push(c.toDataURL('image/jpeg', 0.92));
  }

  // ==================== 7-WARD INDIVIDUAL MAP PAGES ====================
  if (options.includeSevenWards) {
    for (const w of WARD_ORDER) {
      currentPage++;
      const wf = filteredFacilities.filter((f) => f.ward === w);
      const wHosp = wf.filter((f) => f.type === '病院').length;
      const wBeds = wf.reduce((s, f) => s + (f.total_beds || 0), 0);
      const pop = meta.population?.wards?.[w]?.total;
      const per100k = pop ? ((wf.length / pop) * 100000).toFixed(1) : '—';

      const wMapUrl = await renderMapSnapshotDataUrl(wf, wardsGeo, {
        width: isPortrait ? 1344 : 1440,
        height: isPortrait ? 1140 : 1070,
        selectedWard: w,
        basemap: options.basemap,
        showHospitalLabels: options.showHospitalLabels,
        showWardLabels: true,
        hazards: options.hazards,
        hazardOpacity: options.hazardOpacity,
        hazardHighContrast: options.hazardHighContrast,
        wardColorFill: options.wardColorFill,
        choropleth: options.choropleth,
      });
      const wMapImg = await loadImage(wMapUrl);

      const [c, ctx] = makePageCanvas(PAGE_W, PAGE_H);
      drawPageChrome(
        ctx,
        PAGE_W,
        PAGE_H,
        `堺市 ${w} 医療機関分布マップ`,
        `${filterDesc} ｜ ${w}: ${wf.length}施設（病院${wHosp}・病床計${wBeds.toLocaleString()}床${pop ? `・人口10万対 ${per100k}` : ''}）`,
        meta,
        updatedJp,
        currentPage,
        totalPages
      );

      const topHospitals = wf
        .filter((f) => f.type === '病院')
        .sort((a, b) => (b.total_beds || 0) - (a.total_beds || 0))
        .slice(0, 10);

      if (isPortrait) {
        ctx.drawImage(wMapImg, PAD, 152, PAGE_W - PAD * 2, 1140);
        const boxY = 1318;
        const boxH = 620;
        ctx.fillStyle = '#f8fafc';
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(PAD, boxY, PAGE_W - PAD * 2, boxH, 16);
        ctx.fill();
        ctx.stroke();

        const leftX = PAD + 28;
        ctx.fillStyle = '#0f172a';
        ctx.font = `800 24px ${FONT_STACK}`;
        ctx.textBaseline = 'top';
        ctx.fillText(`${w} 医療資源サマリー`, leftX, boxY + 24);

        const rows = [
          ['抽出施設数', `${wf.length} 施設`],
          ['病院 / 診療所', `${wHosp} / ${wf.length - wHosp}`],
          ['合計病床数', `${wBeds.toLocaleString()} 床`],
          ['区人口', pop ? `${pop.toLocaleString()} 人` : '—'],
          ['人口10万対 施設数', `${per100k} 件`],
        ];
        rows.forEach(([k, v], idx) => {
          const ry = boxY + 72 + idx * 58;
          ctx.fillStyle = idx % 2 === 0 ? '#ffffff' : '#f1f5f9';
          ctx.fillRect(leftX, ry, 540, 48);
          ctx.fillStyle = '#475569';
          ctx.font = `600 19px ${FONT_STACK}`;
          ctx.textBaseline = 'middle';
          ctx.fillText(k, leftX + 16, ry + 24);
          ctx.fillStyle = '#0f172a';
          ctx.font = `800 20px ${FONT_STACK}`;
          ctx.textAlign = 'right';
          ctx.fillText(v, leftX + 524, ry + 24);
          ctx.textAlign = 'left';
        });

        const rightX = leftX + 580;
        ctx.fillStyle = '#0f172a';
        ctx.font = `800 24px ${FONT_STACK}`;
        ctx.textBaseline = 'top';
        ctx.fillText(`${w}の主な病院`, rightX, boxY + 24);
        topHospitals.forEach((h, idx) => {
          ctx.fillStyle = '#334155';
          ctx.font = `600 18px ${FONT_STACK}`;
          ctx.fillText(truncateText(ctx, `・${h.name}（${h.total_beds || 0}床）`, PAGE_W - PAD - rightX - 24), rightX, boxY + 76 + idx * 46);
        });
      } else {
        ctx.drawImage(wMapImg, PAD, 152, 1430, 1062);
        const sx = 1510;
        const sw = PAGE_W - sx - PAD;
        ctx.fillStyle = '#f8fafc';
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(sx, 152, sw, 1062, 16);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#0f172a';
        ctx.font = `800 24px ${FONT_STACK}`;
        ctx.textBaseline = 'top';
        ctx.fillText(`${w} サマリー`, sx + 24, 178);

        const rows = [
          ['抽出施設', `${wf.length} 施設`],
          ['病院 / 診', `${wHosp} / ${wf.length - wHosp}`],
          ['病床計', `${wBeds.toLocaleString()} 床`],
          ['区人口', pop ? `${pop.toLocaleString()}人` : '—'],
          ['人口10万対', `${per100k} 件`],
        ];
        rows.forEach(([k, v], idx) => {
          const ry = 224 + idx * 54;
          ctx.fillStyle = idx % 2 === 0 ? '#ffffff' : '#f1f5f9';
          ctx.fillRect(sx + 18, ry, sw - 36, 46);
          ctx.fillStyle = '#475569';
          ctx.font = `600 18px ${FONT_STACK}`;
          ctx.textBaseline = 'middle';
          ctx.fillText(k, sx + 28, ry + 23);
          ctx.fillStyle = '#0f172a';
          ctx.font = `800 19px ${FONT_STACK}`;
          ctx.textAlign = 'right';
          ctx.fillText(v, sx + sw - 28, ry + 23);
          ctx.textAlign = 'left';
        });

        ctx.fillStyle = '#0f172a';
        ctx.font = `800 22px ${FONT_STACK}`;
        ctx.textBaseline = 'top';
        ctx.fillText(`${w}の主な病院`, sx + 24, 520);
        topHospitals.forEach((h, idx) => {
          ctx.fillStyle = '#334155';
          ctx.font = `600 17px ${FONT_STACK}`;
          ctx.fillText(truncateText(ctx, `・${h.name}（${h.total_beds || 0}床）`, sw - 44), sx + 24, 562 + idx * 46);
        });
      }

      pages.push(c.toDataURL('image/jpeg', 0.92));
    }
  }

  // ==================== STATISTICS PAGE (WARD &/OR DEPT) ====================
  if (hasStatsPage) {
    currentPage++;
    const [c, ctx] = makePageCanvas(PAGE_W, PAGE_H);
    const statsTitle =
      options.includeWardSummary && options.includeDeptBreakdown
        ? '行政区別・診療科別 集計分析'
        : options.includeWardSummary
        ? '行政区別 医療機関集計サマリー（堺市全7区）'
        : '診療科別 標榜医療機関数ランキング';

    drawPageChrome(ctx, PAGE_W, PAGE_H, statsTitle, filterDesc, meta, updatedJp, currentPage, totalPages);

    const baseData = allFacilities.filter((f) => matchesStatus(f, filter.statusFilter));
    let nextY = 152;

    if (options.includeWardSummary) {
      ctx.fillStyle = '#0f172a';
      ctx.font = `800 25px ${FONT_STACK}`;
      ctx.textBaseline = 'top';
      ctx.fillText('行政区別 医療機関数サマリー（堺市全7区）', PAD, nextY);
      nextY += 44;

      const cols = ['行政区', '全医科', '病院', '一般救急', '災害拠点/協力', '透析', '有床診', '在宅支援診', '抽出件数'];
      const ratios = [0, 0.1, 0.2, 0.29, 0.39, 0.54, 0.64, 0.74, 0.87, 1.0];
      const usableW = PAGE_W - PAD * 2;
      const colXs = ratios.map((r) => PAD + Math.round(usableW * r));

      const rowH = isPortrait ? 56 : 48;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(PAD, nextY, usableW, rowH);
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${isPortrait ? 18 : 19}px ${FONT_STACK}`;
      ctx.textBaseline = 'middle';
      cols.forEach((h, i) => {
        if (i === 0) {
          ctx.fillText(h, colXs[i] + 12, nextY + rowH / 2);
        } else {
          ctx.textAlign = 'right';
          ctx.fillText(h, colXs[i + 1] - 12, nextY + rowH / 2);
          ctx.textAlign = 'left';
        }
      });

      const tableRows = [
        ...WARD_ORDER.map((w) => {
          const wf = baseData.filter((f) => f.ward === w);
          const ff = filteredFacilities.filter((f) => f.ward === w);
          return [
            w,
            String(wf.length),
            String(wf.filter((f) => f.type === '病院').length),
            String(wf.filter((f) => f.tags.includes('emergency_general')).length),
            `${wf.filter((f) => f.tags.includes('disaster_base')).length} / ${wf.filter((f) => f.tags.includes('disaster_coop')).length}`,
            String(wf.filter((f) => f.tags.includes('dialysis')).length),
            String(wf.filter((f) => f.type === '有床診療所').length),
            String(wf.filter((f) => f.tags.includes('home_support_clinic')).length),
            String(ff.length),
          ];
        }),
        [
          '堺市合計',
          String(baseData.length),
          String(baseData.filter((f) => f.type === '病院').length),
          String(baseData.filter((f) => f.tags.includes('emergency_general')).length),
          `${baseData.filter((f) => f.tags.includes('disaster_base')).length} / ${baseData.filter((f) => f.tags.includes('disaster_coop')).length}`,
          String(baseData.filter((f) => f.tags.includes('dialysis')).length),
          String(baseData.filter((f) => f.type === '有床診療所').length),
          String(baseData.filter((f) => f.tags.includes('home_support_clinic')).length),
          String(filteredFacilities.length),
        ],
      ];

      tableRows.forEach((row, rIdx) => {
        const ry = nextY + rowH + rIdx * rowH;
        const isTotal = rIdx === tableRows.length - 1;
        ctx.fillStyle = isTotal ? '#eff6ff' : rIdx % 2 === 1 ? '#f8fafc' : '#ffffff';
        ctx.fillRect(PAD, ry, usableW, rowH);
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1;
        ctx.strokeRect(PAD, ry, usableW, rowH);

        row.forEach((val, cIdx) => {
          ctx.fillStyle = cIdx === 8 ? '#1d4ed8' : '#0f172a';
          ctx.font = `${isTotal || cIdx === 0 || cIdx === 8 ? '800' : '500'} ${isPortrait ? 18 : 19}px ${FONT_STACK}`;
          if (cIdx === 0) {
            ctx.fillText(val, colXs[cIdx] + 12, ry + rowH / 2);
          } else {
            ctx.textAlign = 'right';
            ctx.fillText(val, colXs[cIdx + 1] - 12, ry + rowH / 2);
            ctx.textAlign = 'left';
          }
        });
      });

      nextY += rowH * (tableRows.length + 1) + 46;
    }

    if (options.includeDeptBreakdown) {
      const deptOnly = !options.includeWardSummary;
      const limit = deptOnly ? 24 : isPortrait ? 18 : 18;
      ctx.fillStyle = '#0f172a';
      ctx.font = `800 25px ${FONT_STACK}`;
      ctx.textBaseline = 'top';
      ctx.fillText(`診療科別 標榜医療機関数（抽出対象・上位${limit}診療科）`, PAD, nextY);
      nextY += 48;

      const deptCounts = DEPT_GROUPS.map((g) => ({
        label: g.label,
        color: g.color,
        count: filteredFacilities.filter((f) => (f.dept_groups || []).includes(g.key)).length,
      }))
        .filter((d) => d.count > 0)
        .sort((a, b) => b.count - a.count)
        .slice(0, limit);

      const maxDept = Math.max(1, ...deptCounts.map((d) => d.count));

      if (isPortrait && !deptOnly) {
        // Portrait combined: 1 crisp wide column of 18 items
        const rowStep = Math.min(64, Math.floor((PAGE_H - 90 - nextY) / Math.max(1, deptCounts.length)));
        deptCounts.forEach((d, idx) => {
          const by = nextY + idx * rowStep;
          ctx.fillStyle = '#334155';
          ctx.font = `700 19px ${FONT_STACK}`;
          ctx.textBaseline = 'middle';
          ctx.fillText(truncateText(ctx, d.label, 300), PAD, by + rowStep / 2);
          const barX = PAD + 315;
          const barMaxW = PAGE_W - PAD - barX - 105;
          ctx.fillStyle = '#f1f5f9';
          ctx.fillRect(barX, by + (rowStep - 26) / 2, barMaxW, 26);
          ctx.fillStyle = d.color;
          ctx.fillRect(barX, by + (rowStep - 26) / 2, Math.max(6, (d.count / maxDept) * barMaxW), 26);
          ctx.fillStyle = '#0f172a';
          ctx.font = `800 19px ${FONT_STACK}`;
          ctx.fillText(`${d.count}件`, barX + barMaxW + 16, by + rowStep / 2);
        });
      } else {
        // Landscape OR portrait dept-only: 2 columns cleanly spaced
        const half = Math.ceil(deptCounts.length / 2);
        const colGap = 54;
        const colW = (PAGE_W - PAD * 2 - colGap) / 2;
        const rowStep = Math.min(72, Math.floor((PAGE_H - 96 - nextY) / Math.max(1, half)));

        deptCounts.forEach((d, idx) => {
          const col = idx < half ? 0 : 1;
          const row = idx % half;
          const bx = PAD + col * (colW + colGap);
          const by = nextY + row * rowStep;
          const lblW = Math.min(270, colW * 0.34);
          ctx.fillStyle = '#334155';
          ctx.font = `700 18px ${FONT_STACK}`;
          ctx.textBaseline = 'middle';
          ctx.fillText(truncateText(ctx, d.label, lblW), bx, by + rowStep / 2);

          const barX = bx + lblW + 12;
          const barMaxW = colW - lblW - 102;
          ctx.fillStyle = '#f1f5f9';
          ctx.fillRect(barX, by + (rowStep - 26) / 2, barMaxW, 26);
          ctx.fillStyle = d.color;
          ctx.fillRect(barX, by + (rowStep - 26) / 2, Math.max(6, (d.count / maxDept) * barMaxW), 26);

          ctx.fillStyle = '#0f172a';
          ctx.font = `800 18px ${FONT_STACK}`;
          ctx.fillText(`${d.count}件`, barX + barMaxW + 12, by + rowStep / 2);
        });
      }
    }

    pages.push(c.toDataURL('image/jpeg', 0.92));
  }

  // ==================== POLICY ANALYSIS PAGE (BFR / CROSSTAB / HAZARD BCP) ====================
  if (hasPolicyPage) {
    currentPage++;
    const [c, ctx] = makePageCanvas(PAGE_W, PAGE_H);
    drawPageChrome(
      ctx,
      PAGE_W,
      PAGE_H,
      '医療政策分析（病床機能・診療科クロス・災害BCP）',
      filterDesc,
      meta,
      updatedJp,
      currentPage,
      totalPages
    );
    const usableW = PAGE_W - PAD * 2;
    let ny = 152;
    const baseData = allFacilities.filter((f) => matchesStatus(f, filter.statusFilter));

    if (options.includeBfrSlide && meta.bfrSummary?.reported && meta.bfrSummary?.needed2025) {
      ctx.fillStyle = '#0f172a';
      ctx.font = `800 24px ${FONT_STACK}`;
      ctx.textBaseline = 'top';
      ctx.fillText(`病床機能報告（${meta.bfrSummary.fiscalYear}）vs 2025年必要病床数`, PAD, ny);
      ny += 40;
      const rep = meta.bfrSummary.reported;
      const need = meta.bfrSummary.needed2025;
      const bfrCards = [
        ['高度急性期', rep.highly_acute, need.highly_acute, '#ef4444'],
        ['急性期', rep.acute, need.acute, '#f97316'],
        ['回復期', rep.recovery, need.recovery, '#10b981'],
        ['慢性期', rep.chronic, need.chronic, '#3b82f6'],
      ] as const;
      const cw = (usableW - 48) / 4;
      bfrCards.forEach(([lbl, r, n, col], i) => {
        const cx = PAD + i * (cw + 16);
        const diff = r - n;
        ctx.fillStyle = '#f8fafc';
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(cx, ny, cw, 150, 12);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = col;
        ctx.fillRect(cx, ny, cw, 8);
        ctx.fillStyle = '#334155';
        ctx.font = `700 20px ${FONT_STACK}`;
        ctx.fillText(lbl, cx + 16, ny + 22);
        ctx.fillStyle = '#0f172a';
        ctx.font = `800 32px ${FONT_STACK}`;
        ctx.fillText(`${r.toLocaleString()}床`, cx + 16, ny + 56);
        ctx.fillStyle = diff >= 0 ? '#1d4ed8' : '#b45309';
        ctx.font = `700 18px ${FONT_STACK}`;
        ctx.fillText(`必要${n.toLocaleString()}床 (${diff >= 0 ? '+' : ''}${diff.toLocaleString()})`, cx + 16, ny + 106);
      });
      ny += 182;
    }

    if (options.includeHazardBcpSlide) {
      ctx.fillStyle = '#0f172a';
      ctx.font = `800 24px ${FONT_STACK}`;
      ctx.textBaseline = 'top';
      ctx.fillText('災害BCP：ハザード想定区域内 医療機関集計（行政区別）', PAD, ny);
      ny += 40;
      const cols = ['行政区', '洪水該当', '津波該当', 'うち病院', 'うち有床診', 'うち透析', '該当病床計'];
      const xs = [0, 0.14, 0.28, 0.42, 0.56, 0.7, 0.84, 1.0].map((r) => PAD + Math.round(usableW * r));
      const rh = 44;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(PAD, ny, usableW, rh);
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 18px ${FONT_STACK}`;
      ctx.textBaseline = 'middle';
      cols.forEach((h, i) => {
        if (i === 0) ctx.fillText(h, xs[i] + 10, ny + rh / 2);
        else {
          ctx.textAlign = 'right';
          ctx.fillText(h, xs[i + 1] - 10, ny + rh / 2);
          ctx.textAlign = 'left';
        }
      });
      WARD_ORDER.forEach((w, rIdx) => {
        const ry = ny + rh + rIdx * rh;
        const wh = baseData.filter((f) => f.ward === w && f.hazard && (f.hazard.flood || f.hazard.tsunami || f.hazard.landslide));
        const vals = [
          w,
          String(wh.filter((f) => f.hazard?.flood).length),
          String(wh.filter((f) => f.hazard?.tsunami).length),
          String(wh.filter((f) => f.type === '病院').length),
          String(wh.filter((f) => f.type === '有床診療所').length),
          String(wh.filter((f) => f.tags.includes('dialysis')).length),
          `${wh.reduce((s, f) => s + (f.total_beds || 0), 0).toLocaleString()}床`,
        ];
        ctx.fillStyle = rIdx % 2 === 1 ? '#f8fafc' : '#ffffff';
        ctx.fillRect(PAD, ry, usableW, rh);
        ctx.strokeStyle = '#e2e8f0';
        ctx.strokeRect(PAD, ry, usableW, rh);
        vals.forEach((v, cIdx) => {
          ctx.fillStyle = '#0f172a';
          ctx.font = `${cIdx === 0 || cIdx === 6 ? '800' : '500'} 18px ${FONT_STACK}`;
          if (cIdx === 0) ctx.fillText(v, xs[cIdx] + 10, ry + rh / 2);
          else {
            ctx.textAlign = 'right';
            ctx.fillText(v, xs[cIdx + 1] - 10, ry + rh / 2);
            ctx.textAlign = 'left';
          }
        });
      });
      ny += rh * (WARD_ORDER.length + 1) + 34;
    }

    if (options.includeCrossTabSlide && ny < PAGE_H - 360) {
      ctx.fillStyle = '#0f172a';
      ctx.font = `800 24px ${FONT_STACK}`;
      ctx.textBaseline = 'top';
      ctx.fillText('行政区 × 診療科 クロス集計（上位10診療科）', PAD, ny);
      ny += 40;
      const topDepts = DEPT_GROUPS.map((g) => ({
        g,
        counts: WARD_ORDER.map((w) => baseData.filter((f) => f.ward === w && (f.dept_groups || []).includes(g.key)).length),
      }))
        .map((x) => ({ ...x, sum: x.counts.reduce((a, b) => a + b, 0) }))
        .filter((x) => x.sum > 0)
        .sort((a, b) => b.sum - a.sum)
        .slice(0, 10);
      const cols = ['診療科', ...WARD_ORDER, '計'];
      const xs = [0, 0.24, 0.335, 0.43, 0.525, 0.62, 0.715, 0.81, 0.905, 1.0].map((r) => PAD + Math.round(usableW * r));
      const rh = Math.min(44, Math.floor((PAGE_H - 90 - ny) / (topDepts.length + 1)));
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(PAD, ny, usableW, rh);
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 17px ${FONT_STACK}`;
      ctx.textBaseline = 'middle';
      cols.forEach((h, i) => {
        if (i === 0) ctx.fillText(h, xs[i] + 10, ny + rh / 2);
        else {
          ctx.textAlign = 'right';
          ctx.fillText(h, xs[i + 1] - 10, ny + rh / 2);
          ctx.textAlign = 'left';
        }
      });
      topDepts.forEach((row, rIdx) => {
        const ry = ny + rh + rIdx * rh;
        ctx.fillStyle = rIdx % 2 === 1 ? '#f8fafc' : '#ffffff';
        ctx.fillRect(PAD, ry, usableW, rh);
        ctx.strokeStyle = '#e2e8f0';
        ctx.strokeRect(PAD, ry, usableW, rh);
        const vals = [row.g.shortLabel, ...row.counts.map(String), String(row.sum)];
        vals.forEach((v, cIdx) => {
          ctx.fillStyle = cIdx === vals.length - 1 ? '#1d4ed8' : '#0f172a';
          ctx.font = `${cIdx === 0 || cIdx === vals.length - 1 ? '800' : '500'} 17px ${FONT_STACK}`;
          if (cIdx === 0) ctx.fillText(v, xs[cIdx] + 10, ry + rh / 2);
          else {
            ctx.textAlign = 'right';
            ctx.fillText(v, xs[cIdx + 1] - 10, ry + rh / 2);
            ctx.textAlign = 'left';
          }
        });
      });
    }

    pages.push(c.toDataURL('image/jpeg', 0.92));
  }

  // ==================== FACILITY LIST PAGES ====================
  for (let p = 0; p < listPageCount; p++) {
    currentPage++;
    const slice = listTarget.slice(p * rowsPerPage, (p + 1) * rowsPerPage);
    const [c, ctx] = makePageCanvas(PAGE_W, PAGE_H);
    drawPageChrome(
      ctx,
      PAGE_W,
      PAGE_H,
      `対象医療機関一覧（${p + 1} / ${listPageCount}）`,
      `${filterDesc}（全${filteredFacilities.length}件中 ${listTarget.length}件を掲載）`,
      meta,
      updatedJp,
      currentPage,
      totalPages
    );

    const usableW = PAGE_W - PAD * 2;
    const hy = 152;
    const headH = 46;
    const rowH = isPortrait ? 68 : 58;

    if (isPortrait) {
      // Portrait 5-column layout
      const colHeaders = ['区', '医療機関名・区分', '主な診療科', '指定区分・機能', '所在地・電話'];
      const xs = [0, 0.08, 0.34, 0.56, 0.76, 1.0].map((r) => PAD + Math.round(usableW * r));

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(PAD, hy, usableW, headH);
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 18px ${FONT_STACK}`;
      ctx.textBaseline = 'middle';
      colHeaders.forEach((h, i) => ctx.fillText(h, xs[i] + 8, hy + headH / 2));

      slice.forEach((f, idx) => {
        const ry = hy + headH + idx * rowH;
        const isSusp = f.status === '休止';
        ctx.fillStyle = isSusp ? '#fef3c7' : idx % 2 === 1 ? '#f8fafc' : '#ffffff';
        ctx.fillRect(PAD, ry, usableW, rowH);
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1;
        ctx.strokeRect(PAD, ry, usableW, rowH);

        const depts = (f.departments || []).join('・') || '—';
        const lbls = (f.labels || []).join('／') || '—';
        const addrShort = f.address.replace(/^堺市/, '');

        ctx.fillStyle = '#0f172a';
        ctx.font = `700 17px ${FONT_STACK}`;
        ctx.fillText(f.ward, xs[0] + 8, ry + rowH / 2);

        ctx.fillStyle = '#0f172a';
        ctx.font = `700 17px ${FONT_STACK}`;
        ctx.fillText(truncateText(ctx, `${isSusp ? '【休止】' : ''}${f.name}`, xs[2] - xs[1] - 16), xs[1] + 8, ry + 22);
        ctx.fillStyle = '#64748b';
        ctx.font = `500 15px ${FONT_STACK}`;
        ctx.fillText(`${f.type}${f.total_beds ? ` ・ ${f.total_beds}床` : '（無床）'}`, xs[1] + 8, ry + 48);

        ctx.fillStyle = '#334155';
        ctx.font = `500 15px ${FONT_STACK}`;
        ctx.fillText(truncateText(ctx, depts, xs[3] - xs[2] - 16), xs[2] + 8, ry + rowH / 2);

        ctx.fillStyle = '#1e40af';
        ctx.font = `600 15px ${FONT_STACK}`;
        ctx.fillText(truncateText(ctx, lbls, xs[4] - xs[3] - 16), xs[3] + 8, ry + rowH / 2);

        ctx.fillStyle = '#334155';
        ctx.font = `500 14.5px ${FONT_STACK}`;
        ctx.fillText(truncateText(ctx, addrShort, xs[5] - xs[4] - 16), xs[4] + 8, ry + 22);
        ctx.fillStyle = '#1d4ed8';
        ctx.font = `600 14.5px ${FONT_STACK}`;
        ctx.fillText(f.tel || '', xs[4] + 8, ry + 48);
      });
    } else {
      // Landscape 6-column layout
      const colHeaders = ['区', '医療機関名', '区分/病床', '主な診療科', '指定区分・機能', '所在地・電話'];
      const xs = [52, 162, 572, 752, 1172, 1552, PAGE_W - 52];

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(PAD, hy, usableW, headH);
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 19px ${FONT_STACK}`;
      ctx.textBaseline = 'middle';
      colHeaders.forEach((h, i) => ctx.fillText(h, xs[i] + 10, hy + headH / 2));

      slice.forEach((f, idx) => {
        const ry = hy + headH + idx * rowH;
        const isSusp = f.status === '休止';
        ctx.fillStyle = isSusp ? '#fef3c7' : idx % 2 === 1 ? '#f8fafc' : '#ffffff';
        ctx.fillRect(PAD, ry, usableW, rowH);
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1;
        ctx.strokeRect(PAD, ry, usableW, rowH);

        const depts = (f.departments || []).join('・') || '—';
        const lbls = (f.labels || []).join('／') || '—';
        const addrShort = f.address.replace(/^堺市/, '');

        ctx.fillStyle = '#0f172a';
        ctx.font = `700 18px ${FONT_STACK}`;
        ctx.fillText(f.ward, xs[0] + 10, ry + rowH / 2);

        ctx.font = `700 18px ${FONT_STACK}`;
        ctx.fillText(truncateText(ctx, `${isSusp ? '【休止】' : ''}${f.name}`, xs[2] - xs[1] - 18), xs[1] + 10, ry + rowH / 2);

        ctx.font = `500 17px ${FONT_STACK}`;
        ctx.fillStyle = '#334155';
        ctx.fillText(f.type, xs[2] + 10, ry + 20);
        ctx.fillStyle = '#64748b';
        ctx.font = `500 15px ${FONT_STACK}`;
        ctx.fillText(f.total_beds ? `${f.total_beds}床` : '無床', xs[2] + 10, ry + 42);

        ctx.fillStyle = '#334155';
        ctx.font = `500 16px ${FONT_STACK}`;
        ctx.fillText(truncateText(ctx, depts, xs[4] - xs[3] - 18), xs[3] + 10, ry + rowH / 2);

        ctx.fillStyle = '#1e40af';
        ctx.font = `600 16px ${FONT_STACK}`;
        ctx.fillText(truncateText(ctx, lbls, xs[5] - xs[4] - 18), xs[4] + 10, ry + rowH / 2);

        ctx.fillStyle = '#334155';
        ctx.font = `500 15px ${FONT_STACK}`;
        ctx.fillText(truncateText(ctx, addrShort, xs[6] - xs[5] - 18), xs[5] + 10, ry + 20);
        ctx.fillStyle = '#1d4ed8';
        ctx.font = `600 15px ${FONT_STACK}`;
        ctx.fillText(f.tel || '', xs[5] + 10, ry + 42);
      });
    }

    pages.push(c.toDataURL('image/jpeg', 0.9));
  }

  return currentPage;
}
