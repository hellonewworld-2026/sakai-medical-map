import PptxGenJS from 'pptxgenjs';
import type { DatasetMeta, Facility, FilterState } from '../types/medical';
import { DEPT_GROUPS, WARD_ORDER } from '../constants/categories';
import { describeFilterSummary } from './filters';
import { renderMapSnapshotDataUrl, type WardsGeoJson } from './mapRenderer';

export interface ExportOptions {
  title: string;
  subtitle: string;
  author: string;
  basemap: 'gsi_pale' | 'gsi_std' | 'blank';
  showHospitalLabels: boolean;
  includeCover: boolean;
  includeMap: boolean;
  includeWardSummary: boolean;
  includeDeptBreakdown: boolean;
  includeFacilityList: boolean;
  maxListRows: number; // 0 = all
}

const FONT_JP = 'Meiryo';
const NAVY = '0F172A';
const BLUE = '1D4ED8';
const LIGHT_BG = 'F8FAFC';
const BORDER = 'CBD5E1';
const MUTED = '64748B';

export async function generatePowerPointDeck(
  filteredFacilities: Facility[],
  allFacilities: Facility[],
  wardsGeo: WardsGeoJson,
  meta: DatasetMeta,
  filter: FilterState,
  options: ExportOptions
): Promise<void> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE'; // 13.333 x 7.5 in (16:9)
  pptx.author = options.author || '堺市医療機関マップ';
  pptx.title = options.title || '堺市 医療機関マップ資料';
  pptx.subject = describeFilterSummary(filter);

  const dateStr = new Date().toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' });
  const filterDesc = describeFilterSummary(filter);
  const hospCount = filteredFacilities.filter((f) => f.type === '病院').length;
  const bedClinicCount = filteredFacilities.filter((f) => f.type === '有床診療所').length;
  const clinicCount = filteredFacilities.length - hospCount;
  const totalBeds = filteredFacilities.reduce((sum, f) => sum + (f.total_beds || 0), 0);
  const footerText = `堺市 全医科医療機関マップ ｜ ${meta.versionLabel} ｜ 出典: 近畿厚生局・厚労省医療情報ネット・大阪府`;

  const addHeader = (slide: PptxGenJS.Slide, heading: string, sub?: string) => {
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 13.333, h: 0.78, fill: { color: NAVY } });
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0.78, w: 13.333, h: 0.05, fill: { color: BLUE } });
    slide.addText(heading, {
      x: 0.45,
      y: 0.14,
      w: 9.8,
      h: 0.36,
      fontFace: FONT_JP,
      fontSize: 19,
      bold: true,
      color: 'FFFFFF',
    });
    if (sub) {
      slide.addText(sub, {
        x: 0.45,
        y: 0.49,
        w: 11.5,
        h: 0.24,
        fontFace: FONT_JP,
        fontSize: 10,
        color: 'CBD5E1',
      });
    }
    slide.addText(meta.versionLabel, {
      x: 10.6,
      y: 0.2,
      w: 2.3,
      h: 0.32,
      align: 'right',
      fontFace: FONT_JP,
      fontSize: 10,
      bold: true,
      color: '93C5FD',
    });
    // Footer
    slide.addText(footerText, {
      x: 0.45,
      y: 7.16,
      w: 11.0,
      h: 0.24,
      fontFace: FONT_JP,
      fontSize: 8.5,
      color: MUTED,
    });
  };

  // ==================== SLIDE 1: COVER ====================
  if (options.includeCover) {
    const s = pptx.addSlide();
    s.background = { color: NAVY };
    s.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.32, h: 7.5, fill: { color: BLUE } });
    s.addShape(pptx.ShapeType.rect, { x: 0.85, y: 1.2, w: 1.4, h: 0.08, fill: { color: '38BDF8' } });

    s.addText(options.title || '堺市 医療機関マップ資料', {
      x: 0.85,
      y: 1.5,
      w: 11.6,
      h: 1.1,
      fontFace: FONT_JP,
      fontSize: 34,
      bold: true,
      color: 'FFFFFF',
    });
    s.addText(options.subtitle || filterDesc, {
      x: 0.85,
      y: 2.65,
      w: 11.6,
      h: 0.6,
      fontFace: FONT_JP,
      fontSize: 16,
      color: 'BFDBFE',
    });

    // KPI Cards on cover
    const kpis = [
      { label: '抽出医療機関数', val: `${filteredFacilities.length.toLocaleString()} 施設`, accent: '38BDF8' },
      { label: '病院 / 診療所', val: `病院 ${hospCount} ・ 診療所 ${clinicCount}`, accent: '34D399' },
      { label: '有床診療所 / 総病床数', val: `有床 ${bedClinicCount} ・ ${totalBeds.toLocaleString()} 床`, accent: 'FBBF24' },
      { label: 'データ基準時点', val: meta.versionLabel, accent: 'A78BFA' },
    ];
    kpis.forEach((k, idx) => {
      const kx = 0.85 + idx * 2.95;
      s.addShape(pptx.ShapeType.roundRect, {
        x: kx,
        y: 3.75,
        w: 2.75,
        h: 1.25,
        fill: { color: '1E293B' },
        line: { color: '334155', width: 1 },
        rectRadius: 0.08,
      });
      s.addShape(pptx.ShapeType.rect, { x: kx, y: 3.75, w: 2.75, h: 0.08, fill: { color: k.accent } });
      s.addText(k.label, {
        x: kx + 0.16,
        y: 3.95,
        w: 2.43,
        h: 0.28,
        fontFace: FONT_JP,
        fontSize: 10.5,
        color: '94A3B8',
      });
      s.addText(k.val, {
        x: kx + 0.16,
        y: 4.3,
        w: 2.43,
        h: 0.5,
        fontFace: FONT_JP,
        fontSize: 15,
        bold: true,
        color: 'FFFFFF',
      });
    });

    s.addText(
      `作成日: ${dateStr}${options.author ? `　／　作成: ${options.author}` : ''}\n出典: ${meta.sourceNote}`,
      {
        x: 0.85,
        y: 5.85,
        w: 11.6,
        h: 0.9,
        fontFace: FONT_JP,
        fontSize: 10.5,
        color: '94A3B8',
        lineSpacingMultiple: 1.4,
      }
    );
  }

  // ==================== SLIDE 2: MAP SNAPSHOT ====================
  if (options.includeMap) {
    const mapDataUrl = await renderMapSnapshotDataUrl(filteredFacilities, wardsGeo, {
      width: 1600,
      height: 1020,
      selectedWard: filter.selectedWard,
      basemap: options.basemap,
      showHospitalLabels: options.showHospitalLabels,
      showWardLabels: true,
    });

    const s = pptx.addSlide();
    s.background = { color: 'FFFFFF' };
    addHeader(s, '堺市 医療機関分布マップ', filterDesc);

    // Map Image (left/main)
    s.addImage({
      data: mapDataUrl,
      x: 0.4,
      y: 0.98,
      w: 9.25,
      h: 5.95,
    });

    // Right side summary panel
    s.addShape(pptx.ShapeType.roundRect, {
      x: 9.85,
      y: 0.98,
      w: 3.08,
      h: 5.95,
      fill: { color: LIGHT_BG },
      line: { color: BORDER, width: 1 },
      rectRadius: 0.08,
    });
    s.addText('抽出サマリー', {
      x: 10.05,
      y: 1.14,
      w: 2.7,
      h: 0.34,
      fontFace: FONT_JP,
      fontSize: 13.5,
      bold: true,
      color: NAVY,
    });

    const summaryRows: PptxGenJS.TableRow[] = [
      [
        { text: '項目', options: { bold: true, fill: { color: 'E2E8F0' }, color: NAVY } },
        { text: '件数', options: { bold: true, align: 'right', fill: { color: 'E2E8F0' }, color: NAVY } },
      ],
      [{ text: '表示施設 合計' }, { text: `${filteredFacilities.length} 施設`, options: { align: 'right', bold: true } }],
      [{ text: '病院' }, { text: `${hospCount} 施設`, options: { align: 'right' } }],
      [{ text: '有床診療所' }, { text: `${bedClinicCount} 施設`, options: { align: 'right' } }],
      [{ text: '無床診療所' }, { text: `${clinicCount - bedClinicCount} 施設`, options: { align: 'right' } }],
      [{ text: '救急告示（一般）' }, { text: `${filteredFacilities.filter((f) => f.tags.includes('emergency_general')).length} 施設`, options: { align: 'right' } }],
      [{ text: '透析実施・管理' }, { text: `${filteredFacilities.filter((f) => f.tags.includes('dialysis')).length} 施設`, options: { align: 'right' } }],
      [{ text: '在宅療養支援診' }, { text: `${filteredFacilities.filter((f) => f.tags.includes('home_support_clinic')).length} 施設`, options: { align: 'right' } }],
      [{ text: '合計病床数' }, { text: `${totalBeds.toLocaleString()} 床`, options: { align: 'right', bold: true } }],
    ];

    s.addTable(summaryRows, {
      x: 10.02,
      y: 1.56,
      w: 2.74,
      fontFace: FONT_JP,
      fontSize: 9.5,
      color: '1E293B',
      border: { type: 'solid', color: 'E2E8F0', pt: 0.5 },
      colW: [1.74, 1.0],
      rowH: 0.34,
    });

    // Ward counts mini breakdown
    const wardMiniLines = WARD_ORDER.map((w) => {
      const cnt = filteredFacilities.filter((f) => f.ward === w).length;
      return `${w}: ${cnt}件`;
    }).join('　');

    s.addText('行政区別件数', {
      x: 10.05,
      y: 4.85,
      w: 2.7,
      h: 0.28,
      fontFace: FONT_JP,
      fontSize: 11,
      bold: true,
      color: NAVY,
    });
    s.addText(wardMiniLines, {
      x: 10.05,
      y: 5.18,
      w: 2.7,
      h: 1.55,
      fontFace: FONT_JP,
      fontSize: 9.5,
      color: '334155',
      lineSpacingMultiple: 1.45,
      valign: 'top',
    });
  }

  // ==================== SLIDE 3: WARD SUMMARY TABLE & CHART ====================
  if (options.includeWardSummary) {
    const s = pptx.addSlide();
    s.background = { color: 'FFFFFF' };
    addHeader(s, '行政区別 医療機関集計サマリー（堺市全7区）', '対象: 堺市内 全医科医療機関（病院・有床診療所・無床診療所）');

    const baseData = allFacilities.filter((f) => filter.includeSuspended || f.status !== '休止');
    const headerRow: PptxGenJS.TableRow = [
      '行政区',
      '全医科計',
      '病院',
      '一般救急',
      '災害拠点/協力',
      '透析実施',
      '有床診療所',
      '在宅支援診',
      '抽出対象',
    ].map((h, i) => ({
      text: h,
      options: {
        bold: true,
        color: 'FFFFFF',
        fill: { color: NAVY },
        align: i === 0 ? 'left' : 'right',
      },
    }));

    const wardRows: PptxGenJS.TableRow[] = [headerRow];
    const chartHosp: number[] = [];
    const chartClinic: number[] = [];

    WARD_ORDER.forEach((w, idx) => {
      const wf = baseData.filter((f) => f.ward === w);
      const ff = filteredFacilities.filter((f) => f.ward === w);
      const h = wf.filter((f) => f.type === '病院').length;
      const cl = wf.length - h;
      chartHosp.push(h);
      chartClinic.push(cl);
      const bg = idx % 2 === 1 ? 'F8FAFC' : 'FFFFFF';
      const rowVals = [
        w,
        String(wf.length),
        String(h),
        String(wf.filter((f) => f.tags.includes('emergency_general')).length),
        `${wf.filter((f) => f.tags.includes('disaster_base')).length} / ${wf.filter((f) => f.tags.includes('disaster_coop')).length}`,
        String(wf.filter((f) => f.tags.includes('dialysis')).length),
        String(wf.filter((f) => f.type === '有床診療所').length),
        String(wf.filter((f) => f.tags.includes('home_support_clinic')).length),
        String(ff.length),
      ];
      wardRows.push(
        rowVals.map((v, i) => ({
          text: v,
          options: {
            fill: { color: bg },
            align: i === 0 ? 'left' : 'right',
            bold: i === 0 || i === 1 || i === 8,
            color: i === 8 ? BLUE : '1E293B',
          },
        }))
      );
    });

    // Total Row
    wardRows.push(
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
      ].map((v, i) => ({
        text: v,
        options: {
          bold: true,
          fill: { color: 'EFF6FF' },
          color: NAVY,
          align: i === 0 ? 'left' : 'right',
        },
      }))
    );

    s.addTable(wardRows, {
      x: 0.45,
      y: 1.0,
      w: 12.43,
      fontFace: FONT_JP,
      fontSize: 9.5,
      border: { type: 'solid', color: BORDER, pt: 0.5 },
      rowH: 0.33,
    });

    // Native PowerPoint Bar Chart below table
    s.addChart(
      pptx.ChartType.bar,
      [
        { name: '病院', labels: [...WARD_ORDER], values: chartHosp },
        { name: '診療所（有床・無床）', labels: [...WARD_ORDER], values: chartClinic },
      ],
      {
        x: 0.45,
        y: 4.15,
        w: 12.43,
        h: 2.85,
        barGrouping: 'stacked',
        chartColors: ['1D4ED8', '38BDF8'],
        showLegend: true,
        legendPos: 't',
        showValue: true,
        dataLabelFontSize: 9,
        catAxisLabelFontSize: 10,
        valAxisLabelFontSize: 9,
      }
    );
  }

  // ==================== SLIDE 4: DEPARTMENT BREAKDOWN ====================
  if (options.includeDeptBreakdown) {
    const s = pptx.addSlide();
    s.background = { color: 'FFFFFF' };
    addHeader(s, '診療科別 標榜医療機関数（上位15診療科）', filterDesc);

    const deptCounts = DEPT_GROUPS.map((g) => ({
      label: g.shortLabel,
      full: g.label,
      count: filteredFacilities.filter((f) => (f.dept_groups || []).includes(g.key)).length,
    }))
      .filter((d) => d.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 15);

    if (deptCounts.length > 0) {
      s.addChart(
        pptx.ChartType.bar,
        [
          {
            name: '標榜施設数',
            labels: deptCounts.map((d) => d.label),
            values: deptCounts.map((d) => d.count),
          },
        ],
        {
          x: 0.45,
          y: 1.05,
          w: 7.7,
          h: 5.85,
          barDir: 'bar',
          chartColors: ['2563EB'],
          showLegend: false,
          showValue: true,
          dataLabelFontSize: 9,
          catAxisLabelFontSize: 9.5,
          valAxisLabelFontSize: 9,
        }
      );

      const tblRows: PptxGenJS.TableRow[] = [
        [
          { text: '診療科カテゴリ', options: { bold: true, color: 'FFFFFF', fill: { color: NAVY } } },
          { text: '施設数', options: { bold: true, color: 'FFFFFF', fill: { color: NAVY }, align: 'right' } },
          { text: '構成比', options: { bold: true, color: 'FFFFFF', fill: { color: NAVY }, align: 'right' } },
        ],
        ...deptCounts.map((d, idx) => {
          const pct = filteredFacilities.length ? ((d.count / filteredFacilities.length) * 100).toFixed(1) + '%' : '0%';
          const bg = idx % 2 === 1 ? 'F8FAFC' : 'FFFFFF';
          return [
            { text: d.full, options: { fill: { color: bg } } },
            { text: String(d.count), options: { fill: { color: bg }, align: 'right' as const, bold: true } },
            { text: pct, options: { fill: { color: bg }, align: 'right' as const, color: MUTED } },
          ];
        }),
      ];

      s.addTable(tblRows, {
        x: 8.35,
        y: 1.05,
        w: 4.53,
        fontFace: FONT_JP,
        fontSize: 9,
        border: { type: 'solid', color: BORDER, pt: 0.5 },
        colW: [2.73, 0.85, 0.95],
        rowH: 0.34,
      });
    }
  }

  // ==================== SLIDE 5+: FACILITY DIRECTORY ====================
  if (options.includeFacilityList && filteredFacilities.length > 0) {
    const listTarget =
      options.maxListRows > 0 ? filteredFacilities.slice(0, options.maxListRows) : filteredFacilities;
    const perSlide = 14;
    const totalPages = Math.ceil(listTarget.length / perSlide);

    for (let page = 0; page < totalPages; page++) {
      const slice = listTarget.slice(page * perSlide, (page + 1) * perSlide);
      const s = pptx.addSlide();
      s.background = { color: 'FFFFFF' };
      addHeader(
        s,
        `対象医療機関一覧（${page + 1} / ${totalPages}）`,
        `${filterDesc}（全${filteredFacilities.length}件中 ${listTarget.length}件を掲載）`
      );

      const rows: PptxGenJS.TableRow[] = [
        ['区', '医療機関名', '区分・病床', '主な診療科', '指定区分・機能', '所在地・電話'].map((h) => ({
          text: h,
          options: { bold: true, color: 'FFFFFF', fill: { color: NAVY } },
        })),
        ...slice.map((f, idx) => {
          const bg = idx % 2 === 1 ? 'F8FAFC' : 'FFFFFF';
          const depts = (f.departments || []).slice(0, 5).join('・') + ((f.departments || []).length > 5 ? ' 他' : '');
          const lbls = (f.labels || []).slice(0, 3).join('／') + ((f.labels || []).length > 3 ? ' 他' : '');
          return [
            { text: f.ward, options: { fill: { color: bg }, bold: true } },
            { text: f.name, options: { fill: { color: bg }, bold: true } },
            { text: `${f.type}${f.total_beds ? `\n${f.total_beds}床` : ''}`, options: { fill: { color: bg } } },
            { text: depts || '—', options: { fill: { color: bg } } },
            { text: lbls || '—', options: { fill: { color: bg } } },
            { text: `${f.address.replace(/^堺市/, '')}\n${f.tel || ''}`, options: { fill: { color: bg } } },
          ];
        }),
      ];

      s.addTable(rows, {
        x: 0.38,
        y: 0.96,
        w: 12.57,
        fontFace: FONT_JP,
        fontSize: 7.8,
        color: '1E293B',
        border: { type: 'solid', color: 'E2E8F0', pt: 0.5 },
        colW: [0.75, 2.55, 1.15, 2.75, 2.6, 2.77],
        rowH: 0.39,
        valign: 'middle',
      });
    }
  }

  const ds = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  await pptx.writeFile({ fileName: `sakai_medical_map_${ds}.pptx` });
}
