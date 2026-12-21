import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Copy,
  FileDown,
  FileSpreadsheet,
  FileText,
  Globe,
  Grid,
  Image as ImageIcon,
  Layers,
  LayoutPanelLeft,
  LayoutPanelTop,
  List,
  Loader2,
  Map as MapIcon,
  Plus,
  Presentation,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ChoroplethMode,
  DatasetMeta,
  ExportPageItem,
  ExportPageKind,
  ExportPreset,
  Facility,
  FilterState,
  HazardLayerId,
  HistoryData,
  PageOrientation,
} from '../types/medical';
import { describeFilterSummary, formatDateJp } from '../utils/filters';
import { generatePowerPointDeck, type ExportOptions } from '../utils/exportPptx';
import { generatePdfReport } from '../utils/exportPdf';
import { exportGeoJson, exportMultiSheetExcel } from '../utils/exportData';
import { getCustomAnalyticsPageCount } from '../utils/exportCustomAnalytics';
import {
  HAZARD_LAYERS,
  renderMapSnapshotDataUrl,
  type SchoolDistrictGeoJson,
  type WardsGeoJson,
} from '../utils/mapRenderer';
import { WARD_ORDER } from '../constants/categories';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  filteredFacilities: Facility[];
  allFacilities: Facility[];
  wardsGeo: WardsGeoJson | null;
  elementaryGeo?: SchoolDistrictGeoJson | null;
  juniorHighGeo?: SchoolDistrictGeoJson | null;
  meta: DatasetMeta;
  filter: FilterState;
  hazards: HazardLayerId[];
  hazardOpacity: number;
  hazardHighContrast: boolean;
  wardColorFill: boolean;
  history: HistoryData | null;
  standardsCatalog: string[];
  exportPages: ExportPageItem[];
  onUpdatePages: (next: ExportPageItem[]) => void;
  onAddMapPage: () => void;
  onAddListPage: (maxRows: number) => void;
  onToast: (msg: string) => void;
}

