import { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, FileDown, List, Map as MapIcon, Search } from 'lucide-react';
import type {
  ActiveTab,
  CommunityCareFacility,
  CommunityLayerId,
  CustomAnalyticsConfig,
  CustomAnalyticsTable,
  DatasetMeta,
  ExportPageItem,
  Facility,
  FilterState,
  HazardLayerId,
  HistoryData,
  RouteMode,
} from './types/medical';
import { computeWardCounts, describeFilterSummary, haversineMeters, matchesAllFilters } from './utils/filters';
import { buildShareableUrl, parseStateFromUrl } from './utils/urlSync';
import { exportGeoJson, exportMultiSheetExcel } from './utils/exportData';
import { getAxisLabel, getMetricLabel } from './utils/customAnalytics';
import { generatePdfReport } from './utils/exportPdf';
import { generatePowerPointDeck } from './utils/exportPptx';
import { computeRoute, SAKAI_HUB_ORIGINS, type RouteResult } from './utils/routing';
import type { SchoolDistrictGeoJson, WardsGeoJson } from './utils/mapRenderer';
import { Header } from './components/Header';
import { MapView } from './components/MapView';
import { FilterSidebar } from './components/FilterSidebar';
import { FacilityDetailCard } from './components/FacilityDetailCard';
import { RoutePanel, type RouteOrigin } from './components/RoutePanel';
import { ListView } from './components/ListView';
import { AnalyticsView } from './components/AnalyticsView';
import { ExportModal } from './components/ExportModal';
import { DataSourcesModal } from './components/DataSourcesModal';
import { FacilityCompareModal } from './components/FacilityCompareModal';
import { usePwaInstall } from './hooks/usePwaInstall';

const DEFAULT_FILTER: FilterState = {
  selectedWard: 'all',
  schoolDistrictType: 'elementary',
  selectedSchoolDistricts: [],
  categoryKeys: [],
  categoryMatchMode: 'AND',
  selectedTiers: [],
  selectedDeptGroups: [],
  deptMatchMode: 'OR',
  searchQuery: '',
  statusFilter: 'all',
  hoursFilters: [],
  selectedStandardId: null,
  boundsFilter: null,
  radiusFilter: null,
};

const EMPTY_META: DatasetMeta = {
  versionLabel: '読込中...',
  updatedAt: '',
  sourceNote: '',
};

