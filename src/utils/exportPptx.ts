import PptxGenJS from 'pptxgenjs';
import type {
  ChoroplethMode,
  DatasetMeta,
  ExportPageItem,
  Facility,
  FilterState,
  HazardLayerId,
  PageOrientation,
} from '../types/medical';
import { DEPT_GROUPS, WARD_ORDER } from '../constants/categories';
import { describeFilterSummary, formatDateJp, matchesStatus } from './filters';
import { renderMapSnapshotDataUrl, type SchoolDistrictGeoJson, type WardsGeoJson } from './mapRenderer';
import { renderCustomAnalyticsPptxSlides } from './exportCustomAnalytics';

export interface ExportOptions {
  title: string;
  subtitle: string;
  author: string;
  orientation: PageOrientation;
  basemap: 'gsi_pale' | 'gsi_std' | 'blank';
  showHospitalLabels: boolean;
  includeCover: boolean;
  includeMap: boolean;
  includeSevenWards?: boolean;
  includeWardSummary: boolean;
  includeDeptBreakdown: boolean;
  includeBfrSlide?: boolean;
  includeCrossTabSlide?: boolean;
  includeHazardBcpSlide?: boolean;
  includeFacilityList: boolean;
  maxListRows: number; // 0 = all
  hazards?: HazardLayerId[];
  hazardOpacity?: number;
  hazardHighContrast?: boolean;
  wardColorFill?: boolean;
  schoolDistrictGeo?: SchoolDistrictGeoJson | null;
  elementaryGeo?: SchoolDistrictGeoJson | null;
  juniorHighGeo?: SchoolDistrictGeoJson | null;
  choropleth?: { mode: ChoroplethMode; wardValues: Record<string, number> };
  pages?: ExportPageItem[];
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
  const hasPagesList = Boolean(options.pages && options.pages.length > 0);
  const anySelected =
    hasPagesList ||
    options.includeCover ||
    options.includeMap ||
    options.includeSevenWards ||
    options.includeWardSummary ||
    options.includeDeptBreakdown ||
    options.includeBfrSlide ||
    options.includeCrossTabSlide ||
    options.includeHazardBcpSlide ||
    options.includeFacilityList;
  if (!anySelected) {
    throw new Error('出力するスライドを1つ以上選択してください');
  }

  const isPortrait = options.orientation === 'portrait';
  const W = isPortrait ? 8.27 : 11.69; // Exact ISO A4 in inches
  const H = isPortrait ? 11.69 : 8.27;

  const pptx = new PptxGenJS();
  pptx.defineLayout({ name: isPortrait ? 'A4_PORTRAIT' : 'A4_LANDSCAPE', width: W, height: H });
  pptx.layout = isPortrait ? 'A4_PORTRAIT' : 'A4_LANDSCAPE';
  pptx.author = options.author || '堺市医療機関マップ';
  pptx.title = options.title || '堺市 医療機関マップ資料';
  pptx.subject = describeFilterSummary(filter);

  if (options.pages && options.pages.length > 0) {
    for (const item of options.pages) {
      const itemFilter = item.filterSnapshot || filter;
      const itemFacs = item.facilitiesSnapshot || filteredFacilities;
      const itemSchoolGeo =
        itemFilter.schoolDistrictType === 'junior_high'
          ? options.juniorHighGeo || options.schoolDistrictGeo
          : options.elementaryGeo || options.schoolDistrictGeo;

      if (item.kind === 'custom_analytics') {
        if (!item.analyticsTable) continue;
        const updatedJp = formatDateJp(meta.updatedAt) || meta.updatedAt;
        const footerText = `堺市 全医科医療機関マップ ｜ ${meta.versionLabel}（最終更新: ${updatedJp}）｜ 出典: 近畿厚生局・厚労省・大阪府`;
        const addCustomHeader = (slide: PptxGenJS.Slide, heading: string, sub?: string) => {
          const hdrH = isPortrait ? 0.84 : 0.78;
          slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: W, h: hdrH, fill: { color: NAVY } });
          slide.addShape(pptx.ShapeType.rect, { x: 0, y: hdrH, w: W, h: 0.05, fill: { color: BLUE } });
          slide.addText(heading, {
            x: 0.4,
            y: 0.13,
            w: W - 2.6,
            h: 0.36,
            fontFace: FONT_JP,
            fontSize: isPortrait ? 16.5 : 18,
            bold: true,
            color: 'FFFFFF',
          });
          if (sub) {
            slide.addText(sub, {
              x: 0.4,
              y: 0.5,
              w: W - 0.8,
              h: 0.26,
              fontFace: FONT_JP,
              fontSize: isPortrait ? 8.8 : 9.5,
              color: 'CBD5E1',
            });
          }
          slide.addText(`${meta.versionLabel}\n更新: ${updatedJp}`, {
            x: W - 2.45,
            y: 0.14,
            w: 2.08,
            h: 0.46,
            align: 'right',
            fontFace: FONT_JP,
            fontSize: 8.5,
            bold: true,
            color: '93C5FD',
          });
          slide.addText(footerText, {
            x: 0.4,
            y: H - 0.34,
            w: W - 0.8,
            h: 0.24,
            fontFace: FONT_JP,
            fontSize: 8,
            color: MUTED,
          });
        };
        renderCustomAnalyticsPptxSlides(pptx, addCustomHeader, item.analyticsTable, item.title, item.subtitle, isPortrait, W);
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
        await appendPptxSlides(pptx, itemFacs, allFacilities, wardsGeo, meta, itemFilter, itemOpts, W, H, isPortrait);
      }
    }
  } else {
    await appendPptxSlides(pptx, filteredFacilities, allFacilities, wardsGeo, meta, filter, options, W, H, isPortrait);
  }

  const ds = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const orientSuffix = isPortrait ? 'A4tate' : 'A4yoko';
  await pptx.writeFile({ fileName: `sakai_medical_map_${orientSuffix}_${ds}.pptx` });
}

