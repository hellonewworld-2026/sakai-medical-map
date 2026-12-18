import { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, FileDown, List, Map as MapIcon, Search } from 'lucide-react';
import type {
  ActiveTab,
  ChoroplethMode,
  DatasetMeta,
  Facility,
  FilterState,
  HazardLayerId,
  HistoryData,
} from './types/medical';
import { WARD_ORDER } from './constants/categories';
import { computeWardCounts, haversineMeters, matchesAllFilters } from './utils/filters';
import { buildShareableUrl, parseStateFromUrl } from './utils/urlSync';
import { exportGeoJson, exportMultiSheetExcel } from './utils/exportData';
import type { WardsGeoJson } from './utils/mapRenderer';
import { Header } from './components/Header';
import { MapView } from './components/MapView';
import { FilterSidebar } from './components/FilterSidebar';
import { FacilityDetailCard } from './components/FacilityDetailCard';
import { ListView } from './components/ListView';
import { AnalyticsView } from './components/AnalyticsView';
import { ExportModal } from './components/ExportModal';
import { DataUpdateModal } from './components/DataUpdateModal';

const STORAGE_KEY_FACILITIES = 'sakai_med_map_v2_facilities';
const STORAGE_KEY_META = 'sakai_med_map_v2_meta';

const DEFAULT_FILTER: FilterState = {
  selectedWard: 'all',
  categoryKey: 'all',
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

  const [officialFacilities, setOfficialFacilities] = useState<Facility[]>([]);
  const [officialMeta, setOfficialMeta] = useState<DatasetMeta>(EMPTY_META);
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [meta, setMeta] = useState<DatasetMeta>(EMPTY_META);
  const [wardsGeo, setWardsGeo] = useState<WardsGeoJson | null>(null);
  const [standardsCatalog, setStandardsCatalog] = useState<string[]>([]);
  const [history, setHistory] = useState<HistoryData | null>(null);
  const [isCustomData, setIsCustomData] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>(initialUrlState.tab || 'map');
  const [filter, setFilter] = useState<FilterState>({
    ...DEFAULT_FILTER,
    ...initialUrlState.filterPatch,
  });
  const [hazards, setHazards] = useState<HazardLayerId[]>(initialUrlState.hazards || []);
  const [choroplethMode, setChoroplethMode] = useState<ChoroplethMode>(initialUrlState.choropleth || 'none');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [zoomTrigger, setZoomTrigger] = useState({ ward: initialUrlState.filterPatch.selectedWard || 'all', seq: 0 });
  const [flyTarget, setFlyTarget] = useState<{ lat: number; lng: number; seq: number } | null>(null);

  const [exportOpen, setExportOpen] = useState(false);
  const [updateModal, setUpdateModal] = useState<{
    open: boolean;
    tab: 'kinki' | 'single' | 'bulk' | 'github';
    editCode: string | null;
  }>({ open: false, tab: 'kinki', editCode: null });

  const [toast, setToast] = useState<string | null>(null);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3400);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Initial load of official dataset + standards catalog + monthly history
  useEffect(() => {
    let cancelled = false;
    async function boot() {
      try {
        const [facRes, wardRes, metaRes, stdRes, histRes] = await Promise.all([
          fetch('./data/sakai_facilities.json'),
          fetch('./data/sakai_wards.geojson'),
          fetch('./data/metadata.json'),
          fetch('./data/standards_catalog.json').catch(() => null),
          fetch('./data/history.json').catch(() => null),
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

        if (cancelled) return;
        setOfficialFacilities(facData);
        setOfficialMeta(metaData);
        setWardsGeo(wardData);
        setStandardsCatalog(Array.isArray(stdData) ? stdData : []);
        setHistory(histData);

        // Check URL param override first
        const params = new URLSearchParams(window.location.search);
        const paramUrl = params.get('data_url');
        if (paramUrl) {
          try {
            const r = await fetch(paramUrl, { cache: 'no-store' });
            const json = await r.json();
            const list = Array.isArray(json) ? json : json.facilities;
            if (Array.isArray(list) && list.length > 0) {
              setFacilities(list);
              setMeta(json.meta ? { ...metaData, ...json.meta } : metaData);
              setIsCustomData(true);
              setLoading(false);
              showToast(`外部URLから${list.length}件を同期しました`);
              return;
            }
          } catch {
            // Fall through to local/official data
          }
        }

        // Check localStorage custom edits
        try {
          const savedFac = localStorage.getItem(STORAGE_KEY_FACILITIES);
          const savedMeta = localStorage.getItem(STORAGE_KEY_META);
          if (savedFac) {
            const parsed = JSON.parse(savedFac);
            if (Array.isArray(parsed) && parsed.length > 0) {
              setFacilities(parsed);
              setMeta(savedMeta ? { ...metaData, ...JSON.parse(savedMeta) } : metaData);
              setIsCustomData(true);
              setLoading(false);
              return;
            }
          }
        } catch {
          // Ignore corrupted localStorage
        }

        setFacilities(facData);
        setMeta(metaData);
        setIsCustomData(false);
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
  }, [showToast]);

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

  // Choropleth ward values (either raw filtered counts or per-100k population)
  const wardChoroplethValues = useMemo(() => {
    const map: Record<string, number> = {};
    const wardPop = meta.population?.wards || {};
    for (const w of WARD_ORDER) {
      const cnt = wardCounts[w] ?? 0;
      if (choroplethMode === 'per100k') {
        const pop = wardPop[w]?.total || 0;
        map[w] = pop > 0 ? Number(((cnt / pop) * 100000).toFixed(1)) : 0;
      } else {
        map[w] = cnt;
      }
    }
    return map;
  }, [wardCounts, choroplethMode, meta.population]);

  const choroplethProp = useMemo(
    () => ({ mode: choroplethMode, wardValues: wardChoroplethValues }),
    [choroplethMode, wardChoroplethValues]
  );

  const selectedFacility = useMemo(
    () => (selectedCode ? facilities.find((f) => f.code === selectedCode) || null : null),
    [facilities, selectedCode]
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

  const handleShareUrl = useCallback(() => {
    const url = buildShareableUrl(filter, activeTab, hazards, choroplethMode);
    window.history.replaceState(null, '', url);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(url)
        .then(() => showToast('現在の表示・絞り込み条件の共有URLをコピーしました'))
        .catch(() => showToast('アドレスバーのURLを更新しました（コピーして共有できます）'));
    } else {
      showToast('アドレスバーのURLを更新しました（コピーして共有できます）');
    }
  }, [filter, activeTab, hazards, choroplethMode, showToast]);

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
      setSelectedCode(code);
      if (fly) {
        setFlyTarget((prev) => ({ lat: f.lat, lng: f.lng, seq: (prev?.seq || 0) + 1 }));
      }
    },
    [facilities]
  );

  const handleSaveFacilities = useCallback(
    (next: Facility[], nextMetaPatch?: Partial<DatasetMeta>, toastMsg?: string) => {
      const mergedMeta: DatasetMeta = { ...meta, ...(nextMetaPatch || {}) };
      setFacilities(next);
      setMeta(mergedMeta);
      setIsCustomData(true);
      try {
        localStorage.setItem(STORAGE_KEY_FACILITIES, JSON.stringify(next));
        localStorage.setItem(STORAGE_KEY_META, JSON.stringify(mergedMeta));
      } catch {
        // localStorage quota exceeded fallback
      }
      if (toastMsg) showToast(toastMsg);
    },
    [meta, showToast]
  );

  const handleResetToOfficial = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY_FACILITIES);
    localStorage.removeItem(STORAGE_KEY_META);
    setFacilities(officialFacilities);
    setMeta(officialMeta);
    setIsCustomData(false);
    setSelectedCode(null);
    showToast('GitHub上の最新公式データへ戻しました');
  }, [officialFacilities, officialMeta, showToast]);

  const handleDownloadCsv = useCallback(
    (rows: Facility[]) => {
      const cols = [
        '医療機関コード',
        '行政区',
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
        isCustomData={isCustomData}
        totalCount={activeTotalCount}
        hospCount={hospCount}
        clinicCount={activeTotalCount - hospCount}
        suspendedCount={suspendedCount}
        activeTab={activeTab}
        onTabChange={(t) => {
          setActiveTab(t);
          setMobileFilterOpen(false);
        }}
        onOpenExport={() => setExportOpen(true)}
        onOpenUpdate={() => setUpdateModal({ open: true, tab: 'kinki', editCode: null })}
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
              wardsGeo={wardsGeo}
              filter={filter}
              wardCounts={wardCounts}
              selectedCode={selectedCode}
              zoomTrigger={zoomTrigger}
              flyTarget={flyTarget}
              hazards={hazards}
              choroplethMode={choroplethMode}
              wardChoroplethValues={wardChoroplethValues}
              sidebarCollapsed={sidebarCollapsed}
              onToggleHazard={handleToggleHazard}
              onChangeChoroplethMode={setChoroplethMode}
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
            <FacilityDetailCard
              facility={selectedFacility}
              standardsCatalog={standardsCatalog}
              onClose={() => setSelectedCode(null)}
              onEdit={(code) => setUpdateModal({ open: true, tab: 'single', editCode: code })}
              onJumpCategory={(catKey) => {
                setSelectedCode(null);
                patchFilter({ categoryKey: catKey });
                setActiveTab('list');
              }}
              onSearchDepartment={(deptName) => {
                setSelectedCode(null);
                patchFilter({ searchQuery: deptName, selectedDeptGroups: [] });
                showToast(`診療科「${deptName}」で絞り込みました`);
              }}
            />
          </>
        )}

        {activeTab === 'list' && (
          <ListView
            facilities={filteredFacilities}
            allFacilities={facilities}
            filter={filter}
            wardCounts={wardCounts}
            onChangeFilter={patchFilter}
            onSelectWard={handleSelectWard}
            onGotoMapFacility={(code) => {
              setActiveTab('map');
              window.setTimeout(() => handleSelectFacility(code, true), 120);
            }}
            onGotoMapWithFilter={() => setActiveTab('map')}
            onEditFacility={(code) => setUpdateModal({ open: true, tab: 'single', editCode: code })}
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
              patchFilter({ selectedDeptGroups: [deptKey], categoryKey: 'all', searchQuery: '' });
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
                categoryKey: 'all',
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
        meta={meta}
        filter={filter}
        hazards={hazards}
        choropleth={choroplethProp}
        history={history}
        standardsCatalog={standardsCatalog}
        onToast={showToast}
      />

      <DataUpdateModal
        open={updateModal.open}
        initialTab={updateModal.tab}
        initialEditCode={updateModal.editCode}
        facilities={facilities}
        meta={meta}
        isCustomData={isCustomData}
        onClose={() => setUpdateModal((prev) => ({ ...prev, open: false }))}
        onSaveFacilities={handleSaveFacilities}
        onResetToOfficial={handleResetToOfficial}
        onDownloadCsv={handleDownloadCsv}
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