export function App() {
  const initialUrlState = useMemo(() => parseStateFromUrl(), []);

  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [communityCare, setCommunityCare] = useState<CommunityCareFacility[]>([]);
  const [meta, setMeta] = useState<DatasetMeta>(EMPTY_META);
  const [wardsGeo, setWardsGeo] = useState<WardsGeoJson | null>(null);
  const [elementaryGeo, setElementaryGeo] = useState<SchoolDistrictGeoJson | null>(null);
  const [juniorHighGeo, setJuniorHighGeo] = useState<SchoolDistrictGeoJson | null>(null);
  const [standardsCatalog, setStandardsCatalog] = useState<string[]>([]);
  const [history, setHistory] = useState<HistoryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>(initialUrlState.tab || 'map');
  const [filter, setFilter] = useState<FilterState>({
    ...DEFAULT_FILTER,
    ...initialUrlState.filterPatch,
  });
  const [hazards, setHazards] = useState<HazardLayerId[]>(initialUrlState.hazards || []);
  const [hazardOpacity, setHazardOpacity] = useState<number>(0.85);
  const [hazardHighContrast, setHazardHighContrast] = useState<boolean>(true);
  const [wardColorFill, setWardColorFill] = useState<boolean>(initialUrlState.wardColorFill ?? true);
  const [communityLayers, setCommunityLayers] = useState<CommunityLayerId[]>([]);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [compareCodes, setCompareCodes] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);

  // Route Guidance State
  const [routeDest, setRouteDest] = useState<Facility | null>(null);
  const [routeOrigin, setRouteOrigin] = useState<RouteOrigin | null>({
    lat: SAKAI_HUB_ORIGINS[0].lat,
    lng: SAKAI_HUB_ORIGINS[0].lng,
    label: SAKAI_HUB_ORIGINS[0].name,
  });
  const [routeMode, setRouteMode] = useState<RouteMode>('car');
  const [routeResult, setRouteResult] = useState<RouteResult | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [pickingRouteOrigin, setPickingRouteOrigin] = useState(false);

  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [zoomTrigger, setZoomTrigger] = useState({ ward: initialUrlState.filterPatch.selectedWard || 'all', seq: 0 });
  const [flyTarget, setFlyTarget] = useState<{ lat: number; lng: number; seq: number } | null>(null);

  const [exportOpen, setExportOpen] = useState(false);
  const [exportPages, setExportPages] = useState<ExportPageItem[]>([]);
  const [sourcesOpen, setSourcesOpen] = useState(false);

  const [toast, setToast] = useState<string | null>(null);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  const { canInstall: canInstallApp, installApp } = usePwaInstall();
  const handleInstallApp = useCallback(async () => {
    const res = await installApp();
    if (res === 'accepted') {
      showToast('ホーム画面へアプリを追加しました');
    }
  }, [installApp, showToast]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3400);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Initial load of official GitHub-built datasets (read-only)
  useEffect(() => {
    let cancelled = false;
    async function boot() {
      try {
        const [facRes, wardRes, metaRes, stdRes, histRes, commRes, elGeoRes, jhGeoRes] = await Promise.all([
          fetch('./data/sakai_facilities.json'),
          fetch('./data/sakai_wards.geojson'),
          fetch('./data/metadata.json'),
          fetch('./data/standards_catalog.json').catch(() => null),
          fetch('./data/history.json').catch(() => null),
          fetch('./data/community_care.json').catch(() => null),
          fetch('./data/sakai_elementary_districts.geojson').catch(() => null),
          fetch('./data/sakai_junior_high_districts.geojson').catch(() => null),
        ]);
        if (!facRes.ok || !wardRes.ok || !metaRes.ok) {
          throw new Error('公式データファイルの読み込みに失敗しました');
        }
        const [facData, wardData, metaData] = (await Promise.all([
          facRes.json(),
          wardRes.json(),
          metaRes.json(),
        ])) as [Facility[], WardsGeoJson, DatasetMeta];

        const stdData = stdRes && stdRes.ok ? ((await stdRes.json()) as string[]) : [];
        const histData = histRes && histRes.ok ? ((await histRes.json()) as HistoryData) : null;
        const commData = commRes && commRes.ok ? ((await commRes.json()) as CommunityCareFacility[]) : [];
        const elGeoData = elGeoRes && elGeoRes.ok ? ((await elGeoRes.json()) as SchoolDistrictGeoJson) : null;
        const jhGeoData = jhGeoRes && jhGeoRes.ok ? ((await jhGeoRes.json()) as SchoolDistrictGeoJson) : null;

        if (cancelled) return;
        setFacilities(facData);
        setMeta(metaData);
        setWardsGeo(wardData);
        setElementaryGeo(elGeoData);
        setJuniorHighGeo(jhGeoData);
        setStandardsCatalog(Array.isArray(stdData) ? stdData : []);
        setHistory(histData);
        setCommunityCare(Array.isArray(commData) ? commData : []);
        setLoading(false);
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : String(err));
          setLoading(false);
        }
      }
    }
    boot();
    return () => {
      cancelled = true;
    };
  }, []);

  // Recompute route whenever destination, origin, or mode changes
  useEffect(() => {
    if (!routeDest || !routeOrigin) {
      setRouteResult(null);
      setRouteError(null);
      return;
    }
    let cancelled = false;
    setRouteLoading(true);
    setRouteError(null);
    computeRoute(routeOrigin, routeDest, routeMode)
      .then((res) => {
        if (!cancelled) setRouteResult(res);
      })
      .catch((err) => {
        if (!cancelled) setRouteError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setRouteLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [routeDest, routeOrigin, routeMode]);

  const filteredFacilities = useMemo(() => {
    const matched = facilities.filter((f) => matchesAllFilters(f, filter, standardsCatalog));
    if (filter.radiusFilter) {
      const { lat, lng } = filter.radiusFilter;
      return [...matched].sort(
        (a, b) => haversineMeters(lat, lng, a.lat, a.lng) - haversineMeters(lat, lng, b.lat, b.lng)
      );
    }
    return matched;
  }, [facilities, filter, standardsCatalog]);

  const wardCounts = useMemo(
    () => computeWardCounts(facilities, filter, standardsCatalog),
    [facilities, filter, standardsCatalog]
  );

  const selectedFacility = useMemo(
    () => (selectedCode ? facilities.find((f) => f.code === selectedCode) || null : null),
    [facilities, selectedCode]
  );

  const comparedFacilities = useMemo(
    () => compareCodes.map((c) => facilities.find((f) => f.code === c)).filter((x): x is Facility => Boolean(x)),
    [compareCodes, facilities]
  );

  const activeTotalCount = facilities.length;
  const hospCount = useMemo(() => facilities.filter((f) => f.type === '病院').length, [facilities]);
  const suspendedCount = useMemo(() => facilities.filter((f) => f.status === '休止').length, [facilities]);

  const patchFilter = useCallback((patch: Partial<FilterState>) => {
    setFilter((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleToggleHazard = useCallback((id: HazardLayerId) => {
    setHazards((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, []);

  const handleToggleCommunityLayer = useCallback((id: CommunityLayerId) => {
    setCommunityLayers((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, []);

  const handleToggleCompare = useCallback(
    (code: string) => {
      setCompareCodes((prev) => {
        if (prev.includes(code)) {
          showToast('比較リストから外しました');
          return prev.filter((c) => c !== code);
        }
        if (prev.length >= 4) {
          showToast('比較リストは最大4施設までです');
          return prev;
        }
        showToast(`比較リストに追加しました（${prev.length + 1}/4）`);
        return [...prev, code];
      });
    },
    [showToast]
  );

  const handleStartRoute = useCallback((facility: Facility) => {
    setSelectedCode(null);
    setRouteDest(facility);
    setPickingRouteOrigin(false);
    setActiveTab('map');
  }, []);

  const handleUseCurrentLocationForRoute = useCallback(() => {
    if (!navigator.geolocation) {
      showToast('このブラウザでは現在地取得に対応していません');
      return;
    }
    showToast('現在地を取得中...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setRouteOrigin({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          label: '現在地',
        });
        setPickingRouteOrigin(false);
        showToast('現在地を出発地に設定しました');
      },
      () => showToast('現在地を取得できませんでした'),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }, [showToast]);

  const handleShareUrl = useCallback(() => {
    const url = buildShareableUrl(filter, activeTab, hazards, wardColorFill);
    window.history.replaceState(null, '', url);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(url)
        .then(() => showToast('現在の表示・絞り込み条件の共有URLをコピーしました'))
        .catch(() => showToast('アドレスバーのURLを更新しました（コピーして共有できます）'));
    } else {
      showToast('アドレスバーのURLを更新しました（コピーして共有できます）');
    }
  }, [filter, activeTab, hazards, wardColorFill, showToast]);

  const handleSelectWard = useCallback((ward: string) => {
    setFilter((prev) => ({ ...prev, selectedWard: ward }));
    setZoomTrigger((prev) => ({ ward, seq: prev.seq + 1 }));
  }, []);

  const handleResetView = useCallback(() => {
    setFilter((prev) => ({ ...prev, selectedWard: 'all' }));
    setZoomTrigger((prev) => ({ ward: 'all', seq: prev.seq + 1 }));
  }, []);

  const handleResetFilters = useCallback(() => {
    setFilter(DEFAULT_FILTER);
    setZoomTrigger((prev) => ({ ward: 'all', seq: prev.seq + 1 }));
  }, []);

  const handleSelectFacility = useCallback(
    (code: string, fly = false) => {
      const f = facilities.find((x) => x.code === code);
      if (!f) return;
      setRouteDest(null);
      setSelectedCode(code);
      if (fly) {
        setFlyTarget((prev) => ({ lat: f.lat, lng: f.lng, seq: (prev?.seq || 0) + 1 }));
      }
    },
    [facilities]
  );

  const handleDownloadCsv = useCallback(
    (rows: Facility[]) => {
      const cols = [
        '医療機関コード',
        '行政区',
        '小学校区',
        '中学校区',
        '医療機関名',
        '区分',
        '状態',
        '総病床数',
        '病床内訳',
        '標榜診療科',
        '診療時間概要',
        '指定区分・機能',
        '高度急性期(機能報告)',
        '急性期(機能報告)',
        '回復期(機能報告)',
        '慢性期(機能報告)',
        '紹介率(%)',
        'DPC年間退院数',
        '洪水浸水想定',
        '津波浸水想定',
        '郵便番号',
        '所在地',
        '電話番号',
        '公式HP',
        '緯度',
        '経度',
      ];
      const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const lines = [cols.join(',')];
      for (const f of rows) {
        lines.push(
          [
            f.code,
            f.ward,
            f.elementary_district || '',
            f.junior_high_district || '',
            f.name,
            f.type,
            f.status,
            f.total_beds,
            f.beds,
            (f.departments || []).join('|'),
            f.hours_summary || '',
            (f.labels || []).join('|'),
            f.bed_func?.highly_acute ?? '',
            f.bed_func?.acute ?? '',
            f.bed_func?.recovery ?? '',
            f.bed_func?.chronic ?? '',
            f.outpatient?.referral_rate ?? '',
            f.dpc?.total ?? '',
            f.hazard?.flood ?? '',
            f.hazard?.tsunami ?? '',
            f.zip,
            f.address,
            f.tel,
            f.website || '',
            f.lat,
            f.lng,
          ]
            .map(esc)
            .join(',')
        );
      }
      const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sakai_medical_facilities_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast(`CSVファイル（${rows.length}件）を書き出しました`);
    },
    [showToast]
  );

  const handleDownloadExcel = useCallback(() => {
    exportMultiSheetExcel(filteredFacilities, facilities, meta, filter, history);
    showToast('分析用Excelブック（.xlsx・全5シート）を出力しました');
  }, [filteredFacilities, facilities, meta, filter, history, showToast]);

  const handleDownloadGeoJson = useCallback(
    (rows: Facility[]) => {
      exportGeoJson(rows, filter, standardsCatalog);
      showToast(`GIS用GeoJSON（${rows.length}施設）をダウンロードしました`);
    },
    [filter, standardsCatalog, showToast]
  );

  const handleAddCurrentMapPage = useCallback(() => {
    const desc = describeFilterSummary(filter, standardsCatalog);
    const item: ExportPageItem = {
      id: `map_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      kind: 'map',
      title: `マップ：${desc.slice(0, 28)}`,
      subtitle: desc,
      filterSnapshot: { ...filter },
      facilitiesSnapshot: filteredFacilities,
      filterDescSnapshot: desc,
      hazardsSnapshot: [...hazards],
      hazardOpacitySnapshot: hazardOpacity,
      hazardHighContrastSnapshot: hazardHighContrast,
      wardColorFillSnapshot: wardColorFill,
      basemapSnapshot: 'gsi_pale',
      showHospitalLabelsSnapshot: true,
    };
    setExportPages((prev) => {
      const next = [...prev, item];
      showToast(`「現在のマップ」を出力ページに追加しました（計 ${next.length}件）`);
      return next;
    });
  }, [filter, standardsCatalog, filteredFacilities, hazards, hazardOpacity, hazardHighContrast, wardColorFill, showToast]);

  const handleAddCurrentListPage = useCallback(
    (maxRows: number = 60) => {
      const desc = describeFilterSummary(filter, standardsCatalog);
      const item: ExportPageItem = {
        id: `list_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        kind: 'facility_list',
        title: `医療機関一覧（${filteredFacilities.length}件）`,
        subtitle: desc,
        filterSnapshot: { ...filter },
        facilitiesSnapshot: filteredFacilities,
        filterDescSnapshot: desc,
        maxListRows: maxRows,
      };
      setExportPages((prev) => {
        const next = [...prev, item];
        showToast(`「絞り込み一覧」を出力ページに追加しました（計 ${next.length}件）`);
        return next;
      });
    },
    [filter, standardsCatalog, filteredFacilities, showToast]
  );

  const handleAddCustomAnalyticsPage = useCallback(
    (config: CustomAnalyticsConfig, table: CustomAnalyticsTable) => {
      const rowL = getAxisLabel(table.rowAxis);
      const colL = getAxisLabel(table.colAxis);
      const metL = getMetricLabel(table.metric);
      const label = table.mode === 'single' ? `${rowL}別集計` : `${rowL}×${colL}`;
      const multiSuffix =
        table.isRowMulti || table.isColMulti ? `・延べ${table.grandCellSum.toLocaleString()}` : '';
      const item: ExportPageItem = {
        id: `ca_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        kind: 'custom_analytics',
        title: `${label}（${metL}）`,
        subtitle: `対象: ${table.scopeLabel}${table.filterSummary ? ` ｜ 絞込: ${table.filterSummary}` : ''}（実施設 ${table.grandUniqueCount}件${multiSuffix}）`,
        analyticsConfig: config,
        analyticsTable: table,
      };
      setExportPages((prev) => {
        const next = [...prev, item];
        showToast(`「${label}」を出力ページに追加しました（計 ${next.length}件）`);
        return next;
      });
    },
    [showToast]
  );

  const handleQuickExportCustomAnalytics = useCallback(
    async (format: 'pdf' | 'pptx', config: CustomAnalyticsConfig, table: CustomAnalyticsTable) => {
      if (!wardsGeo) return;
      const rowL = getAxisLabel(table.rowAxis);
      const colL = getAxisLabel(table.colAxis);
      const metL = getMetricLabel(table.metric);
      const label = table.mode === 'single' ? `${rowL}別集計` : `${rowL}×${colL}`;
      const multiSuffix =
        table.isRowMulti || table.isColMulti ? `・延べ${table.grandCellSum.toLocaleString()}` : '';
      const item: ExportPageItem = {
        id: `ca_q_${Date.now()}`,
        kind: 'custom_analytics',
        title: `${label}（${metL}）`,
        subtitle: `対象: ${table.scopeLabel}${table.filterSummary ? ` ｜ 絞込: ${table.filterSummary}` : ''}（実施設 ${table.grandUniqueCount}件${multiSuffix}）`,
        analyticsConfig: config,
        analyticsTable: table,
      };
      const opts = {
        title: item.title,
        subtitle: item.subtitle || '',
        author: '',
        orientation: 'landscape' as const,
        basemap: 'gsi_pale' as const,
        showHospitalLabels: true,
        includeCover: false,
        includeMap: false,
        includeWardSummary: false,
        includeDeptBreakdown: false,
        includeFacilityList: false,
        maxListRows: 60,
        elementaryGeo,
        juniorHighGeo,
        pages: [item],
      };
      try {
        if (format === 'pdf') {
          await generatePdfReport(filteredFacilities, facilities, wardsGeo, meta, filter, opts);
          showToast(`${label}をPDF出力しました`);
        } else {
          await generatePowerPointDeck(filteredFacilities, facilities, wardsGeo, meta, filter, opts);
          showToast(`${label}をPowerPoint出力しました`);
        }
      } catch (e) {
        showToast('出力エラー: ' + (e instanceof Error ? e.message : String(e)));
      }
    },
    [wardsGeo, elementaryGeo, juniorHighGeo, filteredFacilities, facilities, meta, filter, showToast]
  );

  if (loading) {
    return (
      <div className="h-dvh flex flex-col items-center justify-center bg-slate-50 gap-3">
        <div className="w-10 h-10 rounded-xl bg-blue-700 text-white flex items-center justify-center font-black text-lg animate-pulse">
          堺
        </div>
        <div className="text-sm font-bold text-slate-600">堺市 全医科医療機関データを読み込み中...</div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="h-dvh flex flex-col items-center justify-center bg-slate-50 p-6 text-center gap-3">
        <div className="text-base font-extrabold text-red-700">データの読み込みに失敗しました</div>
        <div className="text-xs text-slate-600">{loadError}</div>
      </div>
    );
  }

  return (
    <div className="h-dvh flex flex-col overflow-hidden bg-slate-50">
      <Header
        meta={meta}
        totalCount={activeTotalCount}
        hospCount={hospCount}
        clinicCount={activeTotalCount - hospCount}
        suspendedCount={suspendedCount}
        compareCount={compareCodes.length}
        activeTab={activeTab}
        canInstallApp={canInstallApp}
        exportPageCount={exportPages.length}
        onInstallApp={handleInstallApp}
        onTabChange={(t) => {
          setActiveTab(t);
          setMobileFilterOpen(false);
        }}
        onOpenExport={() => setExportOpen(true)}
        onOpenSources={() => setSourcesOpen(true)}
        onOpenCompare={() => setCompareOpen(true)}
        onShareUrl={handleShareUrl}
        onResetView={handleResetView}
      />

      {/* Main Content */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {activeTab === 'map' && (
          <>
            <FilterSidebar
              allFacilities={facilities}
              filteredFacilities={filteredFacilities}
              schoolDistricts={meta.schoolDistricts}
              filter={filter}
              wardCounts={wardCounts}
              standardsCatalog={standardsCatalog}
              selectedCode={selectedCode}
              mobileOpen={mobileFilterOpen}
              collapsed={sidebarCollapsed}
              onCloseMobile={() => setMobileFilterOpen(false)}
              onChangeFilter={patchFilter}
              onSelectWard={handleSelectWard}
              onResetFilters={handleResetFilters}
              onSelectFacility={(code) => handleSelectFacility(code, true)}
            />
            <MapView
              facilities={filteredFacilities}
              allFacilities={facilities}
              schoolDistricts={meta.schoolDistricts}
              elementaryGeo={elementaryGeo}
              juniorHighGeo={juniorHighGeo}
              communityCare={communityCare}
              wardsGeo={wardsGeo}
              filter={filter}
              wardCounts={wardCounts}
              selectedCode={selectedCode}
              zoomTrigger={zoomTrigger}
              flyTarget={flyTarget}
              hazards={hazards}
              hazardOpacity={hazardOpacity}
              hazardHighContrast={hazardHighContrast}
              wardColorFill={wardColorFill}
              communityLayers={communityLayers}
              sidebarCollapsed={sidebarCollapsed}
              routeOrigin={routeOrigin}
              routeDest={routeDest}
              routeMode={routeMode}
              routeResult={routeResult}
              pickingRouteOrigin={pickingRouteOrigin}
              onPickRouteOrigin={(lat, lng) => {
                setRouteOrigin({ lat, lng, label: `指定地点 (${lat.toFixed(4)}, ${lng.toFixed(4)})` });
                setPickingRouteOrigin(false);
                showToast('クリックした地点を出発地に設定しました');
              }}
              onToggleHazard={handleToggleHazard}
              onChangeHazardOpacity={setHazardOpacity}
              onToggleHazardContrast={() => setHazardHighContrast((v) => !v)}
              onToggleWardColorFill={() => setWardColorFill((v) => !v)}
              onToggleCommunityLayer={handleToggleCommunityLayer}
              onToggleSidebar={() => setSidebarCollapsed((v) => !v)}
              onSelectWard={handleSelectWard}
              onSelectFacility={(code) => handleSelectFacility(code, false)}
              onChangeFilter={patchFilter}
              onResetFilters={handleResetFilters}
              onOpenMobileFilter={() => {
                setSelectedCode(null);
                setMobileFilterOpen(true);
              }}
              onToast={showToast}
            />
            {routeDest ? (
              <RoutePanel
                destination={routeDest}
                origin={routeOrigin}
                mode={routeMode}
                routeResult={routeResult}
                loading={routeLoading}
                error={routeError}
                pickingOrigin={pickingRouteOrigin}
                onChangeMode={setRouteMode}
                onSetOrigin={(o) => {
                  setRouteOrigin(o);
                  setPickingRouteOrigin(false);
                }}
                onTogglePickOrigin={() => setPickingRouteOrigin((v) => !v)}
                onUseCurrentLocation={handleUseCurrentLocationForRoute}
                onClose={() => {
                  setRouteDest(null);
                  setPickingRouteOrigin(false);
                }}
              />
            ) : (
              <FacilityDetailCard
                facility={selectedFacility}
                standardsCatalog={standardsCatalog}
                isCompared={selectedFacility ? compareCodes.includes(selectedFacility.code) : false}
                onClose={() => setSelectedCode(null)}
                onStartRoute={handleStartRoute}
                onToggleCompare={handleToggleCompare}
                onJumpCategory={(catKey) => {
                  setSelectedCode(null);
                  patchFilter({ categoryKeys: catKey && catKey !== 'all' ? [catKey] : [] });
                  setActiveTab('list');
                }}
                onSearchDepartment={(deptName) => {
                  setSelectedCode(null);
                  patchFilter({ searchQuery: deptName, selectedDeptGroups: [] });
                  showToast(`診療科「${deptName}」で絞り込みました`);
                }}
                onFilterSchoolDistrict={(sdType, districtName) => {
                  setSelectedCode(null);
                  patchFilter({
                    schoolDistrictType: sdType,
                    selectedSchoolDistricts: [districtName],
                  });
                  showToast(`${districtName}区で絞り込みました`);
                }}
              />
            )}
          </>
        )}

        {activeTab === 'list' && (
          <ListView
            facilities={filteredFacilities}
            allFacilities={facilities}
            schoolDistricts={meta.schoolDistricts}
            filter={filter}
            wardCounts={wardCounts}
            compareCodes={compareCodes}
            onChangeFilter={patchFilter}
            onSelectWard={handleSelectWard}
            onGotoMapFacility={(code) => {
              setActiveTab('map');
              window.setTimeout(() => handleSelectFacility(code, true), 120);
            }}
            onGotoMapWithFilter={() => setActiveTab('map')}
            onToggleCompare={handleToggleCompare}
            onOpenExport={() => setExportOpen(true)}
            onDownloadCsv={handleDownloadCsv}
            onDownloadExcel={handleDownloadExcel}
            onDownloadGeoJson={handleDownloadGeoJson}
          />
        )}

        {activeTab === 'analytics' && (
          <AnalyticsView
            allFacilities={facilities}
            filteredFacilities={filteredFacilities}
            meta={meta}
            filter={filter}
            history={history}
            onJumpDept={(deptKey) => {
              patchFilter({ selectedDeptGroups: [deptKey], categoryKeys: [], searchQuery: '' });
              setActiveTab('map');
            }}
            onJumpWard={(ward) => {
              handleSelectWard(ward);
              setActiveTab('map');
            }}
            onJumpWardDept={(ward, deptKey) => {
              setFilter((prev) => ({
                ...prev,
                selectedWard: ward,
                selectedDeptGroups: [deptKey],
                categoryKeys: [],
                searchQuery: '',
              }));
              setZoomTrigger((prev) => ({ ward, seq: prev.seq + 1 }));
              setActiveTab('map');
            }}
            onJumpFacility={(code) => {
              setActiveTab('map');
              window.setTimeout(() => handleSelectFacility(code, true), 120);
            }}
            onOpenExport={() => setExportOpen(true)}
            onAddCustomAnalyticsPage={handleAddCustomAnalyticsPage}
            onQuickExportCustomAnalytics={handleQuickExportCustomAnalytics}
            onToast={showToast}
          />
        )}
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        className="no-print lg:hidden h-14 bg-white border-t border-slate-200 grid grid-cols-5 shrink-0 z-40"
        style={{ paddingBottom: 'var(--safe-bottom)' }}
        aria-label="モバイルメニュー"
      >
        <button
          type="button"
          onClick={() => {
            setActiveTab('map');
            setMobileFilterOpen(false);
          }}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold cursor-pointer ${
            activeTab === 'map' && !mobileFilterOpen ? 'text-blue-700' : 'text-slate-500'
          }`}
        >
          <MapIcon className="w-4 h-4" />
          <span>マップ</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('map');
            setSelectedCode(null);
            setMobileFilterOpen((v) => !v);
          }}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold cursor-pointer ${
            mobileFilterOpen ? 'text-blue-700' : 'text-slate-500'
          }`}
        >
          <Search className="w-4 h-4" />
          <span>診療科・絞込</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('list');
            setMobileFilterOpen(false);
          }}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold cursor-pointer ${
            activeTab === 'list' ? 'text-blue-700' : 'text-slate-500'
          }`}
        >
          <List className="w-4 h-4" />
          <span>一覧</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('analytics');
            setMobileFilterOpen(false);
          }}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold cursor-pointer ${
            activeTab === 'analytics' ? 'text-blue-700' : 'text-slate-500'
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          <span>集計</span>
        </button>
        <button
          type="button"
          onClick={() => setExportOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold text-indigo-600 cursor-pointer"
        >
          <FileDown className="w-4 h-4" />
          <span>出力</span>
        </button>
      </nav>

      {/* Modals */}
      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        filteredFacilities={filteredFacilities}
        allFacilities={facilities}
        wardsGeo={wardsGeo}
        elementaryGeo={elementaryGeo}
        juniorHighGeo={juniorHighGeo}
        meta={meta}
        filter={filter}
        hazards={hazards}
        hazardOpacity={hazardOpacity}
        hazardHighContrast={hazardHighContrast}
        wardColorFill={wardColorFill}
        history={history}
        standardsCatalog={standardsCatalog}
        exportPages={exportPages}
        onUpdatePages={setExportPages}
        onAddMapPage={handleAddCurrentMapPage}
        onAddListPage={handleAddCurrentListPage}
        onToast={showToast}
      />

      <DataSourcesModal open={sourcesOpen} meta={meta} onClose={() => setSourcesOpen(false)} />

      <FacilityCompareModal
        open={compareOpen}
        facilities={comparedFacilities}
        onRemove={(code) => setCompareCodes((prev) => prev.filter((c) => c !== code))}
        onClear={() => setCompareCodes([])}
        onClose={() => setCompareOpen(false)}
        onToast={showToast}
      />

      {/* Toast Notification */}
      {toast && (
        <div className="no-print fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-[70] bg-slate-900 text-white px-4 py-2.5 rounded-full text-xs font-bold shadow-xl max-w-[90vw] truncate">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
