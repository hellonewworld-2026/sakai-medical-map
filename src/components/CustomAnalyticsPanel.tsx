import { useMemo, useState } from 'react';
import {
  ArrowDownWideNarrow,
  ArrowLeftRight,
  ArrowUpDown,
  ArrowUpNarrowWide,
  BarChart3,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  FileDown,
  Filter,
  Info,
  LayoutGrid,
  PlusCircle,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Table as TableIcon,
  X,
} from 'lucide-react';
import type {
  AnalyticsAxisKey,
  AnalyticsChartType,
  AnalyticsMetricKey,
  AnalyticsScope,
  AnalyticsSortOrder,
  CustomAnalyticsConfig,
  CustomAnalyticsFilters,
  CustomAnalyticsTable,
  DatasetMeta,
  Facility,
} from '../types/medical';
import { DEPT_GROUPS, TIER_STYLE_MAP, WARD_ORDER } from '../constants/categories';
import { HOURS_FILTER_OPTIONS } from '../utils/filters';
import {
  ANALYTICS_AXIS_OPTIONS,
  ANALYTICS_METRIC_OPTIONS,
  BED_FUNC_BUCKETS,
  buildCustomAnalyticsTable,
  countActiveCustomFilters,
  CUSTOM_ANALYTICS_PRESETS,
  DEFAULT_CUSTOM_FILTERS,
  exportCustomAnalyticsCsv,
  FEATURE_TAG_BUCKETS,
  getAxisItemsForPicker,
  getAxisLabel,
  getMetricLabel,
  HAZARD_BUCKETS,
  TIER_ORDER,
} from '../utils/customAnalytics';
import { CustomAnalyticsChart } from './CustomAnalyticsChart';

interface CustomAnalyticsPanelProps {
  allFacilities: Facility[];
  filteredFacilities: Facility[];
  meta: DatasetMeta;
  onJumpWard: (ward: string) => void;
  onJumpDept: (deptKey: string) => void;
  onAddCustomAnalyticsPage?: (config: CustomAnalyticsConfig, table: CustomAnalyticsTable) => void;
  onQuickExportCustomAnalytics?: (format: 'pdf' | 'pptx', config: CustomAnalyticsConfig, table: CustomAnalyticsTable) => void;
  onToast: (msg: string) => void;
}

type FilterCategoryTab =
  | 'deptGroups'
  | 'wards'
  | 'elementaryDistricts'
  | 'juniorHighDistricts'
  | 'types'
  | 'tiers'
  | 'categoryTags'
  | 'hoursFlags'
  | 'hazards'
  | 'bedFuncs';

const INITIAL_CONFIG: CustomAnalyticsConfig = {
  mode: 'crosstab',
  scope: 'filtered',
  rowAxis: 'ward',
  colAxis: 'dept_group',
  metric: 'count',
  rowLimit: 0,
  sortByTotal: false,
  sortOrder: 'default',
  sortColumnKey: null,
  selectedRowKeys: [],
  selectedColKeys: ['naika', 'shonika', 'seikei', 'hifuka', 'ganka', 'jibika', 'seishin'],
  filters: { ...DEFAULT_CUSTOM_FILTERS },
  chartType: 'grouped',
};

