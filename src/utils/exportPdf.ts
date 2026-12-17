import { jsPDF } from 'jspdf';
import type { DatasetMeta, Facility, FilterState } from '../types/medical';
import { DEPT_GROUPS, WARD_ORDER } from '../constants/categories';
import { describeFilterSummary } from './filters';
import { renderMapSnapshotDataUrl, type WardsGeoJson } from './mapRenderer';
import type { ExportOptions } from './exportPptx';

const FONT_STACK = 'system-ui, -apple-system, "Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", sans-serif';

// A4 Landscape at crisp ~175 DPI (2048 x 1448 px)
const PAGE_W = 2048;
const PAGE_H = 1448;

function makePageCanvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = PAGE_W;
  c.height = PAGE_H;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  return [c, ctx];
}

function drawPageChrome(
  ctx: CanvasRenderingContext2D,
  title: string,
  subtitle: string,
  meta: DatasetMeta,
  pageNum: number,
  totalPages: number
) {
  // Header bar
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, PAGE_W, 118);
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(0, 118, PAGE_W, 8);

  ctx.fillStyle = '#ffffff';
  ctx.font = `800 34px ${FONT_STACK}`;
  ctx.textBaseline = 'top';
  ctx.fillText(title, 56, 22);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = `500 20px ${FONT_STACK}`;
  ctx.fillText(subtitle.slice(0, 92), 56, 72);

  ctx.fillStyle = '#93c5fd';
  ctx.font = `700 20px ${FONT_STACK}`;
  ctx.textAlign = 'right';
  ctx.fillText(meta.versionLabel, PAGE_W - 56, 44);
  ctx.textAlign = 'left';

  // Footer
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(56, PAGE_H - 58);
  ctx.lineTo(PAGE_W - 56, PAGE_H - 58);
  ctx.stroke();

  ctx.fillStyle = '#64748b';
  ctx.font = `500 17px ${FONT_STACK}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(`堺市 全医科医療機関マップ ｜ 出典: ${meta.sourceNote}`, 56, PAGE_H - 30);
  ctx.textAlign = 'right';
  ctx.fillText(`${pageNum} / ${totalPages}`, PAGE_W - 56, PAGE_H - 30);
  ctx.textAlign = 'left';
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

/**
 * 日本語テキストを崩さず高精細に描画する A4横 PDF 資料を生成してダウンロードします。
 */
export async function generatePdfReport(
  filteredFacilities: Facility[],
  allFacilities: Facility[],
  wardsGeo: WardsGeoJson,
  meta: DatasetMeta,
  filter: FilterState,
  options: ExportOptions
): Promise<void> {
  const filterDesc = describeFilterSummary(filter);
  const pages: string[] = [];

  const listTarget = options.includeFacilityList
    ? options.maxListRows > 0
      ? filteredFacilities.slice(0, options.maxListRows)
      : filteredFacilities
    : [];
  const rowsPerPage = 20;
  const listPageCount = listTarget.length > 0 ? Math.ceil(listTarget.length / rowsPerPage) : 0;

  const totalPages =
    (options.includeMap ? 1 : 0) +
    (options.includeWardSummary || options.includeDeptBreakdown ? 1 : 0) +
    listPageCount;

  if (totalPages === 0) {
    throw new Error('出力するセクションを1つ以上選択してください');
  }

  let currentPage = 0;

  // ==================== PAGE 1: MAP & EXECUTIVE KPI ====================
  if (options.includeMap) {
    currentPage++;
    const mapUrl = await renderMapSnapshotDataUrl(filteredFacilities, wardsGeo, {
      width: 1520,
      height: 1120,
      selectedWard: filter.selectedWard,
      basemap: options.basemap,
      showHospitalLabels: options.showHospitalLabels,
      showWardLabels: true,
    });
    const mapImg = await loadImage(mapUrl);

    const [c, ctx] = makePageCanvas();
    drawPageChrome(
      ctx,
      options.title || '堺市 医療機関マップ資料',
      options.subtitle || filterDesc,
      meta,
      currentPage,
      totalPages
    );

    // Draw Map Image
    ctx.drawImage(mapImg, 56, 152, 1420, 1046);
    // Right sidebar summary
    const sx = 1506;
    const sw = PAGE_W - sx - 56;
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(sx, 152, sw, 1046, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = `800 26px ${FONT_STACK}`;
    ctx.textBaseline = 'top';
    ctx.fillText('抽出サマリー', sx + 28, 182);

    const hospCount = filteredFacilities.filter((f) => f.type === '病院').length;
    const bedClinicCount = filteredFacilities.filter((f) => f.type === '有床診療所').length;
    const noBedClinicCount = filteredFacilities.length - hospCount - bedClinicCount;
    const totalBeds = filteredFacilities.reduce((s, f) => s + (f.total_beds || 0), 0);

    const statItems = [
      ['抽出施設 合計', `${filteredFacilities.length.toLocaleString()} 件`, '#1d4ed8'],
      ['病院', `${hospCount} 施設`, '#0f172a'],
      ['有床診療所', `${bedClinicCount} 施設`, '#0f172a'],
      ['無床診療所', `${noBedClinicCount} 施設`, '#0f172a'],
      ['一般救急告示病院', `${filteredFacilities.filter((f) => f.tags.includes('emergency_general')).length} 施設`, '#dc2626'],
      ['透析実施・管理', `${filteredFacilities.filter((f) => f.tags.includes('dialysis')).length} 施設`, '#0d9488'],
      ['在宅療養支援診', `${filteredFacilities.filter((f) => f.tags.includes('home_support_clinic')).length} 施設`, '#0f172a'],
      ['総病床数', `${totalBeds.toLocaleString()} 床`, '#0f172a'],
    ];

    statItems.forEach(([k, v, col], idx) => {
      const ry = 232 + idx * 58;
      ctx.fillStyle = idx % 2 === 0 ? '#ffffff' : '#f1f5f9';
      ctx.fillRect(sx + 20, ry, sw - 40, 48);
      ctx.fillStyle = '#475569';
      ctx.font = `600 20px ${FONT_STACK}`;
      ctx.textBaseline = 'middle';
      ctx.fillText(k, sx + 34, ry + 24);
      ctx.fillStyle = col;
      ctx.font = `800 22px ${FONT_STACK}`;
      ctx.textAlign = 'right';
      ctx.fillText(v, sx + sw - 34, ry + 24);
      ctx.textAlign = 'left';
    });

    // Ward counts list
    ctx.fillStyle = '#0f172a';
    ctx.font = `800 24px ${FONT_STACK}`;
    ctx.textBaseline = 'top';
    ctx.fillText('行政区別件数', sx + 28, 725);

    WARD_ORDER.forEach((w, idx) => {
      const cnt = filteredFacilities.filter((f) => f.ward === w).length;
      const wy = 770 + idx * 46;
      const pct = filteredFacilities.length ? cnt / filteredFacilities.length : 0;
      ctx.fillStyle = '#334155';
      ctx.font = `700 20px ${FONT_STACK}`;
      ctx.fillText(w, sx + 28, wy);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(sx + 110, wy + 4, sw - 220, 20);
      ctx.fillStyle = '#2563eb';
      ctx.fillRect(sx + 110, wy + 4, Math.max(4, (sw - 220) * pct), 20);
      ctx.fillStyle = '#0f172a';
      ctx.font = `700 20px ${FONT_STACK}`;
      ctx.textAlign = 'right';
      ctx.fillText(`${cnt}件`, sx + sw - 28, wy);
      ctx.textAlign = 'left';
    });

    // Author / date stamp
    const dateStr = new Date().toLocaleDateString('ja-JP');
    ctx.fillStyle = '#64748b';
    ctx.font = `500 17px ${FONT_STACK}`;
    ctx.fillText(
      `出力日: ${dateStr}${options.author ? ` ／ 作成: ${options.author}` : ''}`,
      56,
      1235
    );
    ctx.fillText(`絞り込み条件: ${filterDesc}`, 56, 1268);

    pages.push(c.toDataURL('image/jpeg', 0.92));
  }

  // ==================== PAGE 2: WARD & DEPARTMENT ANALYTICS ====================
  if (options.includeWardSummary || options.includeDeptBreakdown) {
    currentPage++;
    const [c, ctx] = makePageCanvas();
    drawPageChrome(ctx, '行政区別・診療科別 集計分析', filterDesc, meta, currentPage, totalPages);

    const baseData = allFacilities.filter((f) => filter.includeSuspended || f.status !== '休止');

    // Left/Top: Ward summary table
    ctx.fillStyle = '#0f172a';
    ctx.font = `800 26px ${FONT_STACK}`;
    ctx.textBaseline = 'top';
    ctx.fillText('1. 行政区別 医療機関数サマリー（堺市全7区）', 56, 152);

    const cols = ['行政区', '全医科', '病院', '一般救急', '災害拠点/協力', '透析実施', '有床診', '在宅支援診', '抽出件数'];
    const colXs = [56, 230, 400, 560, 740, 990, 1180, 1360, 1590, 1992];

    const headerY = 198;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(56, headerY, PAGE_W - 112, 48);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 20px ${FONT_STACK}`;
    ctx.textBaseline = 'middle';
    cols.forEach((h, i) => {
      if (i === 0) {
        ctx.fillText(h, colXs[i] + 14, headerY + 24);
      } else {
        ctx.textAlign = 'right';
        ctx.fillText(h, colXs[i + 1] - 14, headerY + 24);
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
      const ry = headerY + 48 + rIdx * 48;
      const isTotal = rIdx === tableRows.length - 1;
      ctx.fillStyle = isTotal ? '#eff6ff' : rIdx % 2 === 1 ? '#f8fafc' : '#ffffff';
      ctx.fillRect(56, ry, PAGE_W - 112, 48);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.strokeRect(56, ry, PAGE_W - 112, 48);

      row.forEach((val, cIdx) => {
        ctx.fillStyle = cIdx === 8 ? '#1d4ed8' : '#0f172a';
        ctx.font = `${isTotal || cIdx === 0 || cIdx === 8 ? '800' : '500'} 20px ${FONT_STACK}`;
        if (cIdx === 0) {
          ctx.fillText(val, colXs[cIdx] + 14, ry + 24);
        } else {
          ctx.textAlign = 'right';
          ctx.fillText(val, colXs[cIdx + 1] - 14, ry + 24);
          ctx.textAlign = 'left';
        }
      });
    });

    // Bottom: Department Horizontal Bar Chart (2 columns of 10 = top 20 departments)
    ctx.fillStyle = '#0f172a';
    ctx.font = `800 26px ${FONT_STACK}`;
    ctx.textBaseline = 'top';
    ctx.fillText('2. 診療科別 標榜医療機関数（抽出対象・上位18診療科）', 56, 668);

    const deptCounts = DEPT_GROUPS.map((g) => ({
      label: g.label,
      color: g.color,
      count: filteredFacilities.filter((f) => (f.dept_groups || []).includes(g.key)).length,
    }))
      .filter((d) => d.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 18);

    const maxDept = Math.max(1, ...deptCounts.map((d) => d.count));
    deptCounts.forEach((d, idx) => {
      const col = idx < 9 ? 0 : 1;
      const row = idx % 9;
      const bx = 56 + col * 990;
      const by = 720 + row * 68;
      ctx.fillStyle = '#334155';
      ctx.font = `700 20px ${FONT_STACK}`;
      ctx.textBaseline = 'middle';
      ctx.fillText(truncateText(ctx, d.label, 280), bx, by + 22);

      const barX = bx + 295;
      const barMaxW = 540;
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(barX, by + 8, barMaxW, 28);
      ctx.fillStyle = d.color;
      ctx.fillRect(barX, by + 8, Math.max(6, (d.count / maxDept) * barMaxW), 28);

      ctx.fillStyle = '#0f172a';
      ctx.font = `800 20px ${FONT_STACK}`;
      ctx.fillText(`${d.count}件`, barX + barMaxW + 16, by + 22);
    });

    pages.push(c.toDataURL('image/jpeg', 0.92));
  }

  // ==================== PAGE 3+: FACILITY LIST TABLES ====================
  for (let p = 0; p < listPageCount; p++) {
    currentPage++;
    const slice = listTarget.slice(p * rowsPerPage, (p + 1) * rowsPerPage);
    const [c, ctx] = makePageCanvas();
    drawPageChrome(
      ctx,
      `対象医療機関一覧（${p + 1} / ${listPageCount}）`,
      `${filterDesc}（全${filteredFacilities.length}件中 ${listTarget.length}件を掲載）`,
      meta,
      currentPage,
      totalPages
    );

    const colHeaders = ['区', '医療機関名', '区分/病床', '主な診療科', '指定区分・機能', '所在地・電話'];
    const xs = [56, 166, 576, 756, 1176, 1556, 1992];

    const hy = 152;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(56, hy, PAGE_W - 112, 46);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 19px ${FONT_STACK}`;
    ctx.textBaseline = 'middle';
    colHeaders.forEach((h, i) => ctx.fillText(h, xs[i] + 10, hy + 23));

    slice.forEach((f, idx) => {
      const ry = hy + 46 + idx * 58;
      ctx.fillStyle = idx % 2 === 1 ? '#f8fafc' : '#ffffff';
      ctx.fillRect(56, ry, PAGE_W - 112, 58);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.strokeRect(56, ry, PAGE_W - 112, 58);

      const depts = (f.departments || []).join('・') || '—';
      const lbls = (f.labels || []).join('／') || '—';
      const addrShort = f.address.replace(/^堺市/, '');

      ctx.fillStyle = '#0f172a';
      ctx.font = `700 18px ${FONT_STACK}`;
      ctx.fillText(f.ward, xs[0] + 10, ry + 29);

      ctx.font = `700 18px ${FONT_STACK}`;
      ctx.fillText(truncateText(ctx, f.name, xs[2] - xs[1] - 18), xs[1] + 10, ry + 29);

      ctx.font = `500 17px ${FONT_STACK}`;
      ctx.fillStyle = '#334155';
      ctx.fillText(f.type, xs[2] + 10, ry + 20);
      ctx.fillStyle = '#64748b';
      ctx.font = `500 15px ${FONT_STACK}`;
      ctx.fillText(f.total_beds ? `${f.total_beds}床` : '無床', xs[2] + 10, ry + 42);

      ctx.fillStyle = '#334155';
      ctx.font = `500 16px ${FONT_STACK}`;
      ctx.fillText(truncateText(ctx, depts, xs[4] - xs[3] - 18), xs[3] + 10, ry + 29);

      ctx.fillStyle = '#1e40af';
      ctx.font = `600 16px ${FONT_STACK}`;
      ctx.fillText(truncateText(ctx, lbls, xs[5] - xs[4] - 18), xs[4] + 10, ry + 29);

      ctx.fillStyle = '#334155';
      ctx.font = `500 15px ${FONT_STACK}`;
      ctx.fillText(truncateText(ctx, addrShort, xs[6] - xs[5] - 18), xs[5] + 10, ry + 20);
      ctx.fillStyle = '#1d4ed8';
      ctx.font = `600 15px ${FONT_STACK}`;
      ctx.fillText(f.tel || '', xs[5] + 10, ry + 42);
    });

    pages.push(c.toDataURL('image/jpeg', 0.9));
  }

  // Assemble A4 Landscape PDF
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  pages.forEach((imgData, idx) => {
    if (idx > 0) pdf.addPage('a4', 'landscape');
    pdf.addImage(imgData, 'JPEG', 0, 0, 297, 210, undefined, 'FAST');
  });

  const ds = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  pdf.save(`sakai_medical_map_${ds}.pdf`);
}