async function appendPptxSlides(
  pptx: PptxGenJS,
  filteredFacilities: Facility[],
  allFacilities: Facility[],
  wardsGeo: WardsGeoJson,
  meta: DatasetMeta,
  filter: FilterState,
  options: ExportOptions,
  W: number,
  H: number,
  isPortrait: boolean
): Promise<void> {

  const dateStr = new Date().toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' });
  const updatedJp = formatDateJp(meta.updatedAt) || meta.updatedAt;
  const filterDesc = describeFilterSummary(filter);
  const hospCount = filteredFacilities.filter((f) => f.type === '病院').length;
  const bedClinicCount = filteredFacilities.filter((f) => f.type === '有床診療所').length;
  const clinicCount = filteredFacilities.length - hospCount;
  const suspCount = filteredFacilities.filter((f) => f.status === '休止').length;
  const totalBeds = filteredFacilities.reduce((sum, f) => sum + (f.total_beds || 0), 0);
  const footerText = `堺市 全医科医療機関マップ ｜ ${meta.versionLabel}（最終更新: ${updatedJp}）｜ 出典: 近畿厚生局・厚労省・大阪府`;

  const addHeader = (slide: PptxGenJS.Slide, heading: string, sub?: string) => {
    const hdrH = isPortrait ? 0.84 : 0.78;
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: W, h: hdrH, fill: { color: NAVY } });
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: hdrH, w: W, h: 0.05, fill: { color: BLUE } });
    slide.addText(heading, {
      x: 0.4,
      y: 0.13,
      w: W - 2.6,
      h: 0.36,
      fontFace: FONT_JP,
      fontSize: isPortrait ? 16.5 : 18,
      bold: true,
      color: 'FFFFFF',
    });
    if (sub) {
      slide.addText(sub, {
        x: 0.4,
        y: 0.5,
        w: W - 0.8,
        h: 0.26,
        fontFace: FONT_JP,
        fontSize: isPortrait ? 8.8 : 9.5,
        color: 'CBD5E1',
      });
    }
    slide.addText(`${meta.versionLabel}\n更新: ${updatedJp}`, {
      x: W - 2.45,
      y: 0.14,
      w: 2.08,
      h: 0.46,
      align: 'right',
      fontFace: FONT_JP,
      fontSize: 8.5,
      bold: true,
      color: '93C5FD',
    });
    // Footer
    slide.addText(footerText, {
      x: 0.4,
      y: H - 0.34,
      w: W - 0.8,
      h: 0.24,
      fontFace: FONT_JP,
      fontSize: 8,
      color: MUTED,
    });
  };

  // ==================== SLIDE 1: COVER ====================
  if (options.includeCover) {
    const s = pptx.addSlide();
    s.background = { color: NAVY };
    if (isPortrait) {
      s.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: W, h: 0.28, fill: { color: BLUE } });
      s.addShape(pptx.ShapeType.rect, { x: 0.65, y: 1.35, w: 1.5, h: 0.08, fill: { color: '38BDF8' } });
      s.addText(options.title || '堺市 医療機関マップ資料', {
        x: 0.65,
        y: 1.65,
        w: W - 1.3,
        h: 1.3,
        fontFace: FONT_JP,
        fontSize: 28,
        bold: true,
        color: 'FFFFFF',
      });
      s.addText(options.subtitle || filterDesc, {
        x: 0.65,
        y: 3.1,
        w: W - 1.3,
        h: 0.75,
        fontFace: FONT_JP,
        fontSize: 13.5,
        color: 'BFDBFE',
      });

      const kpis = [
        { label: '抽出医療機関数', val: `${filteredFacilities.length.toLocaleString()} 施設`, accent: '38BDF8' },
        { label: '病院 / 診療所', val: `病院 ${hospCount} ・ 診療所 ${clinicCount}`, accent: '34D399' },
        { label: '有床診療所 / 総病床数', val: `有床 ${bedClinicCount} ・ ${totalBeds.toLocaleString()} 床`, accent: 'FBBF24' },
        { label: 'データ基準日 / 更新日', val: `${meta.versionLabel}\n(更新: ${updatedJp})`, accent: 'A78BFA' },
      ];
      kpis.forEach((k, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const kx = 0.65 + col * 3.58;
        const ky = 4.35 + row * 1.65;
        s.addShape(pptx.ShapeType.roundRect, {
          x: kx,
          y: ky,
          w: 3.38,
          h: 1.4,
          fill: { color: '1E293B' },
          line: { color: '334155', width: 1 },
          rectRadius: 0.08,
        });
        s.addShape(pptx.ShapeType.rect, { x: kx, y: ky, w: 3.38, h: 0.08, fill: { color: k.accent } });
        s.addText(k.label, {
          x: kx + 0.18,
          y: ky + 0.22,
          w: 3.0,
          h: 0.28,
          fontFace: FONT_JP,
          fontSize: 10,
          color: '94A3B8',
        });
        s.addText(k.val, {
          x: kx + 0.18,
          y: ky + 0.56,
          w: 3.0,
          h: 0.68,
          fontFace: FONT_JP,
          fontSize: 14,
          bold: true,
          color: 'FFFFFF',
        });
      });

      s.addText(
        `出力日: ${dateStr}${options.author ? `　／　作成: ${options.author}` : ''}\nデータ更新日: ${updatedJp}（基準時点: ${meta.versionLabel}）\n出典: ${meta.sourceNote}`,
        {
          x: 0.65,
          y: 8.6,
          w: W - 1.3,
          h: 1.6,
          fontFace: FONT_JP,
          fontSize: 10,
          color: '94A3B8',
          lineSpacingMultiple: 1.45,
        }
      );
    } else {
      s.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.3, h: H, fill: { color: BLUE } });
      s.addShape(pptx.ShapeType.rect, { x: 0.8, y: 1.25, w: 1.4, h: 0.08, fill: { color: '38BDF8' } });

      s.addText(options.title || '堺市 医療機関マップ資料', {
        x: 0.8,
        y: 1.55,
        w: W - 1.4,
        h: 1.1,
        fontFace: FONT_JP,
        fontSize: 31,
        bold: true,
        color: 'FFFFFF',
      });
      s.addText(options.subtitle || filterDesc, {
        x: 0.8,
        y: 2.75,
        w: W - 1.4,
        h: 0.65,
        fontFace: FONT_JP,
        fontSize: 15,
        color: 'BFDBFE',
      });

      const kpis = [
        { label: '抽出医療機関数', val: `${filteredFacilities.length.toLocaleString()} 施設`, accent: '38BDF8' },
        { label: '病院 / 診療所', val: `病院 ${hospCount} ・ 診療所 ${clinicCount}`, accent: '34D399' },
        { label: '有床診療所 / 総病床数', val: `有床 ${bedClinicCount} ・ ${totalBeds.toLocaleString()} 床`, accent: 'FBBF24' },
        { label: 'データ基準 / 更新日', val: `${meta.versionLabel}\n更新 ${updatedJp}`, accent: 'A78BFA' },
      ];
      kpis.forEach((k, idx) => {
        const kx = 0.8 + idx * 2.6;
        s.addShape(pptx.ShapeType.roundRect, {
          x: kx,
          y: 3.95,
          w: 2.42,
          h: 1.35,
          fill: { color: '1E293B' },
          line: { color: '334155', width: 1 },
          rectRadius: 0.08,
        });
        s.addShape(pptx.ShapeType.rect, { x: kx, y: 3.95, w: 2.42, h: 0.08, fill: { color: k.accent } });
        s.addText(k.label, {
          x: kx + 0.14,
          y: 4.15,
          w: 2.14,
          h: 0.28,
          fontFace: FONT_JP,
          fontSize: 9.5,
          color: '94A3B8',
        });
        s.addText(k.val, {
          x: kx + 0.14,
          y: 4.5,
          w: 2.14,
          h: 0.65,
          fontFace: FONT_JP,
          fontSize: 13,
          bold: true,
          color: 'FFFFFF',
        });
      });

      s.addText(
        `出力日: ${dateStr}${options.author ? `　／　作成: ${options.author}` : ''}\n最終データ更新日: ${updatedJp} ｜ 出典: ${meta.sourceNote}`,
        {
          x: 0.8,
          y: 6.25,
          w: W - 1.4,
          h: 1.1,
          fontFace: FONT_JP,
          fontSize: 10,
          color: '94A3B8',
          lineSpacingMultiple: 1.4,
        }
      );
    }
  }

  // ==================== SLIDE 2: MAP SNAPSHOT ====================
  if (options.includeMap) {
    const mapOnlyMode =
      !options.includeCover && !options.includeWardSummary && !options.includeDeptBreakdown && !options.includeFacilityList;
    const mapHeading = mapOnlyMode ? options.title || '堺市 医療機関分布マップ' : '堺市 医療機関分布マップ';
    const mapSub = options.subtitle || filterDesc;

    const mapDataUrl = await renderMapSnapshotDataUrl(filteredFacilities, wardsGeo, {
      width: isPortrait ? 1360 : 1520,
      height: isPortrait ? 1160 : 1120,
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
    });

    const s = pptx.addSlide();
    s.background = { color: 'FFFFFF' };
    addHeader(s, mapHeading, mapSub);

    const summaryRows: PptxGenJS.TableRow[] = [
      [
        { text: '項目', options: { bold: true, fill: { color: 'E2E8F0' }, color: NAVY } },
        { text: '件数', options: { bold: true, align: 'right' as const, fill: { color: 'E2E8F0' }, color: NAVY } },
      ],
      [{ text: '表示施設 合計' }, { text: `${filteredFacilities.length} 施設`, options: { align: 'right' as const, bold: true } }],
      [{ text: '病院 / 有床診' }, { text: `${hospCount} / ${bedClinicCount}`, options: { align: 'right' as const } }],
      [{ text: '無床診療所' }, { text: `${clinicCount - bedClinicCount} 施設`, options: { align: 'right' as const } }],
      [{ text: 'うち休止中' }, { text: `${suspCount} 施設`, options: { align: 'right' as const } }],
      [{ text: '一般救急告示' }, { text: `${filteredFacilities.filter((f) => f.tags.includes('emergency_general')).length} 施設`, options: { align: 'right' as const } }],
      [{ text: '透析実施・管理' }, { text: `${filteredFacilities.filter((f) => f.tags.includes('dialysis')).length} 施設`, options: { align: 'right' as const } }],
      [{ text: '在宅療養支援診' }, { text: `${filteredFacilities.filter((f) => f.tags.includes('home_support_clinic')).length} 施設`, options: { align: 'right' as const } }],
      [{ text: '合計病床数' }, { text: `${totalBeds.toLocaleString()} 床`, options: { align: 'right' as const, bold: true } }],
    ];

    const wardMiniLines = WARD_ORDER.map((w) => `${w}: ${filteredFacilities.filter((f) => f.ward === w).length}件`).join(
      isPortrait ? '\n' : '　'
    );

    if (isPortrait) {
      // Portrait: Large tall map on top, 2-column summary panel below
      s.addImage({
        data: mapDataUrl,
        x: 0.4,
        y: 1.05,
        w: 7.47,
        h: 6.37,
      });

      s.addShape(pptx.ShapeType.roundRect, {
        x: 0.4,
        y: 7.6,
        w: 7.47,
        h: 3.55,
        fill: { color: LIGHT_BG },
        line: { color: BORDER, width: 1 },
        rectRadius: 0.08,
      });

      s.addTable(summaryRows, {
        x: 0.56,
        y: 7.75,
        w: 4.35,
        fontFace: FONT_JP,
        fontSize: 9,
        color: '1E293B',
        border: { type: 'solid', color: 'E2E8F0', pt: 0.5 },
        colW: [2.65, 1.7],
        rowH: 0.34,
      });

      s.addText('行政区別件数', {
        x: 5.15,
        y: 7.78,
        w: 2.5,
        h: 0.3,
        fontFace: FONT_JP,
        fontSize: 11,
        bold: true,
        color: NAVY,
      });
      s.addText(wardMiniLines, {
        x: 5.15,
        y: 8.15,
        w: 2.5,
        h: 2.8,
        fontFace: FONT_JP,
        fontSize: 10,
        color: '334155',
        lineSpacingMultiple: 1.38,
        valign: 'top',
      });
    } else {
      // Landscape: Wide map on left, summary panel on right
      s.addImage({
        data: mapDataUrl,
        x: 0.4,
        y: 1.02,
        w: 7.82,
        h: 6.65,
      });

      s.addShape(pptx.ShapeType.roundRect, {
        x: 8.4,
        y: 1.02,
        w: 2.9,
        h: 6.65,
        fill: { color: LIGHT_BG },
        line: { color: BORDER, width: 1 },
        rectRadius: 0.08,
      });
      s.addText('抽出サマリー', {
        x: 8.56,
        y: 1.16,
        w: 2.58,
        h: 0.32,
        fontFace: FONT_JP,
        fontSize: 12.5,
        bold: true,
        color: NAVY,
      });

      s.addTable(summaryRows, {
        x: 8.54,
        y: 1.54,
        w: 2.62,
        fontFace: FONT_JP,
        fontSize: 8.8,
        color: '1E293B',
        border: { type: 'solid', color: 'E2E8F0', pt: 0.5 },
        colW: [1.62, 1.0],
        rowH: 0.34,
      });

      s.addText('行政区別件数', {
        x: 8.56,
        y: 4.82,
        w: 2.58,
        h: 0.28,
        fontFace: FONT_JP,
        fontSize: 10.5,
        bold: true,
        color: NAVY,
      });
      s.addText(wardMiniLines, {
        x: 8.56,
        y: 5.15,
        w: 2.58,
        h: 2.25,
        fontFace: FONT_JP,
        fontSize: 9.2,
        color: '334155',
        lineSpacingMultiple: 1.45,
        valign: 'top',
      });
    }
  }

  // ==================== SLIDE 2B: 7-WARD INDIVIDUAL MAPS ====================
  if (options.includeSevenWards) {
    for (const w of WARD_ORDER) {
      const wf = filteredFacilities.filter((f) => f.ward === w);
      const wHosp = wf.filter((f) => f.type === '病院').length;
      const wBeds = wf.reduce((sum, f) => sum + (f.total_beds || 0), 0);
      const pop = meta.population?.wards?.[w]?.total;
      const per100k = pop ? ((wf.length / pop) * 100000).toFixed(1) : '—';

      const wMapUrl = await renderMapSnapshotDataUrl(wf, wardsGeo, {
        width: isPortrait ? 1360 : 1520,
        height: isPortrait ? 1160 : 1120,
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

      const s = pptx.addSlide();
      s.background = { color: 'FFFFFF' };
      addHeader(
        s,
        `堺市 ${w} 医療機関分布マップ`,
        `${filterDesc} ｜ ${w}: ${wf.length}施設（病院${wHosp}・病床計${wBeds.toLocaleString()}床${pop ? `・人口10万対 ${per100k}` : ''}）`
      );

      const topHospitals = wf
        .filter((f) => f.type === '病院')
        .sort((a, b) => (b.total_beds || 0) - (a.total_beds || 0))
        .slice(0, isPortrait ? 8 : 10);

      const hospLines =
        topHospitals.length > 0
          ? topHospitals.map((h) => `・${h.name}（${h.total_beds || 0}床）`).join('\n')
          : '（該当する病院なし）';

      if (isPortrait) {
        s.addImage({ data: wMapUrl, x: 0.4, y: 1.05, w: 7.47, h: 6.37 });
        s.addShape(pptx.ShapeType.roundRect, {
          x: 0.4,
          y: 7.6,
          w: 7.47,
          h: 3.55,
          fill: { color: LIGHT_BG },
          line: { color: BORDER, width: 1 },
          rectRadius: 0.08,
        });
        s.addText(`${w} 指標サマリー`, {
          x: 0.56,
          y: 7.76,
          w: 3.1,
          h: 0.3,
          fontFace: FONT_JP,
          fontSize: 11,
          bold: true,
          color: NAVY,
        });
        s.addText(
          `抽出施設数: ${wf.length} 施設\n病院 / 診療所: ${wHosp} / ${wf.length - wHosp}\n合計病床数: ${wBeds.toLocaleString()} 床\n人口: ${pop ? `${pop.toLocaleString()} 人` : '—'}\n人口10万対施設数: ${per100k}`,
          {
            x: 0.56,
            y: 8.15,
            w: 3.1,
            h: 2.75,
            fontFace: FONT_JP,
            fontSize: 9.8,
            color: '1E293B',
            lineSpacingMultiple: 1.45,
            valign: 'top',
          }
        );
        s.addText(`${w}の主な病院`, {
          x: 3.8,
          y: 7.76,
          w: 3.9,
          h: 0.3,
          fontFace: FONT_JP,
          fontSize: 11,
          bold: true,
          color: NAVY,
        });
        s.addText(hospLines, {
          x: 3.8,
          y: 8.15,
          w: 3.9,
          h: 2.75,
          fontFace: FONT_JP,
          fontSize: 8.6,
          color: '334155',
          lineSpacingMultiple: 1.32,
          valign: 'top',
        });
      } else {
        s.addImage({ data: wMapUrl, x: 0.4, y: 1.02, w: 7.82, h: 6.65 });
        s.addShape(pptx.ShapeType.roundRect, {
          x: 8.4,
          y: 1.02,
          w: 2.9,
          h: 6.65,
          fill: { color: LIGHT_BG },
          line: { color: BORDER, width: 1 },
          rectRadius: 0.08,
        });
        s.addText(`${w} サマリー`, {
          x: 8.56,
          y: 1.16,
          w: 2.58,
          h: 0.32,
          fontFace: FONT_JP,
          fontSize: 12,
          bold: true,
          color: NAVY,
        });
        s.addText(
          `施設合計: ${wf.length} 施設\n病院: ${wHosp} ／ 診療所: ${wf.length - wHosp}\n病床計: ${wBeds.toLocaleString()} 床\n人口: ${pop ? `${pop.toLocaleString()}人` : '—'}\n人口10万対: ${per100k}`,
          {
            x: 8.56,
            y: 1.56,
            w: 2.58,
            h: 1.85,
            fontFace: FONT_JP,
            fontSize: 9.2,
            color: '1E293B',
            lineSpacingMultiple: 1.4,
            valign: 'top',
          }
        );
        s.addText(`${w}の主な病院`, {
          x: 8.56,
          y: 3.52,
          w: 2.58,
          h: 0.28,
          fontFace: FONT_JP,
          fontSize: 10.5,
          bold: true,
          color: NAVY,
        });
        s.addText(hospLines, {
          x: 8.56,
          y: 3.86,
          w: 2.58,
          h: 3.65,
          fontFace: FONT_JP,
          fontSize: 8.3,
          color: '334155',
          lineSpacingMultiple: 1.32,
          valign: 'top',
        });
      }
    }
  }

  // ==================== SLIDE 3: WARD SUMMARY TABLE & CHART ====================
  if (options.includeWardSummary) {
    const s = pptx.addSlide();
    s.background = { color: 'FFFFFF' };
    addHeader(s, '行政区別 医療機関集計サマリー（堺市全7区）', `対象: 堺市内 全医科医療機関（${filterDesc}）`);

    const baseData = allFacilities.filter((f) => matchesStatus(f, filter.statusFilter));
    const headerRow: PptxGenJS.TableRow = [
      '行政区',
      '全医科計',
      '病院',
      '一般救急',
      '災害拠点/協力',
      '透析',
      '有床診',
      '在宅支援診',
      '抽出対象',
    ].map((h, i) => ({
      text: h,
      options: {
        bold: true,
        color: 'FFFFFF',
        fill: { color: NAVY },
        align: (i === 0 ? 'left' : 'right') as 'left' | 'right',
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
        `${wf.filter((f) => f.tags.includes('disaster_base')).length}/${wf.filter((f) => f.tags.includes('disaster_coop')).length}`,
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
            align: (i === 0 ? 'left' : 'right') as 'left' | 'right',
            bold: i === 0 || i === 1 || i === 8,
            color: i === 8 ? BLUE : '1E293B',
          },
        }))
      );
    });

    wardRows.push(
      [
        '堺市合計',
        String(baseData.length),
        String(baseData.filter((f) => f.type === '病院').length),
        String(baseData.filter((f) => f.tags.includes('emergency_general')).length),
        `${baseData.filter((f) => f.tags.includes('disaster_base')).length}/${baseData.filter((f) => f.tags.includes('disaster_coop')).length}`,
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
          align: (i === 0 ? 'left' : 'right') as 'left' | 'right',
        },
      }))
    );

    s.addTable(wardRows, {
      x: 0.4,
      y: 1.05,
      w: W - 0.8,
      fontFace: FONT_JP,
      fontSize: isPortrait ? 8.2 : 9.2,
      border: { type: 'solid', color: BORDER, pt: 0.5 },
      rowH: isPortrait ? 0.38 : 0.34,
    });

    s.addChart(
      pptx.ChartType.bar,
      [
        { name: '病院', labels: [...WARD_ORDER], values: chartHosp },
        { name: '診療所（有床・無床）', labels: [...WARD_ORDER], values: chartClinic },
      ],
      {
        x: 0.4,
        y: isPortrait ? 4.95 : 4.35,
        w: W - 0.8,
        h: isPortrait ? 5.9 : 3.35,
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
      const tblRows: PptxGenJS.TableRow[] = [
        [
          { text: '診療科カテゴリ', options: { bold: true, color: 'FFFFFF', fill: { color: NAVY } } },
          { text: '施設数', options: { bold: true, color: 'FFFFFF', fill: { color: NAVY }, align: 'right' as const } },
          { text: '構成比', options: { bold: true, color: 'FFFFFF', fill: { color: NAVY }, align: 'right' as const } },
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

      if (isPortrait) {
        s.addChart(
          pptx.ChartType.bar,
          [{ name: '標榜施設数', labels: deptCounts.map((d) => d.label), values: deptCounts.map((d) => d.count) }],
          {
            x: 0.4,
            y: 1.05,
            w: W - 0.8,
            h: 4.5,
            barDir: 'bar',
            chartColors: ['2563EB'],
            showLegend: false,
            showValue: true,
            dataLabelFontSize: 8.5,
            catAxisLabelFontSize: 8.8,
            valAxisLabelFontSize: 8.5,
          }
        );

        s.addTable(tblRows, {
          x: 0.4,
          y: 5.75,
          w: W - 0.8,
          fontFace: FONT_JP,
          fontSize: 8.5,
          border: { type: 'solid', color: BORDER, pt: 0.5 },
          colW: [4.67, 1.4, 1.4],
          rowH: 0.33,
        });
      } else {
        s.addChart(
          pptx.ChartType.bar,
          [{ name: '標榜施設数', labels: deptCounts.map((d) => d.label), values: deptCounts.map((d) => d.count) }],
          {
            x: 0.4,
            y: 1.05,
            w: 6.55,
            h: 6.65,
            barDir: 'bar',
            chartColors: ['2563EB'],
            showLegend: false,
            showValue: true,
            dataLabelFontSize: 9,
            catAxisLabelFontSize: 9.2,
            valAxisLabelFontSize: 8.5,
          }
        );

        s.addTable(tblRows, {
          x: 7.15,
          y: 1.05,
          w: 4.14,
          fontFace: FONT_JP,
          fontSize: 8.5,
          border: { type: 'solid', color: BORDER, pt: 0.5 },
          colW: [2.44, 0.82, 0.88],
          rowH: 0.39,
        });
      }
    }
  }

  // ==================== SLIDE 4B: BFR vs 2025 NEEDED BEDS ====================
  if (options.includeBfrSlide && meta.bfrSummary?.reported && meta.bfrSummary?.needed2025) {
    const s = pptx.addSlide();
    s.background = { color: 'FFFFFF' };
    addHeader(
      s,
      `堺市二次医療圏 病床機能報告（${meta.bfrSummary.fiscalYear}）vs 2025年必要病床数`,
      [meta.bfrSummary.outflowNote, meta.bfrSummary.inflowNote].filter(Boolean).join(' ／ ')
    );
    const rep = meta.bfrSummary.reported;
    const need = meta.bfrSummary.needed2025;
    const funcs = [
      { label: '高度急性期', r: rep.highly_acute, n: need.highly_acute },
      { label: '急性期', r: rep.acute, n: need.acute },
      { label: '回復期', r: rep.recovery, n: need.recovery },
      { label: '慢性期', r: rep.chronic, n: need.chronic },
      { label: '合計', r: rep.total, n: need.total },
    ];
    const tbl: PptxGenJS.TableRow[] = [
      ['病床機能区分', '報告病床数（床）', '2025年必要病床数（床）', '差分（報告−必要）'].map((h, i) => ({
        text: h,
        options: { bold: true, color: 'FFFFFF', fill: { color: NAVY }, align: (i === 0 ? 'left' : 'right') as 'left' | 'right' },
      })),
      ...funcs.map((f, idx) => {
        const diff = f.r - f.n;
        const isTot = idx === funcs.length - 1;
        const bg = isTot ? 'EFF6FF' : idx % 2 === 1 ? 'F8FAFC' : 'FFFFFF';
        return [
          { text: f.label, options: { fill: { color: bg }, bold: true } },
          { text: f.r.toLocaleString(), options: { fill: { color: bg }, align: 'right' as const, bold: isTot } },
          { text: f.n.toLocaleString(), options: { fill: { color: bg }, align: 'right' as const, bold: isTot } },
          {
            text: `${diff >= 0 ? '+' : ''}${diff.toLocaleString()}床`,
            options: { fill: { color: bg }, align: 'right' as const, bold: true, color: diff >= 0 ? BLUE : 'B45309' },
          },
        ];
      }),
    ];
    s.addTable(tbl, {
      x: 0.4,
      y: 1.05,
      w: W - 0.8,
      fontFace: FONT_JP,
      fontSize: isPortrait ? 9.5 : 10,
      border: { type: 'solid', color: BORDER, pt: 0.5 },
      rowH: 0.42,
    });
    s.addChart(
      pptx.ChartType.bar,
      [
        { name: `報告病床数(${meta.bfrSummary.fiscalYear})`, labels: ['高度急性期', '急性期', '回復期', '慢性期'], values: [rep.highly_acute, rep.acute, rep.recovery, rep.chronic] },
        { name: '2025年必要病床数', labels: ['高度急性期', '急性期', '回復期', '慢性期'], values: [need.highly_acute, need.acute, need.recovery, need.chronic] },
      ],
      {
        x: 0.4,
        y: 3.9,
        w: W - 0.8,
        h: isPortrait ? 6.8 : 3.85,
        barGrouping: 'clustered',
        chartColors: ['1D4ED8', '94A3B8'],
        showLegend: true,
        legendPos: 't',
        showValue: true,
        dataLabelFontSize: 9,
      }
    );
  }

  // ==================== SLIDE 4C: WARD × DEPT CROSS-TAB ====================
  if (options.includeCrossTabSlide) {
    const s = pptx.addSlide();
    s.background = { color: 'FFFFFF' };
    addHeader(s, '行政区 × 診療科 クロス集計（上位14診療科）', filterDesc);
    const baseData = allFacilities.filter((f) => matchesStatus(f, filter.statusFilter));
    const topDepts = DEPT_GROUPS.map((g) => ({
      g,
      counts: WARD_ORDER.map((w) => baseData.filter((f) => f.ward === w && (f.dept_groups || []).includes(g.key)).length),
    }))
      .map((x) => ({ ...x, sum: x.counts.reduce((a, b) => a + b, 0) }))
      .filter((x) => x.sum > 0)
      .sort((a, b) => b.sum - a.sum)
      .slice(0, 14);

    const rows: PptxGenJS.TableRow[] = [
      ['診療科カテゴリ', ...WARD_ORDER, '堺市計'].map((h, i) => ({
        text: h,
        options: { bold: true, color: 'FFFFFF', fill: { color: NAVY }, align: (i === 0 ? 'left' : 'right') as 'left' | 'right' },
      })),
      ...topDepts.map((row, idx) => {
        const bg = idx % 2 === 1 ? 'F8FAFC' : 'FFFFFF';
        return [
          { text: row.g.shortLabel, options: { fill: { color: bg }, bold: true } },
          ...row.counts.map((c) => ({
            text: String(c),
            options: { fill: { color: c === 0 ? 'F1F5F9' : bg }, align: 'right' as const, color: c === 0 ? '94A3B8' : '0F172A' },
          })),
          { text: String(row.sum), options: { fill: { color: 'EFF6FF' }, align: 'right' as const, bold: true, color: NAVY } },
        ];
      }),
    ];
    s.addTable(rows, {
      x: 0.4,
      y: 1.05,
      w: W - 0.8,
      fontFace: FONT_JP,
      fontSize: isPortrait ? 8.2 : 9,
      border: { type: 'solid', color: BORDER, pt: 0.5 },
      rowH: isPortrait ? 0.48 : 0.42,
    });
  }

  // ==================== SLIDE 4D: HAZARD BCP SUMMARY ====================
  if (options.includeHazardBcpSlide) {
    const s = pptx.addSlide();
    s.background = { color: 'FFFFFF' };
    addHeader(s, '災害BCP：ハザード想定区域内 医療機関集計（国土地理院タイル判定）', filterDesc);
    const baseData = allFacilities.filter((f) => matchesStatus(f, filter.statusFilter));
    const hzRows: PptxGenJS.TableRow[] = [
      ['行政区', '洪水該当', '津波該当', 'うち病院', 'うち有床診', 'うち透析', '該当病床数計'].map((h, i) => ({
        text: h,
        options: { bold: true, color: 'FFFFFF', fill: { color: NAVY }, align: (i === 0 ? 'left' : 'right') as 'left' | 'right' },
      })),
      ...WARD_ORDER.map((w, idx) => {
        const wh = baseData.filter((f) => f.ward === w && f.hazard && (f.hazard.flood || f.hazard.tsunami || f.hazard.landslide));
        const bg = idx % 2 === 1 ? 'F8FAFC' : 'FFFFFF';
        return [
          { text: w, options: { fill: { color: bg }, bold: true } },
          { text: String(wh.filter((f) => f.hazard?.flood).length), options: { fill: { color: bg }, align: 'right' as const } },
          { text: String(wh.filter((f) => f.hazard?.tsunami).length), options: { fill: { color: bg }, align: 'right' as const } },
          { text: String(wh.filter((f) => f.type === '病院').length), options: { fill: { color: bg }, align: 'right' as const, bold: true } },
          { text: String(wh.filter((f) => f.type === '有床診療所').length), options: { fill: { color: bg }, align: 'right' as const } },
          { text: String(wh.filter((f) => f.tags.includes('dialysis')).length), options: { fill: { color: bg }, align: 'right' as const } },
          { text: `${wh.reduce((sum, f) => sum + (f.total_beds || 0), 0).toLocaleString()}床`, options: { fill: { color: bg }, align: 'right' as const, bold: true } },
        ];
      }),
    ];
    s.addTable(hzRows, {
      x: 0.4,
      y: 1.05,
      w: W - 0.8,
      fontFace: FONT_JP,
      fontSize: isPortrait ? 9 : 9.5,
      border: { type: 'solid', color: BORDER, pt: 0.5 },
      rowH: 0.42,
    });

    const topHzHosps = baseData
      .filter((f) => f.type === '病院' && f.hazard && (f.hazard.flood || f.hazard.tsunami))
      .sort((a, b) => (b.total_beds || 0) - (a.total_beds || 0))
      .slice(0, 12);
    if (topHzHosps.length > 0) {
      s.addText('主なハザード該当病院（病床数上位）', {
        x: 0.4,
        y: 4.65,
        w: W - 0.8,
        h: 0.3,
        fontFace: FONT_JP,
        fontSize: 11,
        bold: true,
        color: NAVY,
      });
      s.addText(
        topHzHosps
          .map(
            (h) =>
              `・${h.name}（${h.ward}・${h.total_beds}床）… ${[
                h.hazard?.flood ? `洪水:${h.hazard.flood}` : '',
                h.hazard?.tsunami ? `津波:${h.hazard.tsunami}` : '',
              ]
                .filter(Boolean)
                .join('／')}`
          )
          .join('\n'),
        {
          x: 0.4,
          y: 5.0,
          w: W - 0.8,
          h: isPortrait ? 5.8 : 2.75,
          fontFace: FONT_JP,
          fontSize: 9,
          color: '334155',
          lineSpacingMultiple: 1.35,
          valign: 'top',
        }
      );
    }
  }

  // ==================== SLIDE 5+: FACILITY DIRECTORY ====================
  if (options.includeFacilityList && filteredFacilities.length > 0) {
    const listTarget =
      options.maxListRows > 0 ? filteredFacilities.slice(0, options.maxListRows) : filteredFacilities;
    const perSlide = isPortrait ? 18 : 14;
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

      const rows: PptxGenJS.TableRow[] = isPortrait
        ? [
            ['区', '医療機関名・区分', '主な診療科', '指定区分・機能', '所在地・電話'].map((h) => ({
              text: h,
              options: { bold: true, color: 'FFFFFF', fill: { color: NAVY } },
            })),
            ...slice.map((f, idx) => {
              const bg = f.status === '休止' ? 'FEF3C7' : idx % 2 === 1 ? 'F8FAFC' : 'FFFFFF';
              const depts = (f.departments || []).slice(0, 4).join('・') + ((f.departments || []).length > 4 ? ' 他' : '');
              const lbls = (f.labels || []).slice(0, 2).join('／') + ((f.labels || []).length > 2 ? ' 他' : '');
              const suspTag = f.status === '休止' ? '【休止】' : '';
              return [
                { text: f.ward, options: { fill: { color: bg }, bold: true } },
                {
                  text: `${suspTag}${f.name}\n${f.type}${f.total_beds ? `・${f.total_beds}床` : ''}`,
                  options: { fill: { color: bg }, bold: true },
                },
                { text: depts || '—', options: { fill: { color: bg } } },
                { text: lbls || '—', options: { fill: { color: bg } } },
                { text: `${f.address.replace(/^堺市/, '')}\n${f.tel || ''}`, options: { fill: { color: bg } } },
              ];
            }),
          ]
        : [
            ['区', '医療機関名', '区分・病床', '主な診療科', '指定区分・機能', '所在地・電話'].map((h) => ({
              text: h,
              options: { bold: true, color: 'FFFFFF', fill: { color: NAVY } },
            })),
            ...slice.map((f, idx) => {
              const bg = f.status === '休止' ? 'FEF3C7' : idx % 2 === 1 ? 'F8FAFC' : 'FFFFFF';
              const depts = (f.departments || []).slice(0, 5).join('・') + ((f.departments || []).length > 5 ? ' 他' : '');
              const lbls = (f.labels || []).slice(0, 3).join('／') + ((f.labels || []).length > 3 ? ' 他' : '');
              const suspTag = f.status === '休止' ? '【休止】' : '';
              return [
                { text: f.ward, options: { fill: { color: bg }, bold: true } },
                { text: `${suspTag}${f.name}`, options: { fill: { color: bg }, bold: true } },
                { text: `${f.type}${f.total_beds ? `\n${f.total_beds}床` : ''}`, options: { fill: { color: bg } } },
                { text: depts || '—', options: { fill: { color: bg } } },
                { text: lbls || '—', options: { fill: { color: bg } } },
                { text: `${f.address.replace(/^堺市/, '')}\n${f.tel || ''}`, options: { fill: { color: bg } } },
              ];
            }),
          ];

      s.addTable(rows, {
        x: 0.38,
        y: 1.0,
        w: W - 0.76,
        fontFace: FONT_JP,
        fontSize: isPortrait ? 7.2 : 7.6,
        color: '1E293B',
        border: { type: 'solid', color: 'E2E8F0', pt: 0.5 },
        colW: isPortrait ? [0.62, 1.98, 1.68, 1.5, 1.73] : [0.68, 2.25, 1.05, 2.4, 2.2, 2.35],
        rowH: isPortrait ? 0.53 : 0.44,
        valign: 'middle',
      });
    }
  }
}