export function ExportModal({
  open,
  onClose,
  filteredFacilities,
  allFacilities,
  wardsGeo,
  elementaryGeo,
  juniorHighGeo,
  meta,
  filter,
  hazards,
  hazardOpacity,
  hazardHighContrast,
  wardColorFill,
  history,
  standardsCatalog,
  exportPages,
  onUpdatePages,
  onAddMapPage,
  onAddListPage,
  onToast,
}: ExportModalProps) {
  const [builderMode, setBuilderMode] = useState<'builder' | 'preset'>('builder');
  const [preset, setPreset] = useState<ExportPreset>('full');
  const [orientation, setOrientation] = useState<PageOrientation>('landscape');
  const [title, setTitle] = useState('堺市 医療機関マップ資料');
  const [subtitle, setSubtitle] = useState('');
  const [author, setAuthor] = useState('');
  const [basemap, setBasemap] = useState<'gsi_pale' | 'gsi_std' | 'blank'>('gsi_pale');
  const [showHospitalLabels, setShowHospitalLabels] = useState(true);
  const [includeHazards, setIncludeHazards] = useState(true);
  const [includeCover, setIncludeCover] = useState(true);
  const [includeMap, setIncludeMap] = useState(true);
  const [includeSevenWards, setIncludeSevenWards] = useState(false);
  const [includeWardSummary, setIncludeWardSummary] = useState(true);
  const [includeDeptBreakdown, setIncludeDeptBreakdown] = useState(true);
  const [includeBfrSlide, setIncludeBfrSlide] = useState(false);
  const [includeCrossTabSlide, setIncludeCrossTabSlide] = useState(false);
  const [includeHazardBcpSlide, setIncludeHazardBcpSlide] = useState(false);
  const [includeFacilityList, setIncludeFacilityList] = useState(true);
  const [maxListRows, setMaxListRows] = useState(60);
  const [busyMode, setBusyMode] = useState<null | 'pptx' | 'pdf' | 'png' | 'xlsx'>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const filterSummary = describeFilterSummary(filter, standardsCatalog);
  const updatedJp = formatDateJp(meta.updatedAt) || meta.updatedAt;
  const activeHazards = includeHazards ? hazards : [];
  const activeSchoolGeo =
    filter.schoolDistrictType === 'junior_high' ? juniorHighGeo || null : elementaryGeo || null;

  const applyPreset = (p: ExportPreset) => {
    setPreset(p);
    if (p === 'full') {
      setIncludeCover(true);
      setIncludeMap(true);
      setIncludeSevenWards(false);
      setIncludeWardSummary(true);
      setIncludeDeptBreakdown(true);
      setIncludeBfrSlide(true);
      setIncludeCrossTabSlide(false);
      setIncludeHazardBcpSlide(false);
      setIncludeFacilityList(true);
    } else if (p === 'map_only') {
      setIncludeCover(false);
      setIncludeMap(true);
      setIncludeSevenWards(false);
      setIncludeWardSummary(false);
      setIncludeDeptBreakdown(false);
      setIncludeBfrSlide(false);
      setIncludeCrossTabSlide(false);
      setIncludeHazardBcpSlide(false);
      setIncludeFacilityList(false);
    } else if (p === 'seven_wards') {
      setIncludeCover(false);
      setIncludeMap(true);
      setIncludeSevenWards(true);
      setIncludeWardSummary(false);
      setIncludeDeptBreakdown(false);
      setIncludeBfrSlide(false);
      setIncludeCrossTabSlide(false);
      setIncludeHazardBcpSlide(false);
      setIncludeFacilityList(false);
    } else if (p === 'stats_only') {
      setIncludeCover(false);
      setIncludeMap(false);
      setIncludeSevenWards(false);
      setIncludeWardSummary(true);
      setIncludeDeptBreakdown(true);
      setIncludeBfrSlide(true);
      setIncludeCrossTabSlide(true);
      setIncludeHazardBcpSlide(true);
      setIncludeFacilityList(false);
    } else if (p === 'list_only') {
      setIncludeCover(false);
      setIncludeMap(false);
      setIncludeSevenWards(false);
      setIncludeWardSummary(false);
      setIncludeDeptBreakdown(false);
      setIncludeBfrSlide(false);
      setIncludeCrossTabSlide(false);
      setIncludeHazardBcpSlide(false);
      setIncludeFacilityList(true);
    }
  };

  useEffect(() => {
    if (!open || !wardsGeo) return;
    setSubtitle(filterSummary);
    let cancelled = false;
    setPreviewLoading(true);
    renderMapSnapshotDataUrl(filteredFacilities, wardsGeo, {
      width: orientation === 'portrait' ? 840 : 960,
      height: orientation === 'portrait' ? 720 : 610,
      selectedWard: filter.selectedWard,
      basemap,
      showHospitalLabels,
      showWardLabels: true,
      hazards: activeHazards,
      hazardOpacity,
      hazardHighContrast,
      wardColorFill,
      schoolDistrictGeo: activeSchoolGeo,
      selectedSchoolDistricts: filter.selectedSchoolDistricts,
      schoolDistrictType: filter.schoolDistrictType,
    })
      .then((url) => {
        if (!cancelled) setPreviewUrl(url);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    open,
    basemap,
    orientation,
    showHospitalLabels,
    includeHazards,
    hazards,
    hazardOpacity,
    hazardHighContrast,
    wardColorFill,
    filteredFacilities,
    wardsGeo,
    activeSchoolGeo,
    filter.selectedWard,
    filter.selectedSchoolDistricts,
    filter.schoolDistrictType,
    filterSummary,
  ]);

  const pageEstimate = useMemo(() => {
    if (builderMode === 'builder') {
      let pptxSlides = 0;
      let pdfPages = 0;
      for (const item of exportPages) {
        if (item.kind === 'seven_wards') {
          pptxSlides += WARD_ORDER.length;
          pdfPages += WARD_ORDER.length;
        } else if (item.kind === 'custom_analytics') {
          if (item.analyticsTable) {
            const perSlide = orientation === 'portrait' ? 22 : 14;
            pptxSlides += Math.max(1, Math.ceil(item.analyticsTable.rows.length / perSlide));
            pdfPages += getCustomAnalyticsPageCount(item.analyticsTable, orientation);
          }
        } else if (item.kind === 'facility_list') {
          const facs = item.facilitiesSnapshot || filteredFacilities;
          const limit = item.maxListRows ?? maxListRows;
          const cnt = limit > 0 ? Math.min(limit, facs.length) : facs.length;
          if (cnt > 0) {
            pptxSlides += Math.ceil(cnt / (orientation === 'portrait' ? 18 : 14));
            pdfPages += Math.ceil(cnt / (orientation === 'portrait' ? 26 : 20));
          }
        } else {
          pptxSlides += 1;
          pdfPages += 1;
        }
      }
      return { pptxSlides, pdfPages };
    }

    const listCount = includeFacilityList
      ? maxListRows > 0
        ? Math.min(maxListRows, filteredFacilities.length)
        : filteredFacilities.length
      : 0;
    const pptxListSlides = listCount > 0 ? Math.ceil(listCount / (orientation === 'portrait' ? 18 : 14)) : 0;
    const pdfListPages = listCount > 0 ? Math.ceil(listCount / (orientation === 'portrait' ? 26 : 20)) : 0;
    const pptxSlides =
      (includeCover ? 1 : 0) +
      (includeMap ? 1 : 0) +
      (includeSevenWards ? WARD_ORDER.length : 0) +
      (includeWardSummary ? 1 : 0) +
      (includeDeptBreakdown ? 1 : 0) +
      (includeBfrSlide ? 1 : 0) +
      (includeCrossTabSlide ? 1 : 0) +
      (includeHazardBcpSlide ? 1 : 0) +
      pptxListSlides;
    const pdfPages =
      (includeCover ? 1 : 0) +
      (includeMap ? 1 : 0) +
      (includeSevenWards ? WARD_ORDER.length : 0) +
      (includeWardSummary || includeDeptBreakdown ? 1 : 0) +
      (includeBfrSlide || includeCrossTabSlide || includeHazardBcpSlide ? 1 : 0) +
      pdfListPages;
    return { pptxSlides, pdfPages };
  }, [
    builderMode,
    exportPages,
    includeCover,
    includeMap,
    includeSevenWards,
    includeWardSummary,
    includeDeptBreakdown,
    includeBfrSlide,
    includeCrossTabSlide,
    includeHazardBcpSlide,
    includeFacilityList,
    maxListRows,
    filteredFacilities.length,
    orientation,
  ]);

  if (!open) return null;

  const buildOptions = (overridePages?: ExportPageItem[]): ExportOptions => ({
    title: title.trim() || '堺市 医療機関マップ資料',
    subtitle: subtitle.trim() || filterSummary,
    author: author.trim(),
    orientation,
    basemap,
    showHospitalLabels,
    includeCover,
    includeMap,
    includeSevenWards,
    includeWardSummary,
    includeDeptBreakdown,
    includeBfrSlide,
    includeCrossTabSlide,
    includeHazardBcpSlide,
    includeFacilityList,
    maxListRows,
    hazards: activeHazards,
    hazardOpacity,
    hazardHighContrast,
    wardColorFill,
    schoolDistrictGeo: activeSchoolGeo,
    elementaryGeo,
    juniorHighGeo,
    pages: overridePages ?? (builderMode === 'builder' ? exportPages : undefined),
  });

  const addStandardPage = (kind: ExportPageKind, label: string) => {
    const item: ExportPageItem = {
      id: `pg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      kind,
      title: kind === 'cover' ? title.trim() || '堺市 医療機関マップ資料' : label,
      subtitle: kind === 'cover' ? subtitle.trim() || filterSummary : undefined,
      basemapSnapshot: basemap,
      showHospitalLabelsSnapshot: showHospitalLabels,
      hazardsSnapshot: activeHazards,
      hazardOpacitySnapshot: hazardOpacity,
      hazardHighContrastSnapshot: hazardHighContrast,
      wardColorFillSnapshot: wardColorFill,
      filterSnapshot: kind === 'seven_wards' ? { ...filter } : undefined,
      facilitiesSnapshot: kind === 'seven_wards' ? filteredFacilities : undefined,
      filterDescSnapshot: kind === 'seven_wards' ? filterSummary : undefined,
    };
    onUpdatePages([...exportPages, item]);
  };

  const movePage = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= exportPages.length) return;
    const next = [...exportPages];
    const [removed] = next.splice(idx, 1);
    next.splice(target, 0, removed);
    onUpdatePages(next);
  };

  const duplicatePage = (idx: number) => {
    const src = exportPages[idx];
    if (!src) return;
    const copy: ExportPageItem = {
      ...src,
      id: `pg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: `${src.title} (複製)`,
    };
    const next = [...exportPages];
    next.splice(idx + 1, 0, copy);
    onUpdatePages(next);
  };

  const removePage = (idx: number) => {
    onUpdatePages(exportPages.filter((_, i) => i !== idx));
  };

  const updatePageTitle = (idx: number, nextTitle: string) => {
    onUpdatePages(exportPages.map((p, i) => (i === idx ? { ...p, title: nextTitle } : p)));
  };

  const handleQuickSingleExport = async (format: 'pdf' | 'pptx', kind: 'map' | 'facility_list') => {
    if (!wardsGeo) return;
    const singleItem: ExportPageItem = {
      id: `quick_${Date.now()}`,
      kind,
      title: kind === 'map' ? '堺市 医療機関分布マップ' : '対象医療機関一覧',
      subtitle: filterSummary,
      filterSnapshot: { ...filter },
      facilitiesSnapshot: filteredFacilities,
      filterDescSnapshot: filterSummary,
      hazardsSnapshot: activeHazards,
      hazardOpacitySnapshot: hazardOpacity,
      hazardHighContrastSnapshot: hazardHighContrast,
      wardColorFillSnapshot: wardColorFill,
      basemapSnapshot: basemap,
      showHospitalLabelsSnapshot: showHospitalLabels,
      maxListRows,
    };
    setBusyMode(format);
    try {
      const opts = buildOptions([singleItem]);
      if (format === 'pdf') {
        await generatePdfReport(filteredFacilities, allFacilities, wardsGeo, meta, filter, opts);
        onToast(`${kind === 'map' ? '現在のマップ' : '絞り込み一覧'}をPDF出力しました`);
      } else {
        await generatePowerPointDeck(filteredFacilities, allFacilities, wardsGeo, meta, filter, opts);
        onToast(`${kind === 'map' ? '現在のマップ' : '絞り込み一覧'}をPowerPoint出力しました`);
      }
    } catch (e) {
      onToast('出力エラー: ' + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusyMode(null);
    }
  };

  const handleExportPptx = async () => {
    if (!wardsGeo) return;
    setBusyMode('pptx');
    try {
      await generatePowerPointDeck(filteredFacilities, allFacilities, wardsGeo, meta, filter, buildOptions());
      onToast(`PowerPoint資料（A4${orientation === 'portrait' ? '縦' : '横'}・${pageEstimate.pptxSlides}スライド）を出力しました`);
    } catch (e) {
      onToast('PowerPoint生成エラー: ' + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusyMode(null);
    }
  };

  const handleExportPdf = async () => {
    if (!wardsGeo) return;
    setBusyMode('pdf');
    try {
      await generatePdfReport(filteredFacilities, allFacilities, wardsGeo, meta, filter, buildOptions());
      onToast(`PDF資料（A4${orientation === 'portrait' ? '縦' : '横'}・${pageEstimate.pdfPages}ページ）を出力しました`);
    } catch (e) {
      onToast('PDF生成エラー: ' + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusyMode(null);
    }
  };

  const handleExportPng = async () => {
    if (!wardsGeo) return;
    setBusyMode('png');
    try {
      const dataUrl = await renderMapSnapshotDataUrl(filteredFacilities, wardsGeo, {
        width: orientation === 'portrait' ? 1600 : 2000,
        height: orientation === 'portrait' ? 1900 : 1280,
        selectedWard: filter.selectedWard,
        basemap,
        showHospitalLabels,
        showWardLabels: true,
        hazards: activeHazards,
        hazardOpacity,
        hazardHighContrast,
        wardColorFill,
        schoolDistrictGeo: activeSchoolGeo,
        selectedSchoolDistricts: filter.selectedSchoolDistricts,
        schoolDistrictType: filter.schoolDistrictType,
      });
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `sakai_medical_map_${orientation === 'portrait' ? 'tate' : 'yoko'}_${new Date()
        .toISOString()
        .slice(0, 10)
        .replace(/-/g, '')}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      onToast('高解像度マップ画像 (.png) をダウンロードしました');
    } catch (e) {
      onToast('画像生成エラー: ' + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusyMode(null);
    }
  };

  const handleExportExcel = () => {
    setBusyMode('xlsx');
    try {
      exportMultiSheetExcel(filteredFacilities, allFacilities, meta, filter, history);
      onToast('分析用Excelブック（.xlsx・全5シート）を出力しました');
    } catch (e) {
      onToast('Excel生成エラー: ' + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusyMode(null);
    }
  };

  const handleExportGeoJson = () => {
    exportGeoJson(filteredFacilities, filter, standardsCatalog);
    onToast(`GIS用GeoJSON（${filteredFacilities.length}施設）をダウンロードしました`);
  };

  const noneSelected = pageEstimate.pptxSlides === 0 && pageEstimate.pdfPages === 0;

  return (
    <div
      className="no-print fixed inset-0 bg-slate-900/55 z-[60] flex items-center justify-center p-3"
      role="dialog"
      aria-modal="true"
      aria-labelledby="exportModalTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busyMode) onClose();
      }}
    >
      <div className="bg-white rounded-2xl w-full max-w-4xl max-h-[93dvh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div>
            <h2 id="exportModalTitle" className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <FileDown className="w-5 h-5 text-indigo-600" />
              PDF・PowerPoint資料出力（A4縦・横最適化）
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              抽出対象: <strong>{filteredFacilities.length.toLocaleString()}施設</strong> ｜ 基準日: {meta.versionLabel}（最終更新: {updatedJp}）
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={!!busyMode}
            className="w-8 h-8 rounded-lg bg-slate-200/70 hover:bg-slate-300/70 flex items-center justify-center text-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
        {/* Top Mode Switcher & A4 Orientation Bar */}
        <div className="px-4 sm:px-5 py-2.5 sm:py-3 bg-indigo-50/60 border-b border-indigo-100 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 text-xs shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setBuilderMode('builder')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-extrabold border whitespace-nowrap transition cursor-pointer ${
                builderMode === 'builder'
                  ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                  : 'bg-white border-indigo-200 text-indigo-900 hover:bg-indigo-100/70'
              }`}
            >
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span>ページ構成ビルダー ({exportPages.length}件)</span>
            </button>
            <button
              type="button"
              onClick={() => setBuilderMode('preset')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold border whitespace-nowrap transition cursor-pointer ${
                builderMode === 'preset'
                  ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                  : 'bg-white border-indigo-200 text-indigo-900 hover:bg-indigo-100/70'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>定型プリセット一括</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="font-extrabold text-indigo-950 whitespace-nowrap">用紙向き:</span>
            <div className="inline-flex bg-white border border-indigo-200 rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => setOrientation('landscape')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-bold whitespace-nowrap transition cursor-pointer ${
                  orientation === 'landscape' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LayoutPanelLeft className="w-3.5 h-3.5" />
                <span>A4 横</span>
              </button>
              <button
                type="button"
                onClick={() => setOrientation('portrait')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-bold whitespace-nowrap transition cursor-pointer ${
                  orientation === 'portrait' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LayoutPanelTop className="w-3.5 h-3.5" />
                <span>A4 縦</span>
              </button>
            </div>
          </div>
        </div>

        {/* Builder Mode Panel */}
        {builderMode === 'builder' && (
          <div className="p-4 sm:p-5 space-y-4 text-xs">
            {/* 1-click Single Export (no cover required) */}
            <div className="bg-gradient-to-r from-slate-50 to-blue-50/70 border border-blue-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2.5">
              <div>
                <div className="font-extrabold text-slate-900 text-xs">単体クイック出力（表紙なし・今の状態だけすぐ出力）</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  現在の絞込: {filterSummary}（{filteredFacilities.length}施設）
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={!!busyMode}
                  onClick={() => handleQuickSingleExport('pdf', 'map')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  <MapIcon className="w-3.5 h-3.5" />
                  <span>今のマップだけPDF</span>
                </button>
                <button
                  type="button"
                  disabled={!!busyMode}
                  onClick={() => handleQuickSingleExport('pptx', 'map')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  <MapIcon className="w-3.5 h-3.5" />
                  <span>PPTX</span>
                </button>
                <button
                  type="button"
                  disabled={!!busyMode || filteredFacilities.length === 0}
                  onClick={() => handleQuickSingleExport('pdf', 'facility_list')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  <List className="w-3.5 h-3.5" />
                  <span>今の絞込一覧だけPDF</span>
                </button>
                <button
                  type="button"
                  disabled={!!busyMode || filteredFacilities.length === 0}
                  onClick={() => handleQuickSingleExport('pptx', 'facility_list')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  <List className="w-3.5 h-3.5" />
                  <span>PPTX</span>
                </button>
              </div>
            </div>

            {/* Add Page Controls */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-extrabold text-slate-800">出力ページリストに追加する:</span>
                <span className="text-[11px] text-slate-500">
                  ※「集計・分析 ＞ 自由集計」からもカスタムクロス表をページ追加できます
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={onAddMapPage}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  現在のマップを追加
                </button>
                <button
                  type="button"
                  onClick={() => onAddListPage(maxListRows)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  現在の絞込一覧を追加
                </button>
                <button
                  type="button"
                  onClick={() => addStandardPage('cover', '表紙')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  表紙
                </button>
                <button
                  type="button"
                  onClick={() => addStandardPage('ward_summary', '行政区別サマリー')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  行政区別集計
                </button>
                <button
                  type="button"
                  onClick={() => addStandardPage('dept_breakdown', '診療科別集計')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  診療科別
                </button>
                <button
                  type="button"
                  onClick={() => addStandardPage('crosstab', '区×診療科クロス集計')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  区×診療科
                </button>
                <button
                  type="button"
                  onClick={() => addStandardPage('bfr', '病床機能報告 vs 必要病床数')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  病床機能
                </button>
                <button
                  type="button"
                  onClick={() => addStandardPage('hazard_bcp', '災害BCP・ハザード集計')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  災害BCP
                </button>
                <button
                  type="button"
                  onClick={() => addStandardPage('seven_wards', '7区分割マップ')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  7区マップ
                </button>
              </div>
            </div>

            {/* Ordered Page List */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-3.5 py-2.5 bg-slate-900 text-white flex items-center justify-between">
                <span className="font-extrabold">
                  出力ページ構成（{exportPages.length}項目 ／ 推定 PDF {pageEstimate.pdfPages}頁・PPTX {pageEstimate.pptxSlides}スライド）
                </span>
                {exportPages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onUpdatePages([])}
                    className="text-[11px] font-bold text-rose-300 hover:text-rose-200 cursor-pointer"
                  >
                    すべてクリア
                  </button>
                )}
              </div>
              {exportPages.length === 0 ? (
                <div className="p-6 text-center text-slate-500 space-y-1.5 bg-white">
                  <p className="font-bold text-slate-700">出力ページリストは空です</p>
                  <p className="text-[11px]">
                    上のボタンから「現在のマップ」「現在の絞込一覧」「各統計ページ」を追加するか、上の「単体クイック出力」で1ページだけ即出力できます。
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-200 bg-white">
                  {exportPages.map((pg, idx) => (
                    <div key={pg.id} className="p-2.5 sm:px-3.5 flex flex-wrap sm:flex-nowrap items-center gap-2.5">
                      <span className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-800 font-extrabold text-[11px] flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-bold text-[10px] shrink-0">
                        {pg.kind === 'map'
                          ? 'マップ'
                          : pg.kind === 'custom_analytics'
                            ? '自由集計'
                            : pg.kind === 'facility_list'
                              ? '施設一覧'
                              : pg.kind === 'cover'
                                ? '表紙'
                                : pg.kind === 'seven_wards'
                                  ? '7区マップ'
                                  : '統計'}
                      </span>
                      <div className="flex-1 min-w-[160px]">
                        <input
                          type="text"
                          value={pg.title}
                          onChange={(e) => updatePageTitle(idx, e.target.value)}
                          className="w-full px-2 py-1 rounded border border-slate-200 text-xs font-bold text-slate-900 focus:outline-none focus:border-blue-500"
                        />
                        {(pg.filterDescSnapshot || pg.analyticsTable) && (
                          <div className="text-[10px] text-slate-500 truncate mt-0.5">
                            {pg.analyticsTable
                              ? `対象: ${pg.analyticsTable.scopeLabel}（${pg.analyticsTable.rows.length}行）`
                              : `${pg.filterDescSnapshot}（${pg.facilitiesSnapshot?.length ?? filteredFacilities.length}施設）`}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => movePage(idx, -1)}
                          title="上へ移動"
                          className="p-1.5 rounded border border-slate-200 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === exportPages.length - 1}
                          onClick={() => movePage(idx, 1)}
                          title="下へ移動"
                          className="p-1.5 rounded border border-slate-200 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => duplicatePage(idx)}
                          title="複製"
                          className="p-1.5 rounded border border-slate-200 hover:bg-slate-100 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removePage(idx)}
                          title="削除"
                          className="p-1.5 rounded border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Classic Preset Mode */}
        {builderMode === 'preset' && (
          <>
        {/* Top Quick Preset Bar */}
        <div className="px-4 sm:px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-1.5 text-xs shrink-0">
          <span className="font-extrabold text-slate-700 mr-1">一括プリセット:</span>
          {(
            [
              { id: 'full', label: 'フル資料', icon: Sparkles },
              { id: 'map_only', label: '地図のみ', icon: MapIcon },
              { id: 'seven_wards', label: '7区一括マップ', icon: Grid },
              { id: 'stats_only', label: '統計資料のみ', icon: BarChart3 },
              { id: 'list_only', label: '一覧表のみ', icon: List },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = preset === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => applyPreset(item.id)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-bold border whitespace-nowrap transition cursor-pointer ${
                  active
                    ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                    : 'bg-white border-indigo-200 text-indigo-900 hover:bg-indigo-100/70'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 text-xs">
          {/* Left: Live Map Preview */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-extrabold text-slate-800">
                {includeMap || includeSevenWards
                  ? `出力マップ プレビュー（A4${orientation === 'portrait' ? '縦' : '横'}）`
                  : '地図ページは現在オフです（統計・一覧のみ出力）'}
              </span>
              {(includeMap || includeSevenWards) && (
                <div className="flex items-center gap-1 shrink-0">
                  {(
                    [
                      { id: 'gsi_pale', label: '淡色地図' },
                      { id: 'gsi_std', label: '標準地図' },
                      { id: 'blank', label: '白地図' },
                    ] as const
                  ).map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setBasemap(b.id)}
                      className={`px-2 py-1 rounded-lg text-[11px] font-bold border whitespace-nowrap cursor-pointer ${
                        basemap === b.id
                          ? 'bg-slate-900 border-slate-900 text-white'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div
              className={`relative bg-slate-100 rounded-xl border border-slate-200 overflow-hidden flex items-center justify-center transition-all ${
                !(includeMap || includeSevenWards)
                  ? 'opacity-45 grayscale aspect-[16/10]'
                  : orientation === 'portrait'
                  ? 'aspect-[7/6]'
                  : 'aspect-[16/10]'
              }`}
            >
              {previewUrl ? (
                <img src={previewUrl} alt="出力マッププレビュー" className="w-full h-full object-contain" />
              ) : (
                <div className="text-slate-400">マップを描画中...</div>
              )}
              {previewLoading && (
                <div className="absolute inset-0 bg-white/60 flex items-center justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
                </div>
              )}
            </div>

            {(includeMap || includeSevenWards) && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                <label className="inline-flex items-center gap-2 text-slate-700 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showHospitalLabels}
                    onChange={(e) => setShowHospitalLabels(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>主要病院の名称ラベルを地図上に表示</span>
                </label>
                {hazards.length > 0 && (
                  <label className="inline-flex items-center gap-2 text-sky-800 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeHazards}
                      onChange={(e) => setIncludeHazards(e.target.checked)}
                      className="rounded border-sky-300"
                    />
                    <span>
                      ハザードマップ重ね合わせを反映（
                      {hazards.map((h) => HAZARD_LAYERS.find((x) => x.id === h)?.shortLabel || h).join('・')}）
                    </span>
                  </label>
                )}
              </div>
            )}
          </div>

          {/* Right: Options */}
          <div className="lg:col-span-5 space-y-3.5">
            <div className="space-y-2">
              <div>
                <label className="block font-bold text-slate-600 mb-1">資料タイトル</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:border-indigo-600"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">サブタイトル / 抽出条件</label>
                <input
                  type="text"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:border-indigo-600"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">作成部署・担当者名（任意）</label>
                <input
                  type="text"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="例：堺市 健康医療推進課"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:border-indigo-600"
                />
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5">
              <div className="flex items-center justify-between mb-1">
                <span className="font-extrabold text-slate-800">含めるページ・スライド（個別切替可）</span>
                <span className="text-[10.5px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full">
                  A4{orientation === 'portrait' ? '縦' : '横'}
                </span>
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeCover}
                  onChange={(e) => {
                    setIncludeCover(e.target.checked);
                    setPreset('custom');
                  }}
                />
                <span>表紙（タイトル・KPIサマリーカード付）</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeMap}
                  onChange={(e) => {
                    setIncludeMap(e.target.checked);
                    setPreset('custom');
                  }}
                />
                <span>医療機関分布マップ（堺市全体）＋抽出サマリー</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeSevenWards}
                  onChange={(e) => {
                    setIncludeSevenWards(e.target.checked);
                    setPreset('custom');
                  }}
                />
                <span>行政区別 拡大マップ（全7区一括・7頁/スライド）</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeWardSummary}
                  onChange={(e) => {
                    setIncludeWardSummary(e.target.checked);
                    setPreset('custom');
                  }}
                />
                <span>統計①：行政区別 集計テーブル＆棒グラフ</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeDeptBreakdown}
                  onChange={(e) => {
                    setIncludeDeptBreakdown(e.target.checked);
                    setPreset('custom');
                  }}
                />
                <span>統計②：診療科別 標榜医療機関数グラフ</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeBfrSlide}
                  onChange={(e) => {
                    setIncludeBfrSlide(e.target.checked);
                    setPreset('custom');
                  }}
                />
                <span>政策①：病床機能報告 vs 2025年必要病床数</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeCrossTabSlide}
                  onChange={(e) => {
                    setIncludeCrossTabSlide(e.target.checked);
                    setPreset('custom');
                  }}
                />
                <span>政策②：行政区×診療科 クロス集計表</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeHazardBcpSlide}
                  onChange={(e) => {
                    setIncludeHazardBcpSlide(e.target.checked);
                    setPreset('custom');
                  }}
                />
                <span>政策③：災害BCP・ハザード該当施設集計</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeFacilityList}
                  onChange={(e) => {
                    setIncludeFacilityList(e.target.checked);
                    setPreset('custom');
                  }}
                />
                <span>対象医療機関一覧表</span>
              </label>

              {includeFacilityList && (
                <div className="pt-1.5 pl-5 flex items-center gap-2">
                  <span className="text-slate-600 font-semibold">一覧の掲載上限:</span>
                  <select
                    value={maxListRows}
                    onChange={(e) => setMaxListRows(Number(e.target.value))}
                    className="px-2 py-1 rounded-lg border border-slate-300 bg-white font-bold"
                  >
                    <option value={45}>上位 45件</option>
                    <option value={60}>上位 60件</option>
                    <option value={150}>上位 150件</option>
                    <option value={0}>全 {filteredFacilities.length}件すべて</option>
                  </select>
                </div>
              )}

              <div className="pt-2 mt-1 border-t border-slate-200 text-[11px] text-slate-600 flex items-center justify-between">
                <span>出力ボリューム目安</span>
                <span className="font-extrabold text-slate-900">
                  PDF {pageEstimate.pdfPages}頁 ／ PPTX {pageEstimate.pptxSlides}スライド
                </span>
              </div>
            </div>
          </div>
        </div>
          </>
        )}
        </div>

        {/* Footer Buttons */}
        <div className="px-3.5 sm:px-5 py-2.5 sm:py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={!!busyMode}
              onClick={handleExportPng}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {busyMode === 'png' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImageIcon className="w-3.5 h-3.5" />}
              地図PNG
            </button>
            <button
              type="button"
              disabled={!!busyMode}
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-800 text-xs font-bold cursor-pointer disabled:opacity-50"
              title="行政区別・区×診療科クロス・病床/外来機能・抽出一覧・月次推移の5シートExcelを出力"
            >
              {busyMode === 'xlsx' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileSpreadsheet className="w-3.5 h-3.5" />}
              Excel (.xlsx・5シート)
            </button>
            <button
              type="button"
              disabled={!!busyMode}
              onClick={handleExportGeoJson}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-300 text-sky-800 text-xs font-bold cursor-pointer disabled:opacity-50"
              title="QGIS等でそのまま読み込めるGeoJSON形式で出力"
            >
              <Globe className="w-3.5 h-3.5" />
              GeoJSON
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!!busyMode || noneSelected}
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold shadow-xs cursor-pointer disabled:opacity-50"
            >
              {busyMode === 'pdf' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
              PDF出力（A4{orientation === 'portrait' ? '縦' : '横'}）
            </button>
            <button
              type="button"
              disabled={!!busyMode || noneSelected}
              onClick={handleExportPptx}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-extrabold shadow-xs cursor-pointer disabled:opacity-50"
            >
              {busyMode === 'pptx' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Presentation className="w-4 h-4" />
              )}
              PowerPoint出力（A4{orientation === 'portrait' ? '縦' : '横'}）
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