export function CustomAnalyticsPanel({
  allFacilities,
  filteredFacilities,
  meta,
  onJumpWard,
  onJumpDept,
  onAddCustomAnalyticsPage,
  onQuickExportCustomAnalytics,
  onToast,
}: CustomAnalyticsPanelProps) {
  const [viewMode, setViewMode] = useState<'both' | 'table' | 'chart'>('both');
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [activeFilterTab, setActiveFilterTab] = useState<FilterCategoryTab>('deptGroups');
  const [schoolSearch, setSchoolSearch] = useState('');
  const [openAxisPicker, setOpenAxisPicker] = useState<null | 'row' | 'col'>(null);
  const [axisPickerSearch, setAxisPickerSearch] = useState('');

  const [config, setConfig] = useState<CustomAnalyticsConfig>(() => ({
    ...INITIAL_CONFIG,
    filters: { ...DEFAULT_CUSTOM_FILTERS },
  }));

  const currentSortOrder: AnalyticsSortOrder = config.sortOrder ?? (config.sortByTotal ? 'desc' : 'default');
  const currentSortCol = config.sortColumnKey ?? null;

  const setSortOrder = (order: AnalyticsSortOrder) => {
    setConfig((prev) => ({
      ...prev,
      sortByTotal: order === 'desc',
      sortOrder: order,
      sortColumnKey: order === 'default' ? null : prev.sortColumnKey ?? null,
    }));
  };

  const handleColumnHeaderSort = (colKey: string | null) => {
    setConfig((prev) => {
      const prevOrder: AnalyticsSortOrder = prev.sortOrder ?? (prev.sortByTotal ? 'desc' : 'default');
      const prevCol = prev.sortColumnKey ?? null;
      if (prevCol === colKey && prevOrder === 'desc') {
        return { ...prev, sortOrder: 'asc', sortByTotal: false, sortColumnKey: colKey };
      }
      if (prevCol === colKey && prevOrder === 'asc') {
        return { ...prev, sortOrder: 'default', sortByTotal: false, sortColumnKey: null };
      }
      return { ...prev, sortOrder: 'desc', sortByTotal: true, sortColumnKey: colKey };
    });
  };

  const resetSort = () => {
    setConfig((prev) => ({
      ...prev,
      sortOrder: 'default',
      sortByTotal: false,
      sortColumnKey: null,
    }));
  };

  const handleFullReset = () => {
    setOpenAxisPicker(null);
    setFilterDrawerOpen(false);
    setSchoolSearch('');
    setAxisPickerSearch('');
    setConfig({
      ...INITIAL_CONFIG,
      filters: { ...DEFAULT_CUSTOM_FILTERS },
    });
    onToast('自由集計の条件・並べ替えを初期状態にリセットしました');
  };

  const activeOnlyCount = useMemo(
    () => allFacilities.filter((f) => f.status !== '休止').length,
    [allFacilities]
  );

  const scopeFacilities = useMemo(() => {
    if (config.scope === 'filtered') return filteredFacilities;
    if (config.scope === 'active_all') return allFacilities.filter((f) => f.status !== '休止');
    return allFacilities;
  }, [config.scope, filteredFacilities, allFacilities]);

  const customTable = useMemo(() => {
    const scopeLabel =
      config.scope === 'filtered'
        ? `現在の絞込条件（${filteredFacilities.length}件）`
        : config.scope === 'active_all'
          ? `全施設・現存のみ（${activeOnlyCount}件）`
          : `全施設・休止含む（${allFacilities.length}件）`;
    return buildCustomAnalyticsTable(scopeFacilities, meta, config, scopeLabel);
  }, [scopeFacilities, meta, config, filteredFacilities.length, activeOnlyCount, allFacilities.length]);

  const rowPickerItems = useMemo(
    () => getAxisItemsForPicker(config.rowAxis, scopeFacilities),
    [config.rowAxis, scopeFacilities]
  );

  const colPickerItems = useMemo(
    () => (config.mode === 'crosstab' ? getAxisItemsForPicker(config.colAxis, scopeFacilities) : []),
    [config.mode, config.colAxis, scopeFacilities]
  );

  const elementaryList = useMemo(() => {
    const counts = meta.schoolDistricts?.elementaryCounts || {};
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ja'))
      .map(([name, count]) => ({ key: name, label: `${name}区`, count }));
  }, [meta.schoolDistricts]);

  const juniorHighList = useMemo(() => {
    const counts = meta.schoolDistricts?.juniorHighCounts || {};
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ja'))
      .map(([name, count]) => ({ key: name, label: `${name}区`, count }));
  }, [meta.schoolDistricts]);

  const activeFilterCount = countActiveCustomFilters(config.filters);

  const toggleFilterVal = <K extends Exclude<keyof CustomAnalyticsFilters, 'deptMatchMode'>>(
    key: K,
    val: string
  ) => {
    setConfig((prev) => {
      const cur = prev.filters[key];
      const next = cur.includes(val) ? cur.filter((x) => x !== val) : [...cur, val];
      return { ...prev, filters: { ...prev.filters, [key]: next } };
    });
  };

  const clearAllFilters = () => {
    setConfig((prev) => ({ ...prev, filters: { ...DEFAULT_CUSTOM_FILTERS } }));
  };

  const toggleAxisItem = (side: 'row' | 'col', key: string) => {
    setConfig((prev) => {
      const field = side === 'row' ? 'selectedRowKeys' : 'selectedColKeys';
      const cur = prev[field];
      const next = cur.includes(key) ? cur.filter((x) => x !== key) : [...cur, key];
      return { ...prev, [field]: next };
    });
  };

  const handleModeChange = (mode: 'single' | 'crosstab') => {
    setOpenAxisPicker(null);
    setConfig((prev) => ({
      ...prev,
      mode,
      colAxis: mode === 'single' ? 'none' : prev.colAxis === 'none' ? 'type' : prev.colAxis,
      sortColumnKey: null,
      chartType: mode === 'single' ? 'bar' : prev.chartType === 'bar' || prev.chartType === 'donut' ? 'stacked' : prev.chartType,
      metric: mode === 'single' && (prev.metric === 'row_pct' || prev.metric === 'col_pct') ? 'count' : prev.metric,
    }));
  };

  const handleRowAxisChange = (axis: AnalyticsAxisKey) => {
    setOpenAxisPicker(null);
    const preferDesc = axis === 'elementary_district' || axis === 'junior_high_district' || axis === 'dept_group';
    setConfig((prev) => ({
      ...prev,
      rowAxis: axis,
      selectedRowKeys: [],
      sortByTotal: preferDesc,
      sortOrder: preferDesc ? 'desc' : 'default',
      sortColumnKey: null,
      rowLimit: axis === 'elementary_district' || axis === 'junior_high_district' ? 20 : 0,
    }));
  };

  const handleColAxisChange = (axis: AnalyticsAxisKey) => {
    setOpenAxisPicker(null);
    setConfig((prev) => ({
      ...prev,
      colAxis: axis,
      selectedColKeys: [],
      sortColumnKey: null,
    }));
  };

  const formatCell = (val: number) => {
    if (customTable.metric === 'row_pct' || customTable.metric === 'col_pct') return `${val}%`;
    return val.toLocaleString();
  };

  const handleJumpRow = (rowKey: string) => {
    if (customTable.rowAxis === 'ward') onJumpWard(rowKey);
    else if (customTable.rowAxis === 'dept_group' && rowKey !== 'none_dept') onJumpDept(rowKey);
  };

  const filterTabs: { id: FilterCategoryTab; label: string; count: number }[] = [
    { id: 'deptGroups', label: '診療科', count: config.filters.deptGroups.length },
    { id: 'wards', label: '行政区', count: config.filters.wards.length },
    { id: 'elementaryDistricts', label: '小学校区', count: config.filters.elementaryDistricts.length },
    { id: 'juniorHighDistricts', label: '中学校区', count: config.filters.juniorHighDistricts.length },
    { id: 'types', label: '施設種別', count: config.filters.types.length },
    { id: 'tiers', label: '機能区分', count: config.filters.tiers.length },
    { id: 'categoryTags', label: '医療機能タグ', count: config.filters.categoryTags.length },
    { id: 'hoursFlags', label: '診療時間・オンライン', count: config.filters.hoursFlags.length },
    { id: 'hazards', label: 'ハザード', count: config.filters.hazards.length },
    { id: 'bedFuncs', label: '病床機能', count: config.filters.bedFuncs.length },
  ];

  const availableMetrics =
    config.mode === 'single'
      ? ANALYTICS_METRIC_OPTIONS.filter((m) => m.key !== 'row_pct' && m.key !== 'col_pct')
      : ANALYTICS_METRIC_OPTIONS;

  return (
    <div className="space-y-4">
      {/* Control Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 lg:p-5 shadow-2xs space-y-4">
        {/* Header + Export Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm lg:text-base font-extrabold text-slate-900 flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-blue-600" />
              自由集計・カスタム分析ビルダー
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              1軸ランキング／2軸クロス集計を切替でき、診療科・校区・機能など全分類での絞込・項目ピックアップと多彩なグラフ表示に対応します。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleFullReset}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 text-xs font-bold cursor-pointer"
              title="軸・絞込・並べ替えを初期状態に戻す"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              条件リセット
            </button>
            <button
              type="button"
              onClick={() => {
                exportCustomAnalyticsCsv(customTable);
                onToast('自由集計のCSVを出力しました');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              CSV出力
            </button>
            {onAddCustomAnalyticsPage && (
              <button
                type="button"
                onClick={() => onAddCustomAnalyticsPage(config, customTable)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-extrabold cursor-pointer"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                出力ページに追加
              </button>
            )}
            {onQuickExportCustomAnalytics && (
              <>
                <button
                  type="button"
                  onClick={() => onQuickExportCustomAnalytics('pdf', config, customTable)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  この集計だけPDF
                </button>
                <button
                  type="button"
                  onClick={() => onQuickExportCustomAnalytics('pptx', config, customTable)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  PPTX
                </button>
              </>
            )}
          </div>
        </div>

        {/* One-Click Presets */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
          <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-indigo-700 mr-1">
            <Sparkles className="w-3.5 h-3.5" />
            おすすめ分析:
          </span>
          {CUSTOM_ANALYTICS_PRESETS.map((pr) => (
            <button
              key={pr.id}
              type="button"
              onClick={() => {
                setOpenAxisPicker(null);
                setConfig((prev) => ({ ...prev, ...pr.patch }));
              }}
              title={pr.desc}
              className="px-2.5 py-1 rounded-lg bg-indigo-50/70 hover:bg-indigo-100 text-indigo-900 border border-indigo-200/70 text-[11px] font-bold transition cursor-pointer"
            >
              {pr.label}
            </button>
          ))}
        </div>

        {/* Mode + Scope + Filter Drawer Toggle */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-2 border-t border-slate-100 items-end">
          <div className="lg:col-span-4">
            <label className="block text-[11px] font-bold text-slate-600 mb-1">① 分析モード</label>
            <div className="grid grid-cols-2 rounded-xl border border-slate-200 bg-slate-50 p-0.5 gap-0.5">
              <button
                type="button"
                onClick={() => handleModeChange('single')}
                className={`py-2 px-2.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                  config.mode === 'single'
                    ? 'bg-blue-700 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-white'
                }`}
              >
                1軸集計（内訳・順位）
              </button>
              <button
                type="button"
                onClick={() => handleModeChange('crosstab')}
                className={`py-2 px-2.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                  config.mode === 'crosstab'
                    ? 'bg-blue-700 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-white'
                }`}
              >
                2軸クロス（縦 × 横）
              </button>
            </div>
          </div>

          <div className="lg:col-span-4">
            <label className="block text-[11px] font-bold text-slate-600 mb-1">② 母集団（ベースデータ）</label>
            <div className="flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 gap-0.5">
              {(
                [
                  { id: 'filtered', label: `マップ絞込 (${filteredFacilities.length})` },
                  { id: 'active_all', label: `現存のみ (${activeOnlyCount})` },
                  { id: 'all_incl_suspended', label: `休止含 (${allFacilities.length})` },
                ] as { id: AnalyticsScope; label: string }[]
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setConfig((p) => ({ ...p, scope: s.id }))}
                  className={`flex-1 py-2 px-2 rounded-lg text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
                    config.scope === s.id
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'text-slate-600 hover:bg-white'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-4 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFilterDrawerOpen((v) => !v)}
              className={`flex-1 inline-flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs font-extrabold transition cursor-pointer ${
                activeFilterCount > 0 || filterDrawerOpen
                  ? 'bg-blue-50 border-blue-300 text-blue-800'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <Filter className="w-3.5 h-3.5" />
                分類を選んで対象を絞り込む
                {activeFilterCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-blue-700 text-white text-[10px]">
                    {activeFilterCount}
                  </span>
                )}
              </span>
              {filterDrawerOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={clearAllFilters}
                title="分析内フィルタをリセット"
                className="p-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Multi-Category Target Filter Drawer */}
        {filterDrawerOpen && (
          <div className="bg-slate-50 border border-blue-200 rounded-xl p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                {filterTabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setActiveFilterTab(t.id);
                      setSchoolSearch('');
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                      activeFilterTab === t.id
                        ? 'bg-blue-700 text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {t.label}
                    {t.count > 0 && (
                      <span
                        className={`ml-1 px-1 rounded-full text-[10px] ${
                          activeFilterTab === t.id ? 'bg-white text-blue-700' : 'bg-blue-100 text-blue-700'
                        }`}
                      >
                        {t.count}
                      </span>
                    )}
                  </button>
                ))}
              </div>
              {activeFilterTab === 'deptGroups' && (
                <div className="inline-flex items-center gap-1 bg-white border border-slate-200 rounded-lg p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setConfig((p) => ({ ...p, filters: { ...p.filters, deptMatchMode: 'OR' } }))}
                    className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                      config.filters.deptMatchMode === 'OR' ? 'bg-blue-700 text-white' : 'text-slate-600'
                    }`}
                  >
                    いずれか (OR)
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfig((p) => ({ ...p, filters: { ...p.filters, deptMatchMode: 'AND' } }))}
                    className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                      config.filters.deptMatchMode === 'AND' ? 'bg-blue-700 text-white' : 'text-slate-600'
                    }`}
                  >
                    すべて (AND)
                  </button>
                </div>
              )}
            </div>

            {/* Filter Options Grid */}
            <div className="space-y-2">
              {(activeFilterTab === 'elementaryDistricts' || activeFilterTab === 'juniorHighDistricts') && (
                <input
                  type="text"
                  value={schoolSearch}
                  onChange={(e) => setSchoolSearch(e.target.value)}
                  placeholder="校区名で検索（例: 八田荘、鳳、登美丘）..."
                  className="w-full sm:w-72 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                />
              )}
              <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto pr-1">
                {activeFilterTab === 'deptGroups' &&
                  DEPT_GROUPS.map((d) => {
                    const active = config.filters.deptGroups.includes(d.key);
                    return (
                      <button
                        key={d.key}
                        type="button"
                        onClick={() => toggleFilterVal('deptGroups', d.key)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                          active
                            ? 'bg-blue-700 border-blue-700 text-white'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-blue-400'
                        }`}
                      >
                        {active && <Check className="w-3 h-3" />}
                        {d.shortLabel}
                      </button>
                    );
                  })}

                {activeFilterTab === 'wards' &&
                  WARD_ORDER.map((w) => {
                    const active = config.filters.wards.includes(w);
                    return (
                      <button
                        key={w}
                        type="button"
                        onClick={() => toggleFilterVal('wards', w)}
                        className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                          active
                            ? 'bg-blue-700 border-blue-700 text-white'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-blue-400'
                        }`}
                      >
                        {active && <Check className="w-3 h-3" />}
                        {w}
                      </button>
                    );
                  })}

                {activeFilterTab === 'elementaryDistricts' &&
                  elementaryList
                    .filter((x) => !schoolSearch.trim() || x.label.includes(schoolSearch.trim()))
                    .map((s) => {
                      const active = config.filters.elementaryDistricts.includes(s.key);
                      return (
                        <button
                          key={s.key}
                          type="button"
                          onClick={() => toggleFilterVal('elementaryDistricts', s.key)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                            active
                              ? 'bg-emerald-700 border-emerald-700 text-white'
                              : 'bg-white border-slate-200 text-slate-700 hover:border-emerald-400'
                          }`}
                        >
                          {active && <Check className="w-3 h-3" />}
                          {s.label} ({s.count})
                        </button>
                      );
                    })}

                {activeFilterTab === 'juniorHighDistricts' &&
                  juniorHighList
                    .filter((x) => !schoolSearch.trim() || x.label.includes(schoolSearch.trim()))
                    .map((s) => {
                      const active = config.filters.juniorHighDistricts.includes(s.key);
                      return (
                        <button
                          key={s.key}
                          type="button"
                          onClick={() => toggleFilterVal('juniorHighDistricts', s.key)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                            active
                              ? 'bg-teal-700 border-teal-700 text-white'
                              : 'bg-white border-slate-200 text-slate-700 hover:border-teal-400'
                          }`}
                        >
                          {active && <Check className="w-3 h-3" />}
                          {s.label} ({s.count})
                        </button>
                      );
                    })}

                {activeFilterTab === 'types' &&
                  (['病院', '有床診療所', '診療所'] as const).map((tp) => {
                    const active = config.filters.types.includes(tp);
                    return (
                      <button
                        key={tp}
                        type="button"
                        onClick={() => toggleFilterVal('types', tp)}
                        className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                          active
                            ? 'bg-blue-700 border-blue-700 text-white'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-blue-400'
                        }`}
                      >
                        {active && <Check className="w-3 h-3" />}
                        {tp}
                      </button>
                    );
                  })}

                {activeFilterTab === 'tiers' &&
                  TIER_ORDER.map((tk) => {
                    const active = config.filters.tiers.includes(tk);
                    const lbl = tk === 'suspended' ? '休止中医療機関' : TIER_STYLE_MAP[tk as keyof typeof TIER_STYLE_MAP]?.label || tk;
                    return (
                      <button
                        key={tk}
                        type="button"
                        onClick={() => toggleFilterVal('tiers', tk)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                          active
                            ? 'bg-blue-700 border-blue-700 text-white'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-blue-400'
                        }`}
                      >
                        {active && <Check className="w-3 h-3" />}
                        {lbl}
                      </button>
                    );
                  })}

                {activeFilterTab === 'categoryTags' &&
                  FEATURE_TAG_BUCKETS.map((b) => {
                    const active = config.filters.categoryTags.includes(b.key);
                    return (
                      <button
                        key={b.key}
                        type="button"
                        onClick={() => toggleFilterVal('categoryTags', b.key)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                          active
                            ? 'bg-blue-700 border-blue-700 text-white'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-blue-400'
                        }`}
                      >
                        {active && <Check className="w-3 h-3" />}
                        {b.label}
                      </button>
                    );
                  })}

                {activeFilterTab === 'hoursFlags' &&
                  HOURS_FILTER_OPTIONS.map((o) => {
                    const active = config.filters.hoursFlags.includes(o.key);
                    return (
                      <button
                        key={o.key}
                        type="button"
                        onClick={() => toggleFilterVal('hoursFlags', o.key)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                          active
                            ? 'bg-blue-700 border-blue-700 text-white'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-blue-400'
                        }`}
                      >
                        {active && <Check className="w-3 h-3" />}
                        {o.label}
                      </button>
                    );
                  })}

                {activeFilterTab === 'hazards' &&
                  HAZARD_BUCKETS.map((b) => {
                    const active = config.filters.hazards.includes(b.key);
                    return (
                      <button
                        key={b.key}
                        type="button"
                        onClick={() => toggleFilterVal('hazards', b.key)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                          active
                            ? 'bg-amber-600 border-amber-600 text-white'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-amber-400'
                        }`}
                      >
                        {active && <Check className="w-3 h-3" />}
                        {b.label}
                      </button>
                    );
                  })}

                {activeFilterTab === 'bedFuncs' &&
                  BED_FUNC_BUCKETS.map((b) => {
                    const active = config.filters.bedFuncs.includes(b.key);
                    return (
                      <button
                        key={b.key}
                        type="button"
                        onClick={() => toggleFilterVal('bedFuncs', b.key)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                          active
                            ? 'bg-indigo-700 border-indigo-700 text-white'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-indigo-400'
                        }`}
                      >
                        {active && <Check className="w-3 h-3" />}
                        {b.label}
                      </button>
                    );
                  })}
              </div>
            </div>
          </div>
        )}

        {/* Active Filter Summary Strip */}
        {customTable.filterSummary && (
          <div className="flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-xl bg-blue-50 border border-blue-200 text-[11px] text-blue-900">
            <span className="font-extrabold">適用中の分析絞込:</span>
            <span className="font-semibold">{customTable.filterSummary}</span>
            <button
              type="button"
              onClick={clearAllFilters}
              className="ml-auto inline-flex items-center gap-0.5 text-rose-700 font-bold hover:underline cursor-pointer"
            >
              <X className="w-3 h-3" />
              解除
            </button>
          </div>
        )}

        {/* Axis, Item Picker & Metric Selectors */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end pt-2 border-t border-slate-100">
          <div className={config.mode === 'single' ? 'lg:col-span-5' : 'lg:col-span-3'}>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-bold text-slate-600">
                {config.mode === 'single' ? '③ 集計する分類' : '③ 縦軸（行）'}
              </label>
              <button
                type="button"
                onClick={() => {
                  setAxisPickerSearch('');
                  setOpenAxisPicker((p) => (p === 'row' ? null : 'row'));
                }}
                className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full cursor-pointer ${
                  config.selectedRowKeys.length > 0
                    ? 'bg-blue-700 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {config.selectedRowKeys.length > 0
                  ? `${config.selectedRowKeys.length}項目のみ表示`
                  : '項目を選ぶ'}
              </button>
            </div>
            <select
              value={config.rowAxis}
              onChange={(e) => handleRowAxisChange(e.target.value as AnalyticsAxisKey)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-extrabold text-slate-800"
            >
              {ANALYTICS_AXIS_OPTIONS.map((a) => (
                <option key={a.key} value={a.key}>
                  {a.label}
                </option>
              ))}
            </select>
          </div>

          {config.mode === 'crosstab' && (
            <>
              <div className="lg:col-span-1 flex justify-center">
                <button
                  type="button"
                  title="縦軸と横軸を入れ替え"
                  onClick={() => {
                    setOpenAxisPicker(null);
                    setConfig((p) => ({
                      ...p,
                      rowAxis: p.colAxis === 'none' ? p.rowAxis : p.colAxis,
                      colAxis: p.rowAxis,
                      selectedRowKeys: p.selectedColKeys,
                      selectedColKeys: p.selectedRowKeys,
                    }));
                  }}
                  className="p-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 cursor-pointer"
                >
                  <ArrowLeftRight className="w-4 h-4" />
                </button>
              </div>
              <div className="lg:col-span-3">
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-bold text-slate-600">④ 横軸（列）</label>
                  <button
                    type="button"
                    onClick={() => {
                      setAxisPickerSearch('');
                      setOpenAxisPicker((p) => (p === 'col' ? null : 'col'));
                    }}
                    className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full cursor-pointer ${
                      config.selectedColKeys.length > 0
                        ? 'bg-indigo-700 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {config.selectedColKeys.length > 0
                      ? `${config.selectedColKeys.length}項目のみ表示`
                      : '項目を選ぶ'}
                  </button>
                </div>
                <select
                  value={config.colAxis}
                  onChange={(e) => handleColAxisChange(e.target.value as AnalyticsAxisKey)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-extrabold text-slate-800"
                >
                  {ANALYTICS_AXIS_OPTIONS.map((a) => (
                    <option key={a.key} value={a.key}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          <div className={config.mode === 'single' ? 'lg:col-span-4' : 'lg:col-span-3'}>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">集計指標（値）</label>
            <select
              value={config.metric}
              onChange={(e) => setConfig((p) => ({ ...p, metric: e.target.value as AnalyticsMetricKey }))}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-extrabold text-slate-800"
            >
              {availableMetrics.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div className={config.mode === 'single' ? 'lg:col-span-3' : 'lg:col-span-2'}>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">表示行数</label>
            <select
              value={config.rowLimit}
              onChange={(e) => setConfig((p) => ({ ...p, rowLimit: Number(e.target.value) }))}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700"
            >
              <option value={0}>全行表示</option>
              <option value={10}>10行まで</option>
              <option value={15}>15行まで</option>
              <option value={25}>25行まで</option>
            </select>
          </div>
        </div>

        {/* Axis Item Picker Drawer (Pick specific departments/districts/tags to compare) */}
        {openAxisPicker && (
          <div className="bg-indigo-50/60 border border-indigo-200 rounded-xl p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-indigo-950">
                {openAxisPicker === 'row'
                  ? `縦軸「${getAxisLabel(config.rowAxis)}」の表示項目をピックアップ`
                  : `横軸「${getAxisLabel(config.colAxis)}」の表示項目をピックアップ`}
                <span className="ml-2 text-[11px] font-normal text-slate-600">
                  （未選択の場合はすべて表示）
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setConfig((p) => ({
                      ...p,
                      [openAxisPicker === 'row' ? 'selectedRowKeys' : 'selectedColKeys']: [],
                    }))
                  }
                  className="px-2 py-1 rounded-lg bg-white border border-slate-300 text-[11px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  すべて表示に戻す
                </button>
                <button
                  type="button"
                  onClick={() => setOpenAxisPicker(null)}
                  className="p-1 rounded-lg bg-indigo-700 text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            {(openAxisPicker === 'row' ? rowPickerItems : colPickerItems).length > 15 && (
              <input
                type="text"
                value={axisPickerSearch}
                onChange={(e) => setAxisPickerSearch(e.target.value)}
                placeholder="項目名で絞り込み検索..."
                className="w-full sm:w-64 px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-white text-xs"
              />
            )}
            <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto pr-1">
              {(openAxisPicker === 'row' ? rowPickerItems : colPickerItems)
                .filter((it) => !axisPickerSearch.trim() || it.label.includes(axisPickerSearch.trim()))
                .map((it) => {
                  const selected = (
                    openAxisPicker === 'row' ? config.selectedRowKeys : config.selectedColKeys
                  ).includes(it.key);
                  return (
                    <button
                      key={it.key}
                      type="button"
                      onClick={() => toggleAxisItem(openAxisPicker, it.key)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                        selected
                          ? 'bg-indigo-700 border-indigo-700 text-white'
                          : 'bg-white border-indigo-200 text-slate-700 hover:border-indigo-400'
                      }`}
                    >
                      {selected && <Check className="w-3 h-3" />}
                      <span>{it.label}</span>
                      <span className={selected ? 'text-indigo-200' : 'text-slate-400'}>({it.count})</span>
                    </button>
                  );
                })}
            </div>
          </div>
        )}
      </div>

      {/* Results Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 lg:p-5 shadow-2xs space-y-4">
        {/* Title, Summary Pills & View Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-extrabold text-slate-900 text-sm sm:text-base">
                {customTable.mode === 'single'
                  ? `${getAxisLabel(customTable.rowAxis)}別 集計`
                  : `${getAxisLabel(customTable.rowAxis)} × ${getAxisLabel(customTable.colAxis)}`}
              </h3>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-bold text-[11px]">
                {getMetricLabel(customTable.metric)}
              </span>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold text-[11px]">
                実施設数: {customTable.grandUniqueCount.toLocaleString()}施設
              </span>
              {(customTable.isRowMulti || customTable.isColMulti) && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-extrabold text-[11px]">
                  延べ合算: {customTable.grandCellSum.toLocaleString()}
                  {customTable.metric === 'total_beds' ? '床' : '件'}
                </span>
              )}
            </div>
            {(customTable.isRowMulti || customTable.isColMulti) && (
              <p className="text-[11px] text-amber-700 flex items-center gap-1">
                <Info className="w-3.5 h-3.5 shrink-0" />
                <span>
                  複数該当する分類（複数診療科・複数機能等）のため、各項目の合算（<strong>延べ計 {customTable.grandCellSum.toLocaleString()}</strong>）は重複を除いた<strong>実施設数（{customTable.grandUniqueCount.toLocaleString()}施設）</strong>を上回ります。
                </span>
              </p>
            )}
          </div>

          <div className="flex rounded-xl border border-slate-200 overflow-hidden bg-slate-50 p-0.5 shrink-0">
            {(
              [
                { id: 'both', label: '表＋グラフ', icon: LayoutGrid },
                { id: 'table', label: '表のみ', icon: TableIcon },
                { id: 'chart', label: 'グラフのみ', icon: BarChart3 },
              ] as const
            ).map((v) => {
              const Icon = v.icon;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setViewMode(v.id)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                    viewMode === v.id ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{v.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Sort Control Bar */}
        {customTable.rows.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-extrabold text-slate-600 mr-0.5">結果の並べ替え:</span>
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 gap-0.5">
                <button
                  type="button"
                  onClick={() => setSortOrder('default')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                    currentSortOrder === 'default'
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <ArrowUpDown className="w-3 h-3" />
                  <span>標準順</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSortOrder('desc')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-extrabold transition cursor-pointer ${
                    currentSortOrder === 'desc'
                      ? 'bg-blue-700 text-white shadow-2xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <ArrowDownWideNarrow className="w-3 h-3" />
                  <span>多い順</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSortOrder('asc')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-extrabold transition cursor-pointer ${
                    currentSortOrder === 'asc'
                      ? 'bg-emerald-700 text-white shadow-2xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <ArrowUpNarrowWide className="w-3 h-3" />
                  <span>少ない順</span>
                </button>
              </div>

              {currentSortOrder !== 'default' && (
                <>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-100 text-blue-900 text-[11px] font-bold">
                    基準:{' '}
                    {currentSortCol === '__beds__'
                      ? '総病床数'
                      : currentSortCol === '__unique__'
                        ? '実施設数'
                        : currentSortCol
                          ? customTable.cols.find((c) => c.key === currentSortCol)?.label || currentSortCol
                          : customTable.mode === 'single'
                            ? getMetricLabel(customTable.metric)
                            : customTable.isColMulti
                              ? '延べ計'
                              : '合計'}
                  </span>
                  <button
                    type="button"
                    onClick={resetSort}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-700 border border-slate-200 hover:border-rose-200 text-[11px] font-bold cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    並べ替えリセット
                  </button>
                </>
              )}
            </div>
            <span className="text-[11px] text-slate-400">
              ※表の列見出しクリックでも項目別に並べ替え可能
            </span>
          </div>
        )}

        {customTable.rows.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400">
            条件に一致する施設がありません。集計対象や絞込条件を変更してください。
          </div>
        ) : (
          <div className="space-y-5">
            {/* Chart Section */}
            {(viewMode === 'both' || viewMode === 'chart') && (
              <CustomAnalyticsChart
                table={customTable}
                chartType={config.chartType}
                onChangeChartType={(t: AnalyticsChartType) => setConfig((p) => ({ ...p, chartType: t }))}
                onClickRow={handleJumpRow}
              />
            )}

            {/* Table Section */}
            {(viewMode === 'both' || viewMode === 'table') && (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                {customTable.mode === 'single' ? (
                  /* ==================== 1D SINGLE TABLE ==================== */
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-900 text-white">
                        <th className="w-12 px-2.5 py-2.5 text-center font-bold border-r border-slate-700">
                          {currentSortOrder === 'asc' ? '順' : '順位'}
                        </th>
                        <th className="text-left px-3 py-2.5 font-extrabold border-r border-slate-700">
                          {getAxisLabel(customTable.rowAxis)}
                        </th>
                        <th
                          onClick={() => handleColumnHeaderSort(null)}
                          className="px-3 py-2.5 text-right font-extrabold border-r border-slate-700 cursor-pointer hover:bg-slate-800 select-none"
                          title="クリックして多い順・少ない順・標準順を切替"
                        >
                          <span className="inline-flex items-center gap-1 justify-end">
                            {getMetricLabel(customTable.metric)}
                            <span className="text-[10px] text-sky-300">
                              {currentSortCol === null && currentSortOrder === 'desc'
                                ? '↓'
                                : currentSortCol === null && currentSortOrder === 'asc'
                                  ? '↑'
                                  : '⇅'}
                            </span>
                          </span>
                        </th>
                        <th className="px-3 py-2.5 text-right font-extrabold border-r border-slate-700">
                          {customTable.isRowMulti ? '実施設保有率' : '構成比'}
                        </th>
                        {customTable.isRowMulti && (
                          <th className="px-3 py-2.5 text-right font-bold border-r border-slate-700">延べ構成比</th>
                        )}
                        <th
                          onClick={() => handleColumnHeaderSort('__beds__')}
                          className="px-3 py-2.5 text-right font-bold cursor-pointer hover:bg-slate-800 select-none"
                          title="クリックして総病床数で並べ替え"
                        >
                          <span className="inline-flex items-center gap-1 justify-end">
                            総病床数
                            <span className="text-[10px] text-sky-300">
                              {currentSortCol === '__beds__' && currentSortOrder === 'desc'
                                ? '↓'
                                : currentSortCol === '__beds__' && currentSortOrder === 'asc'
                                  ? '↑'
                                  : '⇅'}
                            </span>
                          </span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {customTable.rows.map((r, idx) => (
                        <tr key={r.key} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}>
                          <td className="px-2.5 py-2 text-center text-slate-400 font-bold tabular-nums border-r border-slate-100">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2 font-bold text-slate-800 border-r border-slate-200 whitespace-nowrap">
                            {customTable.rowAxis === 'ward' || (customTable.rowAxis === 'dept_group' && r.key !== 'none_dept') ? (
                              <button
                                type="button"
                                onClick={() => handleJumpRow(r.key)}
                                className="text-blue-700 hover:underline cursor-pointer"
                              >
                                {r.label}
                              </button>
                            ) : (
                              r.label
                            )}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums font-extrabold text-slate-900 border-r border-slate-100">
                            {formatCell(r.rowTotal)}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums border-r border-slate-100">
                            <div className="inline-flex items-center gap-2 justify-end">
                              <div className="hidden sm:block w-16 h-2 bg-slate-100 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-blue-600 rounded-full"
                                  style={{ width: `${Math.min(100, r.rowPctOfUnique)}%` }}
                                />
                              </div>
                              <span className="font-bold text-blue-800 w-12 text-right">{r.rowPctOfUnique}%</span>
                            </div>
                          </td>
                          {customTable.isRowMulti && (
                            <td className="px-3 py-2 text-right tabular-nums text-slate-600 border-r border-slate-100">
                              {r.rowPctOfSum}%
                            </td>
                          )}
                          <td className="px-3 py-2 text-right tabular-nums text-slate-600">
                            {r.rowBeds > 0 ? `${r.rowBeds.toLocaleString()}床` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      {customTable.isRowMulti ? (
                        <>
                          <tr className="bg-amber-50/90 border-t-2 border-amber-300 font-extrabold text-amber-950">
                            <td className="px-2.5 py-2 text-center border-r border-amber-200">Σ</td>
                            <td className="px-3 py-2 border-r border-amber-200">延べ合計（上記項目の合算）</td>
                            <td className="px-3 py-2 text-right tabular-nums border-r border-amber-200">
                              {customTable.grandCellSum.toLocaleString()}
                            </td>
                            <td className="px-3 py-2 text-right text-amber-700 border-r border-amber-200">—</td>
                            <td className="px-3 py-2 text-right tabular-nums border-r border-amber-200">100.0%</td>
                            <td className="px-3 py-2 text-right text-amber-700">—</td>
                          </tr>
                          <tr className="bg-blue-50 border-t border-blue-200 font-extrabold text-blue-950">
                            <td className="px-2.5 py-2 text-center border-r border-blue-200">実</td>
                            <td className="px-3 py-2 border-r border-blue-200">実施設数（重複を除いた対象施設数）</td>
                            <td className="px-3 py-2 text-right tabular-nums border-r border-blue-200">
                              {customTable.grandUniqueCount.toLocaleString()}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums border-r border-blue-200">100.0%</td>
                            <td className="px-3 py-2 text-right text-blue-500 border-r border-blue-200">—</td>
                            <td className="px-3 py-2 text-right tabular-nums">
                              {customTable.totalBeds.toLocaleString()}床
                            </td>
                          </tr>
                        </>
                      ) : (
                        <tr className="bg-slate-100 border-t-2 border-slate-300 font-extrabold text-slate-900">
                          <td className="px-2.5 py-2 text-center border-r border-slate-200">計</td>
                          <td className="px-3 py-2 border-r border-slate-200">合計</td>
                          <td className="px-3 py-2 text-right tabular-nums border-r border-slate-200 text-blue-900">
                            {formatCell(customTable.grandTotal)}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums border-r border-slate-200">100.0%</td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {customTable.totalBeds.toLocaleString()}床
                          </td>
                        </tr>
                      )}
                    </tfoot>
                  </table>
                ) : (
                  /* ==================== 2D CROSSTAB TABLE ==================== */
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-900 text-white">
                        <th className="sticky left-0 z-10 bg-slate-900 text-left px-3 py-2.5 font-extrabold whitespace-nowrap border-r border-slate-700">
                          {getAxisLabel(customTable.rowAxis)} ＼ {getAxisLabel(customTable.colAxis)}
                        </th>
                        {customTable.cols.map((c) => {
                          const isSorted = currentSortCol === c.key && currentSortOrder !== 'default';
                          return (
                            <th
                              key={c.key}
                              onClick={() => handleColumnHeaderSort(c.key)}
                              title={`クリックして「${c.label}」で多い順・少ない順・標準順を切替`}
                              className={`px-2.5 py-2.5 text-right font-bold whitespace-nowrap border-r border-slate-700/60 cursor-pointer hover:bg-slate-800 select-none ${
                                isSorted ? 'bg-blue-900 text-sky-200' : ''
                              }`}
                            >
                              <span className="inline-flex items-center gap-1 justify-end">
                                {c.label}
                                <span className={`text-[10px] ${isSorted ? 'text-sky-300' : 'text-slate-500'}`}>
                                  {isSorted ? (currentSortOrder === 'desc' ? '↓' : '↑') : '⇅'}
                                </span>
                              </span>
                            </th>
                          );
                        })}
                        <th
                          onClick={() => handleColumnHeaderSort(null)}
                          title="クリックして合計（延べ計）で多い順・少ない順・標準順を切替"
                          className={`px-3 py-2.5 text-right font-extrabold whitespace-nowrap border-r border-slate-700 cursor-pointer hover:bg-slate-700 select-none ${
                            currentSortCol === null && currentSortOrder !== 'default' ? 'bg-blue-900 text-sky-200' : 'bg-slate-800'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1 justify-end">
                            {customTable.isColMulti ? '延べ計' : '合計'}
                            <span className="text-[10px] text-sky-300">
                              {currentSortCol === null && currentSortOrder === 'desc'
                                ? '↓'
                                : currentSortCol === null && currentSortOrder === 'asc'
                                  ? '↑'
                                  : '⇅'}
                            </span>
                          </span>
                        </th>
                        {customTable.isColMulti && (
                          <th
                            onClick={() => handleColumnHeaderSort('__unique__')}
                            title="クリックして実施設数で並べ替え"
                            className={`px-3 py-2.5 text-right font-extrabold whitespace-nowrap cursor-pointer hover:bg-blue-900 select-none ${
                              currentSortCol === '__unique__' && currentSortOrder !== 'default'
                                ? 'bg-blue-800 text-white'
                                : 'bg-blue-950 text-blue-200'
                            }`}
                          >
                            <span className="inline-flex items-center gap-1 justify-end">
                              実施設
                              <span className="text-[10px] text-sky-300">
                                {currentSortCol === '__unique__' && currentSortOrder === 'desc'
                                  ? '↓'
                                  : currentSortCol === '__unique__' && currentSortOrder === 'asc'
                                    ? '↑'
                                    : '⇅'}
                              </span>
                            </span>
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {customTable.rows.map((r, idx) => (
                        <tr key={r.key} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}>
                          <td
                            className={`sticky left-0 z-10 px-3 py-2 font-bold text-slate-800 whitespace-nowrap border-r border-slate-200 ${
                              idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'
                            }`}
                          >
                            {customTable.rowAxis === 'ward' || (customTable.rowAxis === 'dept_group' && r.key !== 'none_dept') ? (
                              <button
                                type="button"
                                onClick={() => handleJumpRow(r.key)}
                                className="text-blue-700 hover:underline cursor-pointer"
                              >
                                {r.label}
                              </button>
                            ) : (
                              r.label
                            )}
                          </td>
                          {customTable.cols.map((c) => {
                            const val = r.cells[c.key] ?? 0;
                            const ratio = customTable.maxCell > 0 ? val / customTable.maxCell : 0;
                            const bg =
                              val > 0
                                ? `rgba(37, 99, 235, ${(0.06 + ratio * 0.28).toFixed(2)})`
                                : undefined;
                            return (
                              <td
                                key={c.key}
                                style={{ backgroundColor: bg }}
                                className="px-2.5 py-2 text-right tabular-nums border-r border-slate-100 text-slate-800 font-medium"
                              >
                                {val === 0 ? <span className="text-slate-300">0</span> : formatCell(val)}
                              </td>
                            );
                          })}
                          <td className="px-3 py-2 text-right tabular-nums font-extrabold text-slate-900 bg-slate-100/70 border-r border-slate-200">
                            {formatCell(r.rowTotal)}
                          </td>
                          {customTable.isColMulti && (
                            <td className="px-3 py-2 text-right tabular-nums font-bold text-blue-900 bg-blue-50/60">
                              {r.rowRawCount.toLocaleString()}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-amber-50/80 border-t-2 border-slate-300 font-extrabold text-slate-900">
                        <td className="sticky left-0 z-10 bg-amber-50 px-3 py-2 border-r border-slate-200 whitespace-nowrap">
                          {customTable.isRowMulti ? '延べ計（列合算）' : '列合計'}
                        </td>
                        {customTable.cols.map((c) => (
                          <td key={c.key} className="px-2.5 py-2 text-right tabular-nums border-r border-slate-200">
                            {formatCell(c.colTotal)}
                          </td>
                        ))}
                        <td className="px-3 py-2 text-right tabular-nums bg-amber-100 text-amber-950 border-r border-slate-200">
                          {formatCell(customTable.grandTotal)}
                        </td>
                        {customTable.isColMulti && (
                          <td className="px-3 py-2 text-right tabular-nums bg-blue-100 text-blue-950">
                            {customTable.grandUniqueCount.toLocaleString()}
                          </td>
                        )}
                      </tr>
                      {(customTable.isRowMulti || customTable.isColMulti) && (
                        <tr className="bg-blue-50/80 border-t border-blue-200 font-bold text-blue-950">
                          <td className="sticky left-0 z-10 bg-blue-50 px-3 py-2 border-r border-blue-200 whitespace-nowrap">
                            実施設数（重複除）
                          </td>
                          {customTable.cols.map((c) => (
                            <td key={c.key} className="px-2.5 py-2 text-right tabular-nums border-r border-blue-200">
                              {c.colRawCount.toLocaleString()}
                            </td>
                          ))}
                          <td
                            colSpan={customTable.isColMulti ? 2 : 1}
                            className="px-3 py-2 text-right tabular-nums bg-blue-100 text-blue-950 font-extrabold"
                          >
                            計 {customTable.grandUniqueCount.toLocaleString()}施設
                          </td>
                        </tr>
                      )}
                    </tfoot>
                  </table>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
