import { useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  BarChart3,
  Bed,
  Building2,
  CalendarClock,
  Download,
  ExternalLink,
  FileDown,
  FileSpreadsheet,
  Globe,
  Grid,
  HeartHandshake,
  History,
  PlusCircle,
  ShieldAlert,
  SlidersHorizontal,
  Stethoscope,
  Table as TableIcon,
  TrendingUp,
  Users,
} from 'lucide-react';
import type {
  AnalyticsAxisKey,
  AnalyticsMetricKey,
  AnalyticsScope,
  CustomAnalyticsConfig,
  CustomAnalyticsTable,
  DatasetMeta,
  Facility,
  FilterState,
  HistoryData,
} from '../types/medical';
import { DEPT_GROUPS, WARD_ORDER } from '../constants/categories';
import { formatDateJp, matchesStatus } from '../utils/filters';
import {
  exportCrossTabCsv,
  exportGeoJson,
  exportHistoryDiffCsv,
  exportMultiSheetExcel,
  exportWardSummaryCsv,
} from '../utils/exportData';
import {
  ANALYTICS_AXIS_OPTIONS,
  ANALYTICS_METRIC_OPTIONS,
  buildCustomAnalyticsTable,
  exportCustomAnalyticsCsv,
  getAxisLabel,
  getMetricLabel,
} from '../utils/customAnalytics';

type AnalyticsSubTab = 'overview' | 'custom' | 'crosstab' | 'bfr' | 'hazard_bcp' | 'dpc' | 'community' | 'future2040' | 'history';

interface AnalyticsViewProps {
  allFacilities: Facility[];
  filteredFacilities: Facility[];
  meta: DatasetMeta;
  filter: FilterState;
  history: HistoryData | null;
  onJumpDept: (deptKey: string) => void;
  onJumpWard: (ward: string) => void;
  onJumpWardDept: (ward: string, deptKey: string) => void;
  onJumpFacility: (code: string) => void;
  onOpenExport: () => void;
  onAddCustomAnalyticsPage?: (config: CustomAnalyticsConfig, table: CustomAnalyticsTable) => void;
  onQuickExportCustomAnalytics?: (format: 'pdf' | 'pptx', config: CustomAnalyticsConfig, table: CustomAnalyticsTable) => void;
  onToast: (msg: string) => void;
}

export function AnalyticsView({
  allFacilities,
  filteredFacilities,
  meta,
  filter,
  history,
  onJumpDept,
  onJumpWard,
  onJumpWardDept,
  onJumpFacility,
  onOpenExport,
  onAddCustomAnalyticsPage,
  onQuickExportCustomAnalytics,
  onToast,
}: AnalyticsViewProps) {
  const [subTab, setSubTab] = useState<AnalyticsSubTab>('overview');
  const [customChartMode, setCustomChartMode] = useState<'table' | 'bar'>('table');
  const [customConfig, setCustomConfig] = useState<CustomAnalyticsConfig>({
    scope: 'filtered',
    rowAxis: 'ward',
    colAxis: 'category_tag',
    metric: 'count',
    rowLimit: 0,
    sortByTotal: false,
    localWard: 'all',
    localType: 'all',
  });

  const activeAll = useMemo(
    () => allFacilities.filter((f) => matchesStatus(f, filter.statusFilter)),
    [allFacilities, filter.statusFilter]
  );
  const suspendedTotal = useMemo(() => allFacilities.filter((f) => f.status === '休止').length, [allFacilities]);
  const hospCount = useMemo(() => activeAll.filter((f) => f.type === '病院').length, [activeAll]);
  const bedClinicCount = useMemo(() => activeAll.filter((f) => f.type === '有床診療所').length, [activeAll]);
  const clinicCount = activeAll.length - hospCount;
  const totalBeds = useMemo(() => activeAll.reduce((s, f) => s + (f.total_beds || 0), 0), [activeAll]);
  const onlineCount = useMemo(() => activeAll.filter((f) => f.tags.includes('online_care')).length, [activeAll]);
  const nightCount = useMemo(() => activeAll.filter((f) => (f.hours_flags || []).includes('night')).length, [activeAll]);
  const updatedJp = formatDateJp(meta.updatedAt);

  const cityPop = meta.population?.cityTotal;
  const wardPopMap = meta.population?.wards || {};

  const deptRanking = useMemo(
    () =>
      DEPT_GROUPS.map((g) => ({
        ...g,
        total: activeAll.filter((f) => (f.dept_groups || []).includes(g.key)).length,
        hospitals: activeAll.filter((f) => f.type === '病院' && (f.dept_groups || []).includes(g.key)).length,
      }))
        .filter((d) => d.total > 0)
        .sort((a, b) => b.total - a.total),
    [activeAll]
  );
  const maxDept = Math.max(1, ...deptRanking.map((d) => d.total));

  // Ward × Department cross-tab matrix
  const crossTab = useMemo(() => {
    const rows = DEPT_GROUPS.map((g) => {
      const byWard: Record<string, number> = {};
      let sum = 0;
      for (const w of WARD_ORDER) {
        const cnt = activeAll.filter((f) => f.ward === w && (f.dept_groups || []).includes(g.key)).length;
        byWard[w] = cnt;
        sum += cnt;
      }
      return { dept: g, byWard, sum };
    }).filter((r) => r.sum > 0);
    const maxCell = Math.max(
      1,
      ...rows.flatMap((r) => WARD_ORDER.map((w) => r.byWard[w] || 0))
    );
    return { rows, maxCell };
  }, [activeAll]);

  // Facilities with Bed Function or Outpatient Report
  const bfrFacilities = useMemo(
    () =>
      activeAll
        .filter((f) => f.bed_func || f.outpatient)
        .sort((a, b) => (b.bed_func?.total || b.total_beds || 0) - (a.bed_func?.total || a.total_beds || 0)),
    [activeAll]
  );

  // Hazard BCP affected facilities
  const hazardFacilities = useMemo(
    () =>
      activeAll
        .filter((f) => f.hazard && (f.hazard.flood || f.hazard.tsunami || f.hazard.landslide))
        .sort((a, b) => (b.total_beds || 0) - (a.total_beds || 0)),
    [activeAll]
  );

  // DPC hospitals
  const dpcFacilities = useMemo(
    () =>
      activeAll
        .filter((f) => f.dpc && f.dpc.total > 0)
        .sort((a, b) => (b.dpc?.total || 0) - (a.dpc?.total || 0)),
    [activeAll]
  );

  const activeOnlyCount = useMemo(
    () => allFacilities.filter((f) => f.status !== '休止').length,
    [allFacilities]
  );

  const customTable = useMemo(() => {
    const base =
      customConfig.scope === 'filtered'
        ? filteredFacilities
        : customConfig.scope === 'active_all'
          ? allFacilities.filter((f) => f.status !== '休止')
          : allFacilities;
    const scopeLabel =
      customConfig.scope === 'filtered'
        ? `現在の絞込条件（${filteredFacilities.length}件）`
        : customConfig.scope === 'active_all'
          ? `全施設・現存のみ（${activeOnlyCount}件）`
          : `全施設・休止含む（${allFacilities.length}件）`;
    return buildCustomAnalyticsTable(base, meta, customConfig, scopeLabel);
  }, [customConfig, filteredFacilities, allFacilities, activeOnlyCount, meta]);

  const handleExcel = () => {
    exportMultiSheetExcel(filteredFacilities, allFacilities, meta, filter, history);
    onToast('分析用Excelブック（.xlsx・全5シート）を出力しました');
  };

  return (
    <div className="analytics-scope flex-1 min-w-0 w-full overflow-y-auto overflow-x-hidden bg-slate-50 p-3 pb-6 lg:p-6">
      <div className="max-w-7xl mx-auto space-y-4 lg:space-y-5 min-w-0">
        {/* Top Action Banner */}
        <div className="bg-gradient-to-r from-slate-900 to-blue-900 text-white rounded-2xl p-4 lg:p-5 flex flex-wrap items-center justify-between gap-3 lg:gap-4 shadow-md">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-blue-300">
              <span>堺市 二次医療圏 医療政策・統計分析ダッシュボード</span>
              {updatedJp && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 text-blue-100 border border-white/20 text-[11px]">
                  <CalendarClock className="w-3 h-3" />
                  最終更新日: {updatedJp}
                </span>
              )}
            </div>
            <h2 className="text-base sm:text-xl font-extrabold mt-1">堺市 全医科医療機関 集計・分析（{meta.versionLabel}）</h2>
            <p className="text-[11px] sm:text-xs text-slate-300 mt-1">
              {meta.sourceNote}（うち休止医療機関 {suspendedTotal}施設）
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={handleExcel}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-[11px] sm:text-xs font-extrabold shadow-sm cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              Excel (.xlsx・5シート)
            </button>
            <button
              type="button"
              onClick={() => {
                exportGeoJson(filteredFacilities, filter);
                onToast(`GIS用GeoJSON（${filteredFacilities.length}施設）をダウンロードしました`);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 text-[11px] sm:text-xs font-bold cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5" />
              GeoJSON
            </button>
            <button
              type="button"
              onClick={onOpenExport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-white text-slate-900 hover:bg-blue-50 text-[11px] sm:text-xs font-extrabold shadow-sm cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-indigo-600" />
              PDF / PowerPoint出力
            </button>
          </div>
        </div>

        {/* Sub-tab Navigation (horizontal scroll on mobile, wrap on desktop) */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap bg-white border border-slate-200 p-1.5 rounded-2xl shadow-2xs min-w-0">
          {(
            [
              { id: 'overview', label: '行政区別・人口10万対比', icon: BarChart3 },
              { id: 'custom', label: '自由集計・クロス分析', icon: SlidersHorizontal },
              { id: 'crosstab', label: '区×診療科クロス', icon: Grid },
              { id: 'bfr', label: `病床・外来機能 (${bfrFacilities.length})`, icon: Activity },
              { id: 'hazard_bcp', label: `災害BCP判定 (${hazardFacilities.length})`, icon: ShieldAlert },
              { id: 'dpc', label: `DPC疾患実績 (${dpcFacilities.length})`, icon: Stethoscope },
              { id: 'community', label: '地域包括ケア', icon: HeartHandshake },
              { id: 'future2040', label: '2040年将来推計', icon: TrendingUp },
              { id: 'history', label: `月次推移 (${history?.snapshots.length ?? 0})`, icon: History },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap shrink-0 transition cursor-pointer ${
                  active ? 'bg-blue-700 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* ==================== SUB-TAB: CUSTOM CROSS-TAB ANALYTICS ==================== */}
        {subTab === 'custom' && (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 lg:p-5 shadow-2xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm lg:text-base font-extrabold text-slate-900 flex items-center gap-2">
                    <SlidersHorizontal className="w-4 h-4 text-blue-600" />
                    自由集計・カスタムクロス分析ビルダー
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    行政区・通学校区・施設種別・機能区分・診療科・医療機能タグ・ハザード・病床機能などを自由に組み合わせて集計できます。
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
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
                      onClick={() => onAddCustomAnalyticsPage(customConfig, customTable)}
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
                        onClick={() => onQuickExportCustomAnalytics('pdf', customConfig, customTable)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                      >
                        <FileDown className="w-3.5 h-3.5" />
                        この集計だけPDF
                      </button>
                      <button
                        type="button"
                        onClick={() => onQuickExportCustomAnalytics('pptx', customConfig, customTable)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                      >
                        <FileDown className="w-3.5 h-3.5" />
                        PPTX
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Scope & Local Filter Row */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">集計対象データ</label>
                  <div className="flex rounded-xl border border-slate-200 overflow-hidden bg-slate-50 p-0.5 gap-0.5">
                    {(
                      [
                        { id: 'filtered', label: `現在の絞込 (${filteredFacilities.length})` },
                        { id: 'active_all', label: `現存のみ (${activeOnlyCount})` },
                        { id: 'all_incl_suspended', label: `休止含 (${allFacilities.length})` },
                      ] as { id: AnalyticsScope; label: string }[]
                    ).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setCustomConfig((p) => ({ ...p, scope: s.id }))}
                        className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                          customConfig.scope === s.id
                            ? 'bg-blue-700 text-white shadow-2xs'
                            : 'text-slate-600 hover:bg-white'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">分析内の追加絞込（行政区）</label>
                  <select
                    value={customConfig.localWard}
                    onChange={(e) => setCustomConfig((p) => ({ ...p, localWard: e.target.value }))}
                    className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800"
                  >
                    <option value="all">すべての行政区</option>
                    {WARD_ORDER.map((w) => (
                      <option key={w} value={w}>{w}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">分析内の追加絞込（施設種別）</label>
                  <select
                    value={customConfig.localType}
                    onChange={(e) => setCustomConfig((p) => ({ ...p, localType: e.target.value }))}
                    className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800"
                  >
                    <option value="all">すべての種別</option>
                    <option value="病院">病院のみ</option>
                    <option value="有床診療所">有床診療所のみ</option>
                    <option value="診療所">無床診療所のみ</option>
                  </select>
                </div>
              </div>

              {/* Axis & Metric Selectors */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
                <div className="lg:col-span-3">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">縦軸（行）</label>
                  <select
                    value={customConfig.rowAxis}
                    onChange={(e) => setCustomConfig((p) => ({ ...p, rowAxis: e.target.value as AnalyticsAxisKey }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-extrabold text-slate-800"
                  >
                    {ANALYTICS_AXIS_OPTIONS.filter((a) => a.key !== 'none').map((a) => (
                      <option key={a.key} value={a.key}>{a.label}</option>
                    ))}
                  </select>
                </div>
                <div className="lg:col-span-1 flex justify-center">
                  <button
                    type="button"
                    title="縦軸と横軸を入れ替え"
                    onClick={() =>
                      setCustomConfig((p) => ({
                        ...p,
                        rowAxis: p.colAxis === 'none' ? p.rowAxis : p.colAxis,
                        colAxis: p.rowAxis,
                      }))
                    }
                    className="p-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 cursor-pointer"
                  >
                    <ArrowLeftRight className="w-4 h-4" />
                  </button>
                </div>
                <div className="lg:col-span-3">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">横軸（列）</label>
                  <select
                    value={customConfig.colAxis}
                    onChange={(e) => setCustomConfig((p) => ({ ...p, colAxis: e.target.value as AnalyticsAxisKey }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-extrabold text-slate-800"
                  >
                    {ANALYTICS_AXIS_OPTIONS.map((a) => (
                      <option key={a.key} value={a.key}>{a.label}</option>
                    ))}
                  </select>
                </div>
                <div className="lg:col-span-3">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">集計指標（セルの値）</label>
                  <select
                    value={customConfig.metric}
                    onChange={(e) => setCustomConfig((p) => ({ ...p, metric: e.target.value as AnalyticsMetricKey }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-extrabold text-slate-800"
                  >
                    {ANALYTICS_METRIC_OPTIONS.map((m) => (
                      <option key={m.key} value={m.key}>{m.label}</option>
                    ))}
                  </select>
                </div>
                <div className="lg:col-span-2 flex items-center gap-1.5">
                  <select
                    value={customConfig.rowLimit}
                    onChange={(e) => setCustomConfig((p) => ({ ...p, rowLimit: Number(e.target.value) }))}
                    className="flex-1 px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700"
                  >
                    <option value={0}>全件表示</option>
                    <option value={15}>上位15行</option>
                    <option value={30}>上位30行</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setCustomConfig((p) => ({ ...p, sortByTotal: !p.sortByTotal }))}
                    className={`px-2.5 py-2 rounded-xl border text-[11px] font-bold cursor-pointer ${
                      customConfig.sortByTotal
                        ? 'bg-blue-50 border-blue-300 text-blue-700'
                        : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    降順
                  </button>
                </div>
              </div>
            </div>

            {/* Result Panel */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 lg:p-5 shadow-2xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-slate-600">
                  <span className="font-extrabold text-slate-900 text-sm mr-2">
                    {getAxisLabel(customTable.rowAxis)} × {getAxisLabel(customTable.colAxis)}
                  </span>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-bold text-[11px] mr-2">
                    {getMetricLabel(customTable.metric)}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    対象: {customTable.scopeLabel}（集計対象 {customTable.totalFacilities}施設／{customTable.rows.length}行）
                  </span>
                </div>
                <div className="flex rounded-xl border border-slate-200 overflow-hidden bg-slate-50 p-0.5">
                  <button
                    type="button"
                    onClick={() => setCustomChartMode('table')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                      customChartMode === 'table' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                    }`}
                  >
                    <TableIcon className="w-3.5 h-3.5" />
                    クロス表
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomChartMode('bar')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                      customChartMode === 'bar' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                    }`}
                  >
                    <BarChart3 className="w-3.5 h-3.5" />
                    グラフ
                  </button>
                </div>
              </div>

              {customTable.rows.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  条件に一致する施設がありません。集計対象や追加絞込条件を変更してください。
                </div>
              ) : customChartMode === 'table' ? (
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-900 text-white">
                        <th className="sticky left-0 z-10 bg-slate-900 text-left px-3 py-2 font-extrabold whitespace-nowrap border-r border-slate-700">
                          {getAxisLabel(customTable.rowAxis)} ＼ {getAxisLabel(customTable.colAxis)}
                        </th>
                        {customTable.cols.map((c) => (
                          <th key={c.key} className="px-2.5 py-2 text-right font-bold whitespace-nowrap border-r border-slate-700/60">
                            {c.label}
                          </th>
                        ))}
                        <th className="px-3 py-2 text-right font-extrabold whitespace-nowrap bg-slate-800">
                          合計
                        </th>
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
                            {customTable.rowAxis === 'ward' ? (
                              <button
                                type="button"
                                onClick={() => onJumpWard(r.key)}
                                className="text-blue-700 hover:underline cursor-pointer"
                              >
                                {r.label}
                              </button>
                            ) : customTable.rowAxis === 'dept_group' && r.key !== 'none_dept' ? (
                              <button
                                type="button"
                                onClick={() => onJumpDept(r.key)}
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
                                {val === 0 ? (
                                  <span className="text-slate-300">0</span>
                                ) : customTable.metric === 'row_pct' || customTable.metric === 'col_pct' ? (
                                  `${val}%`
                                ) : (
                                  val.toLocaleString()
                                )}
                              </td>
                            );
                          })}
                          <td className="px-3 py-2 text-right tabular-nums font-extrabold text-slate-900 bg-slate-100/70">
                            {customTable.metric === 'row_pct' || customTable.metric === 'col_pct'
                              ? `${r.rowTotal}%`
                              : r.rowTotal.toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-100 border-t-2 border-slate-300 font-extrabold text-slate-900">
                        <td className="sticky left-0 z-10 bg-slate-100 px-3 py-2 border-r border-slate-200">列合計</td>
                        {customTable.cols.map((c) => (
                          <td key={c.key} className="px-2.5 py-2 text-right tabular-nums border-r border-slate-200">
                            {customTable.metric === 'row_pct' || customTable.metric === 'col_pct'
                              ? `${c.colTotal}%`
                              : c.colTotal.toLocaleString()}
                          </td>
                        ))}
                        <td className="px-3 py-2 text-right tabular-nums bg-blue-50 text-blue-900">
                          {customTable.metric === 'row_pct' || customTable.metric === 'col_pct'
                            ? `${customTable.grandTotal}%`
                            : customTable.grandTotal.toLocaleString()}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              ) : (
                <div className="space-y-2 pt-1">
                  {(() => {
                    const maxRow = Math.max(1, ...customTable.rows.map((r) => r.rowTotal));
                    return customTable.rows.map((r) => (
                      <div key={r.key} className="flex items-center gap-3 text-xs">
                        <div className="w-36 sm:w-44 shrink-0 truncate font-bold text-slate-700 text-right">{r.label}</div>
                        <div className="flex-1 h-6 bg-slate-100 rounded-lg overflow-hidden relative">
                          <div
                            className="h-full bg-gradient-to-r from-blue-600 to-indigo-500 rounded-lg transition-all"
                            style={{ width: `${Math.max(2, (r.rowTotal / maxRow) * 100)}%` }}
                          />
                        </div>
                        <div className="w-20 shrink-0 text-right tabular-nums font-extrabold text-slate-800">
                          {customTable.metric === 'row_pct' || customTable.metric === 'col_pct'
                            ? `${r.rowTotal}%`
                            : r.rowTotal.toLocaleString()}
                        </div>
                      </div>
                    ));
                  })()}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== SUB-TAB 1: OVERVIEW & PER-100K ==================== */}
        {subTab === 'overview' && (
          <>
            {/* KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                {
                  label: '全医科医療機関',
                  value: `${activeAll.length.toLocaleString()} 施設`,
                  sub: cityPop
                    ? `人口10万対 ${((activeAll.length / cityPop.total) * 100000).toFixed(1)}施設（病院${hospCount}・診${clinicCount}）`
                    : `現在マップ抽出: ${filteredFacilities.length}件`,
                  icon: Building2,
                  tone: 'text-blue-700 bg-blue-50',
                },
                {
                  label: '堺市人口・高齢化率',
                  value: cityPop ? `${cityPop.total.toLocaleString()} 人` : '—',
                  sub: cityPop
                    ? `65歳以上 ${cityPop.aging_rate}% ／ 75歳以上 ${cityPop.late_elderly_rate}%（${meta.population?.asOf}）`
                    : '堺市統計データ',
                  icon: Users,
                  tone: 'text-emerald-700 bg-emerald-50',
                },
                {
                  label: '夜間・オンライン対応',
                  value: `夜間 ${nightCount} ／ オンライン ${onlineCount}`,
                  sub: `救急告示 ${activeAll.filter((f) => f.tags.includes('emergency_general')).length} ・ 災害拠点 2病院`,
                  icon: Stethoscope,
                  tone: 'text-teal-700 bg-teal-50',
                },
                {
                  label: '総病床数（届出）',
                  value: `${totalBeds.toLocaleString()} 床`,
                  sub: cityPop
                    ? `人口10万対 ${((totalBeds / cityPop.total) * 100000).toFixed(1)}床（有床診 ${bedClinicCount}）`
                    : `透析実施 ${activeAll.filter((f) => f.tags.includes('dialysis')).length}施設`,
                  icon: Bed,
                  tone: 'text-indigo-700 bg-indigo-50',
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <div key={card.label} className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-500">{card.label}</span>
                      <span className={`w-8 h-8 rounded-lg flex items-center justify-center ${card.tone}`}>
                        <Icon className="w-4 h-4" />
                      </span>
                    </div>
                    <div className="text-xl lg:text-2xl font-black text-slate-900 mt-2">{card.value}</div>
                    <div className="text-[11px] text-slate-500 mt-1">{card.sub}</div>
                  </div>
                );
              })}
            </div>

            {/* Ward Summary + Per-100k Table */}
            <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
              <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    行政区別 医療資源・人口10万対指標（区名タップでマップへ）
                  </h3>
                  {meta.population?.asOf && (
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      人口基準: 堺市区域別年齢別人口統計表（{meta.population.asOf}）
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    exportWardSummaryCsv(allFacilities, filteredFacilities, meta, filter);
                    onToast('行政区別・人口10万対集計CSVをダウンロードしました');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  行政区集計CSV
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <th className="py-2.5 px-3 text-left font-bold">行政区</th>
                      <th className="py-2.5 px-2.5 text-right font-bold">人口(人)</th>
                      <th className="py-2.5 px-2.5 text-right font-bold">高齢化率</th>
                      <th className="py-2.5 px-2.5 text-right font-bold">全医科計</th>
                      <th className="py-2.5 px-2.5 text-right font-bold text-blue-700">10万対施設</th>
                      <th className="py-2.5 px-2.5 text-right font-bold">病院</th>
                      <th className="py-2.5 px-2.5 text-right font-bold">一般救急</th>
                      <th className="py-2.5 px-2.5 text-right font-bold">透析</th>
                      <th className="py-2.5 px-2.5 text-right font-bold">オンライン</th>
                      <th className="py-2.5 px-2.5 text-right font-bold">夜間18時〜</th>
                      <th className="py-2.5 px-2.5 text-right font-bold">総病床数</th>
                      <th className="py-2.5 px-3 text-right font-bold text-indigo-700">10万対病床</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {WARD_ORDER.map((w) => {
                      const wf = activeAll.filter((f) => f.ward === w);
                      const wp = wardPopMap[w];
                      const wBeds = wf.reduce((s, f) => s + (f.total_beds || 0), 0);
                      const fac100k = wp?.total ? ((wf.length / wp.total) * 100000).toFixed(1) : '—';
                      const bed100k = wp?.total ? ((wBeds / wp.total) * 100000).toFixed(1) : '—';
                      return (
                        <tr key={w} className="hover:bg-blue-50/40">
                          <td className="py-2.5 px-3">
                            <button
                              type="button"
                              onClick={() => onJumpWard(w)}
                              className="font-extrabold text-blue-700 hover:underline cursor-pointer"
                            >
                              {w}
                            </button>
                          </td>
                          <td className="py-2.5 px-2.5 text-right text-slate-600">{wp ? wp.total.toLocaleString() : '—'}</td>
                          <td className="py-2.5 px-2.5 text-right text-slate-600">{wp ? `${wp.aging_rate}%` : '—'}</td>
                          <td className="py-2.5 px-2.5 text-right font-extrabold text-slate-900">{wf.length}</td>
                          <td className="py-2.5 px-2.5 text-right font-extrabold text-blue-700">{fac100k}</td>
                          <td className="py-2.5 px-2.5 text-right">{wf.filter((f) => f.type === '病院').length}</td>
                          <td className="py-2.5 px-2.5 text-right">{wf.filter((f) => f.tags.includes('emergency_general')).length}</td>
                          <td className="py-2.5 px-2.5 text-right">{wf.filter((f) => f.tags.includes('dialysis')).length}</td>
                          <td className="py-2.5 px-2.5 text-right">{wf.filter((f) => f.tags.includes('online_care')).length}</td>
                          <td className="py-2.5 px-2.5 text-right">{wf.filter((f) => (f.hours_flags || []).includes('night')).length}</td>
                          <td className="py-2.5 px-2.5 text-right font-semibold">{wBeds.toLocaleString()}</td>
                          <td className="py-2.5 px-3 text-right font-extrabold text-indigo-700">{bed100k}</td>
                        </tr>
                      );
                    })}
                    <tr className="bg-blue-50/70 font-extrabold text-slate-900 border-t-2 border-blue-200">
                      <td className="py-2.5 px-3">堺市合計</td>
                      <td className="py-2.5 px-2.5 text-right">{cityPop ? cityPop.total.toLocaleString() : '—'}</td>
                      <td className="py-2.5 px-2.5 text-right">{cityPop ? `${cityPop.aging_rate}%` : '—'}</td>
                      <td className="py-2.5 px-2.5 text-right">{activeAll.length}</td>
                      <td className="py-2.5 px-2.5 text-right text-blue-800">
                        {cityPop ? ((activeAll.length / cityPop.total) * 100000).toFixed(1) : '—'}
                      </td>
                      <td className="py-2.5 px-2.5 text-right">{hospCount}</td>
                      <td className="py-2.5 px-2.5 text-right">{activeAll.filter((f) => f.tags.includes('emergency_general')).length}</td>
                      <td className="py-2.5 px-2.5 text-right">{activeAll.filter((f) => f.tags.includes('dialysis')).length}</td>
                      <td className="py-2.5 px-2.5 text-right">{onlineCount}</td>
                      <td className="py-2.5 px-2.5 text-right">{nightCount}</td>
                      <td className="py-2.5 px-2.5 text-right">{totalBeds.toLocaleString()}</td>
                      <td className="py-2.5 px-3 text-right text-indigo-800">
                        {cityPop ? ((totalBeds / cityPop.total) * 100000).toFixed(1) : '—'}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            {/* Department Distribution */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs">
              <div className="mb-4">
                <h3 className="text-sm font-extrabold text-slate-900">診療科別 標榜医療機関数（タップで該当診療科をマップ表示）</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">複数診療科を標榜する医療機関は各診療科に重複計上</p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-2.5">
                {deptRanking.map((d) => (
                  <button
                    key={d.key}
                    type="button"
                    onClick={() => onJumpDept(d.key)}
                    className="group text-left flex items-center gap-3 py-1 hover:bg-slate-50 rounded-lg px-2 -mx-2 cursor-pointer"
                  >
                    <span className="w-36 text-xs font-bold text-slate-700 group-hover:text-blue-700 truncate shrink-0">
                      {d.label}
                    </span>
                    <div className="flex-1 h-4 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.max(2, (d.total / maxDept) * 100)}%`,
                          backgroundColor: d.color,
                        }}
                      />
                    </div>
                    <span className="w-24 text-right text-xs font-extrabold text-slate-900 shrink-0">
                      {d.total}件
                      <span className="text-[10px] font-medium text-slate-400 ml-1">(病{d.hospitals})</span>
                    </span>
                  </button>
                ))}
              </div>
            </section>

            {/* Official Sources Reference */}
            {meta.sources && (
              <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs">
                <h3 className="text-sm font-extrabold text-slate-900 mb-3">ベース公式データ・出典一覧</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                  {meta.sources.kinkiListPage && (
                    <a
                      href={meta.sources.kinkiListPage}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 hover:bg-blue-50 border border-slate-200 text-slate-800 no-underline"
                    >
                      <span className="font-bold">近畿厚生局：コード内容別医療機関一覧表（全医科）</span>
                      <ExternalLink className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    </a>
                  )}
                  {meta.sources.kinkiStdPage && (
                    <a
                      href={meta.sources.kinkiStdPage}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 hover:bg-blue-50 border border-slate-200 text-slate-800 no-underline"
                    >
                      <span className="font-bold">近畿厚生局：届出受理医療機関名簿（施設基準）</span>
                      <ExternalLink className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    </a>
                  )}
                  {meta.sources.mhlwNaviPage && (
                    <a
                      href={meta.sources.mhlwNaviPage}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 hover:bg-blue-50 border border-slate-200 text-slate-800 no-underline"
                    >
                      <span className="font-bold">厚生労働省：医療情報ネット（ナビイ）オープンデータ</span>
                      <ExternalLink className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    </a>
                  )}
                  {meta.population?.sourceUrl && (
                    <a
                      href={meta.population.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 hover:bg-blue-50 border border-slate-200 text-slate-800 no-underline"
                    >
                      <span className="font-bold">堺市：区域別年齢別人口統計表（{meta.population.asOf}）</span>
                      <ExternalLink className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    </a>
                  )}
                  {meta.sources.mhlwVisionPage && (
                    <a
                      href={meta.sources.mhlwVisionPage}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 hover:bg-blue-50 border border-slate-200 text-slate-800 no-underline"
                    >
                      <span className="font-bold">厚生労働省：病床機能報告・外来機能報告オープンデータ</span>
                      <ExternalLink className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    </a>
                  )}
                  {Object.entries(meta.sources.osakaSources || {}).map(([key, src]) => (
                    <a
                      key={key}
                      href={src.urls[0]}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 hover:bg-blue-50 border border-slate-200 text-slate-800 no-underline gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-bold truncate">{src.title}</div>
                        {src.as_of && <div className="text-[10.5px] text-slate-500">{src.as_of}</div>}
                      </div>
                      <ExternalLink className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    </a>
                  ))}
                </div>
              </section>
            )}
          </>
        )}

        {/* ==================== SUB-TAB 2: WARD × DEPT CROSS-TAB ==================== */}
        {subTab === 'crosstab' && (
          <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
            <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  行政区 × 診療科 クロス集計ヒートマップ（セルをクリックすると該当条件でマップ表示）
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  医療過疎・診療科偏在（例：産婦人科・小児科・精神科等）の把握に活用できます。
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  exportCrossTabCsv(activeAll, meta);
                  onToast('区×診療科クロス集計CSVをダウンロードしました');
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                クロス集計CSV
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-900 text-white">
                    <th className="py-2.5 px-3 text-left font-bold sticky left-0 bg-slate-900 z-10">診療科カテゴリ</th>
                    {WARD_ORDER.map((w) => (
                      <th key={w} className="py-2.5 px-2.5 text-center font-bold w-20">
                        {w}
                      </th>
                    ))}
                    <th className="py-2.5 px-3 text-right font-bold w-20">堺市計</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {crossTab.rows.map(({ dept, byWard, sum }) => (
                    <tr key={dept.key} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-bold text-slate-800 sticky left-0 bg-white border-r border-slate-100">
                        {dept.label}
                      </td>
                      {WARD_ORDER.map((w) => {
                        const cnt = byWard[w] || 0;
                        const intensity = cnt === 0 ? 0 : Math.min(1, Math.pow(cnt / crossTab.maxCell, 0.55));
                        const bg =
                          cnt === 0
                            ? 'bg-slate-50 text-slate-300'
                            : intensity > 0.65
                            ? 'bg-blue-700 text-white font-extrabold'
                            : intensity > 0.35
                            ? 'bg-blue-500 text-white font-bold'
                            : intensity > 0.15
                            ? 'bg-blue-200 text-blue-950 font-bold'
                            : 'bg-blue-50 text-blue-900 font-semibold';
                        return (
                          <td key={w} className="p-1 text-center">
                            <button
                              type="button"
                              disabled={cnt === 0}
                              onClick={() => onJumpWardDept(w, dept.key)}
                              className={`w-full py-1.5 rounded-lg text-xs transition ${bg} ${
                                cnt > 0 ? 'cursor-pointer hover:ring-2 hover:ring-slate-900' : 'cursor-default'
                              }`}
                              title={cnt > 0 ? `${w}の${dept.label}（${cnt}件）をマップ表示` : '該当なし'}
                            >
                              {cnt}
                            </button>
                          </td>
                        );
                      })}
                      <td className="py-2 px-3 text-right font-extrabold text-slate-900 bg-slate-50">{sum}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* ==================== SUB-TAB 3: BED & OUTPATIENT FUNCTION REPORTS ==================== */}
        {subTab === 'bfr' && (
          <div className="space-y-5">
            {meta.bfrSummary?.reported && meta.bfrSummary?.needed2025 && (
              <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900">
                      堺市二次医療圏 地域医療構想：病床機能報告（{meta.bfrSummary.fiscalYear}）vs 2025年必要病床数
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {[meta.bfrSummary.outflowNote, meta.bfrSummary.inflowNote].filter(Boolean).join(' ／ ')}
                    </p>
                  </div>
                  <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200">
                    報告合計 {meta.bfrSummary.reported.total.toLocaleString()}床 ／ 必要数{' '}
                    {meta.bfrSummary.needed2025.total.toLocaleString()}床
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {(
                    [
                      {
                        label: '高度急性期',
                        rep: meta.bfrSummary.reported.highly_acute,
                        need: meta.bfrSummary.needed2025.highly_acute,
                        bar: 'bg-red-500',
                        badge: 'text-red-700 bg-red-50 border-red-200',
                      },
                      {
                        label: '急性期',
                        rep: meta.bfrSummary.reported.acute,
                        need: meta.bfrSummary.needed2025.acute,
                        bar: 'bg-orange-400',
                        badge: 'text-orange-700 bg-orange-50 border-orange-200',
                      },
                      {
                        label: '回復期',
                        rep: meta.bfrSummary.reported.recovery,
                        need: meta.bfrSummary.needed2025.recovery,
                        bar: 'bg-emerald-500',
                        badge: 'text-emerald-700 bg-emerald-50 border-emerald-200',
                      },
                      {
                        label: '慢性期',
                        rep: meta.bfrSummary.reported.chronic,
                        need: meta.bfrSummary.needed2025.chronic,
                        bar: 'bg-blue-500',
                        badge: 'text-blue-700 bg-blue-50 border-blue-200',
                      },
                    ] as const
                  ).map((item) => {
                    const diff = item.rep - item.need;
                    return (
                      <div key={item.label} className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/70 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className={`px-2 py-0.5 rounded-md border text-[11px] font-extrabold ${item.badge}`}>
                            {item.label}
                          </span>
                          <span
                            className={`text-[11px] font-extrabold ${
                              diff >= 0 ? 'text-blue-700' : 'text-amber-700'
                            }`}
                          >
                            {diff >= 0 ? `+${diff.toLocaleString()}` : diff.toLocaleString()}床
                          </span>
                        </div>
                        <div className="text-xl font-black text-slate-900">{item.rep.toLocaleString()} 床</div>
                        <div className="text-[11px] text-slate-500">2025年必要病床数: {item.need.toLocaleString()} 床</div>
                        <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${item.bar}`}
                            style={{ width: `${Math.min(100, (item.rep / Math.max(item.rep, item.need, 1)) * 100)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
              <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    施設別 病床機能報告・外来機能報告一覧（全{bfrFacilities.length}施設・施設名クリックで地図表示）
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    近畿大学病院（令和7年11月堺市移転）の南河内圏域報告分も統合済
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleExcel}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Excelで一括出力
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-900 text-white">
                      <th className="py-2.5 px-3 text-left font-bold">区</th>
                      <th className="py-2.5 px-3 text-left font-bold">医療機関名</th>
                      <th className="py-2.5 px-2 text-right font-bold">高度急性</th>
                      <th className="py-2.5 px-2 text-right font-bold">急性期</th>
                      <th className="py-2.5 px-2 text-right font-bold">回復期</th>
                      <th className="py-2.5 px-2 text-right font-bold">慢性期</th>
                      <th className="py-2.5 px-2 text-right font-bold">救急車</th>
                      <th className="py-2.5 px-2 text-right font-bold">全身麻酔</th>
                      <th className="py-2.5 px-2 text-right font-bold">初診数</th>
                      <th className="py-2.5 px-2 text-right font-bold">紹介/逆紹介</th>
                      <th className="py-2.5 px-3 text-right font-bold">CT / MRI</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bfrFacilities.map((f) => {
                      const b = f.bed_func;
                      const o = f.outpatient;
                      return (
                        <tr key={f.code} className="hover:bg-blue-50/40">
                          <td className="py-2 px-3 font-bold text-slate-600 whitespace-nowrap">{f.ward}</td>
                          <td className="py-2 px-3">
                            <button
                              type="button"
                              onClick={() => onJumpFacility(f.code)}
                              className="font-bold text-blue-700 hover:underline text-left cursor-pointer"
                            >
                              {f.name}
                            </button>
                          </td>
                          <td className="py-2 px-2 text-right font-semibold text-red-700">{b?.highly_acute || '—'}</td>
                          <td className="py-2 px-2 text-right font-semibold text-orange-700">{b?.acute || '—'}</td>
                          <td className="py-2 px-2 text-right font-semibold text-emerald-700">{b?.recovery || '—'}</td>
                          <td className="py-2 px-2 text-right font-semibold text-blue-700">{b?.chronic || '—'}</td>
                          <td className="py-2 px-2 text-right">{b?.ambulance != null ? b.ambulance.toLocaleString() : '—'}</td>
                          <td className="py-2 px-2 text-right">
                            {b?.general_anesthesia != null ? b.general_anesthesia.toLocaleString() : '—'}
                          </td>
                          <td className="py-2 px-2 text-right">
                            {o?.first_visits != null ? o.first_visits.toLocaleString() : '—'}
                          </td>
                          <td className="py-2 px-2 text-right whitespace-nowrap">
                            {o?.referral_rate != null ? `${o.referral_rate}% / ${o.reverse_referral_rate ?? '—'}%` : '—'}
                          </td>
                          <td className="py-2 px-3 text-right whitespace-nowrap">
                            {o ? `${o.ct_count} / ${o.mri_count}` : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* ==================== SUB-TAB 4: HAZARD BCP RISK ASSESSMENT ==================== */}
        {subTab === 'hazard_bcp' && (
          <div className="space-y-5">
            <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    災害BCP・ハザード想定区域内 医療機関自動判定（国土地理院公式タイル突合）
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    洪水浸水想定（想定最大規模）・津波浸水想定・土砂災害警戒区域に該当する全医科施設を抽出。病院・透析・有床診療所のBCP確認に活用できます。
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[11px] font-extrabold">
                  <span className="px-2.5 py-1 rounded-full bg-sky-50 text-sky-900 border border-sky-200">
                    洪水該当: {activeAll.filter((f) => f.hazard?.flood).length}施設
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-purple-50 text-purple-900 border border-purple-200">
                    津波該当: {activeAll.filter((f) => f.hazard?.tsunami).length}施設
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-900 border border-amber-200">
                    土砂該当: {activeAll.filter((f) => f.hazard?.landslide).length}施設
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-900 text-white">
                      <th className="py-2 px-3 text-left font-bold">行政区</th>
                      <th className="py-2 px-2.5 text-right font-bold">洪水浸水該当</th>
                      <th className="py-2 px-2.5 text-right font-bold">津波浸水該当</th>
                      <th className="py-2 px-2.5 text-right font-bold">うち病院</th>
                      <th className="py-2 px-2.5 text-right font-bold">うち有床診</th>
                      <th className="py-2 px-2.5 text-right font-bold">うち透析施設</th>
                      <th className="py-2 px-3 text-right font-bold">該当病床数計</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {WARD_ORDER.map((w) => {
                      const wh = hazardFacilities.filter((f) => f.ward === w);
                      return (
                        <tr key={w} className="hover:bg-rose-50/30">
                          <td className="py-2 px-3 font-extrabold text-slate-800">{w}</td>
                          <td className="py-2 px-2.5 text-right font-bold text-sky-800">
                            {wh.filter((f) => f.hazard?.flood).length}
                          </td>
                          <td className="py-2 px-2.5 text-right font-bold text-purple-800">
                            {wh.filter((f) => f.hazard?.tsunami).length}
                          </td>
                          <td className="py-2 px-2.5 text-right font-bold text-rose-700">
                            {wh.filter((f) => f.type === '病院').length}
                          </td>
                          <td className="py-2 px-2.5 text-right">{wh.filter((f) => f.type === '有床診療所').length}</td>
                          <td className="py-2 px-2.5 text-right font-bold text-teal-700">
                            {wh.filter((f) => f.tags.includes('dialysis')).length}
                          </td>
                          <td className="py-2 px-3 text-right font-extrabold">
                            {wh.reduce((s, f) => s + (f.total_beds || 0), 0).toLocaleString()}床
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
              <div className="px-5 py-3.5 border-b border-slate-100">
                <h3 className="text-sm font-extrabold text-slate-900">
                  ハザード想定区域内の医療機関一覧（病床数順・全{hazardFacilities.length}施設）
                </h3>
              </div>
              <div className="overflow-x-auto max-h-[480px]">
                <table className="w-full text-xs border-collapse">
                  <thead className="sticky top-0 bg-slate-100 text-slate-700 border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3 text-left font-bold">区</th>
                      <th className="py-2 px-3 text-left font-bold">医療機関名</th>
                      <th className="py-2 px-2.5 text-left font-bold">区分・病床</th>
                      <th className="py-2 px-2.5 text-left font-bold">洪水浸水</th>
                      <th className="py-2 px-2.5 text-left font-bold">津波浸水</th>
                      <th className="py-2 px-3 text-left font-bold">主要機能（救急・透析等）</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {hazardFacilities.slice(0, 120).map((f) => (
                      <tr key={f.code} className="hover:bg-rose-50/30">
                        <td className="py-2 px-3 font-bold text-slate-600">{f.ward}</td>
                        <td className="py-2 px-3">
                          <button
                            type="button"
                            onClick={() => onJumpFacility(f.code)}
                            className="font-bold text-blue-700 hover:underline text-left cursor-pointer"
                          >
                            {f.name}
                          </button>
                        </td>
                        <td className="py-2 px-2.5 whitespace-nowrap">
                          {f.type}
                          {f.total_beds > 0 ? ` (${f.total_beds}床)` : ''}
                        </td>
                        <td className="py-2 px-2.5 font-bold text-sky-800">{f.hazard?.flood || '—'}</td>
                        <td className="py-2 px-2.5 font-bold text-purple-800">{f.hazard?.tsunami || '—'}</td>
                        <td className="py-2 px-3 text-[11px] text-slate-600">{(f.labels || []).slice(0, 3).join('／') || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* ==================== SUB-TAB 5: DPC CLINICAL DISCHARGE PERFORMANCE ==================== */}
        {subTab === 'dpc' && (
          <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
            <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  厚労省 DPC退院患者調査 疾患別（MDC）診療実績（全{dpcFacilities.length}病院）
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  令和5年度 DPC退院患者調査（MDC別医療機関別件数）より。5疾病6事業の実態ベース評価に活用できます。
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-900 text-white">
                    <th className="py-2.5 px-3 text-left font-bold">区</th>
                    <th className="py-2.5 px-3 text-left font-bold">病院名</th>
                    <th className="py-2.5 px-2 text-right font-bold">年間退院計</th>
                    <th className="py-2.5 px-2 text-right font-bold">うち手術</th>
                    <th className="py-2.5 px-2 text-right font-bold">神経・脳</th>
                    <th className="py-2.5 px-2 text-right font-bold">循環器</th>
                    <th className="py-2.5 px-2 text-right font-bold">呼吸器</th>
                    <th className="py-2.5 px-2 text-right font-bold">消化器</th>
                    <th className="py-2.5 px-2 text-right font-bold">整形・筋骨</th>
                    <th className="py-2.5 px-2 text-right font-bold">産婦・小児</th>
                    <th className="py-2.5 px-3 text-right font-bold">外傷・熱傷</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dpcFacilities.map((f) => {
                    const d = f.dpc!;
                    return (
                      <tr key={f.code} className="hover:bg-sky-50/40">
                        <td className="py-2 px-3 font-bold text-slate-600 whitespace-nowrap">{f.ward}</td>
                        <td className="py-2 px-3">
                          <button
                            type="button"
                            onClick={() => onJumpFacility(f.code)}
                            className="font-bold text-blue-700 hover:underline text-left cursor-pointer"
                          >
                            {f.name}
                          </button>
                        </td>
                        <td className="py-2 px-2 text-right font-extrabold text-slate-900">{d.total.toLocaleString()}</td>
                        <td className="py-2 px-2 text-right font-bold text-indigo-700">{d.surgery.toLocaleString()}</td>
                        <td className="py-2 px-2 text-right">{d.neuro.toLocaleString()}</td>
                        <td className="py-2 px-2 text-right">{d.cardio.toLocaleString()}</td>
                        <td className="py-2 px-2 text-right">{d.resp.toLocaleString()}</td>
                        <td className="py-2 px-2 text-right">{d.digest.toLocaleString()}</td>
                        <td className="py-2 px-2 text-right">{d.ortho.toLocaleString()}</td>
                        <td className="py-2 px-2 text-right">{d.obgyn_ped.toLocaleString()}</td>
                        <td className="py-2 px-3 text-right">{d.trauma.toLocaleString()}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* ==================== SUB-TAB 6: REGIONAL COMPREHENSIVE CARE ==================== */}
        {subTab === 'community' && (
          <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
            <div className="px-5 py-3.5 border-b border-slate-100">
              <h3 className="text-sm font-extrabold text-slate-900">
                地域包括ケア資源バランス（医科在宅診 × 調剤薬局 × 訪問看護 × 在宅歯科）
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                近畿厚生局（薬局・歯科＋在宅施設基準）および厚労省介護サービス情報公表（訪問看護ステーション）を7区別に統合。マップ右上の「ハザード・レイヤー」から地図上に重ね合わせ可能です。
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-900 text-white">
                    <th className="py-2.5 px-3 text-left font-bold">行政区</th>
                    <th className="py-2.5 px-2.5 text-right font-bold">65歳以上人口</th>
                    <th className="py-2.5 px-2.5 text-right font-bold">在宅支援診(医科)</th>
                    <th className="py-2.5 px-2.5 text-right font-bold">調剤薬局計</th>
                    <th className="py-2.5 px-2.5 text-right font-bold text-emerald-300">うち在宅薬局</th>
                    <th className="py-2.5 px-2.5 text-right font-bold text-pink-300">訪問看護ST</th>
                    <th className="py-2.5 px-2.5 text-right font-bold">歯科診療所計</th>
                    <th className="py-2.5 px-3 text-right font-bold text-amber-300">うち在宅歯科</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {WARD_ORDER.map((w) => {
                    const cw = meta.communityCareSummary?.wards?.[w];
                    const pop65 = wardPopMap[w]?.age_65_plus;
                    const homeClinics = activeAll.filter(
                      (f) => f.ward === w && f.tags.includes('home_support_clinic')
                    ).length;
                    return (
                      <tr key={w} className="hover:bg-emerald-50/30">
                        <td className="py-2.5 px-3 font-extrabold text-slate-800">{w}</td>
                        <td className="py-2.5 px-2.5 text-right text-slate-600">{pop65 ? pop65.toLocaleString() : '—'}</td>
                        <td className="py-2.5 px-2.5 text-right font-bold text-blue-700">{homeClinics}</td>
                        <td className="py-2.5 px-2.5 text-right">{cw?.pharmacy ?? '—'}</td>
                        <td className="py-2.5 px-2.5 text-right font-bold text-emerald-700">{cw?.home_pharmacy ?? '—'}</td>
                        <td className="py-2.5 px-2.5 text-right font-bold text-pink-700">{cw?.visiting_nurse ?? '—'}</td>
                        <td className="py-2.5 px-2.5 text-right">{cw?.dental ?? '—'}</td>
                        <td className="py-2.5 px-3 text-right font-bold text-amber-700">{cw?.home_dental ?? '—'}</td>
                      </tr>
                    );
                  })}
                  {meta.communityCareSummary && (
                    <tr className="bg-slate-100 font-extrabold text-slate-900 border-t-2 border-slate-300">
                      <td className="py-2.5 px-3">堺市合計</td>
                      <td className="py-2.5 px-2.5 text-right">{cityPop ? cityPop.age_65_plus.toLocaleString() : '—'}</td>
                      <td className="py-2.5 px-2.5 text-right text-blue-800">
                        {activeAll.filter((f) => f.tags.includes('home_support_clinic')).length}
                      </td>
                      <td className="py-2.5 px-2.5 text-right">{meta.communityCareSummary.total.pharmacy}</td>
                      <td className="py-2.5 px-2.5 text-right text-emerald-800">
                        {meta.communityCareSummary.total.home_pharmacy}
                      </td>
                      <td className="py-2.5 px-2.5 text-right text-pink-800">
                        {meta.communityCareSummary.total.visiting_nurse}
                      </td>
                      <td className="py-2.5 px-2.5 text-right">{meta.communityCareSummary.total.dental}</td>
                      <td className="py-2.5 px-3 text-right text-amber-800">
                        {meta.communityCareSummary.total.home_dental}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* ==================== SUB-TAB 7: 2040 FUTURE POPULATION PROJECTION ==================== */}
        {subTab === 'future2040' && (
          <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
            <div className="px-5 py-3.5 border-b border-slate-100">
              <h3 className="text-sm font-extrabold text-slate-900">
                2040年 新たな地域医療構想に向けた行政区別 将来推計人口・需給ギャップ（社人研 令和5年推計）
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                2025年→2040年の総人口・75歳以上（後期高齢者）・年少人口（0〜14歳）の変化率と、現在の医療資源（病床・在宅支援診）の対比。
              </p>
            </div>
            {!meta.futurePopulation ? (
              <div className="p-8 text-center text-xs text-slate-400">将来推計データを読み込み中です</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-900 text-white">
                      <th className="py-2.5 px-3 text-left font-bold">行政区</th>
                      <th className="py-2.5 px-2 text-right font-bold">2025年総人口</th>
                      <th className="py-2.5 px-2 text-right font-bold">2040年総人口</th>
                      <th className="py-2.5 px-2 text-right font-bold">総人口変化</th>
                      <th className="py-2.5 px-2 text-right font-bold">2025年 75歳+</th>
                      <th className="py-2.5 px-2 text-right font-bold">2040年 75歳+</th>
                      <th className="py-2.5 px-2 text-right font-bold text-amber-300">75歳+増減</th>
                      <th className="py-2.5 px-2 text-right font-bold">2040年高齢化率</th>
                      <th className="py-2.5 px-3 text-right font-bold text-sky-300">2040年 0-14歳増減</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(['堺市全体', ...WARD_ORDER] as const).map((w) => {
                      const d25 = meta.futurePopulation?.wards?.[w]?.['2025'];
                      const d40 = meta.futurePopulation?.wards?.[w]?.['2040'];
                      if (!d25 || !d40) return null;
                      const totPct = (((d40.total - d25.total) / d25.total) * 100).toFixed(1);
                      const p75Diff = d40.age_75_plus - d25.age_75_plus;
                      const p75Pct = (((p75Diff) / d25.age_75_plus) * 100).toFixed(1);
                      const p014Pct = (((d40.age_0_14 - d25.age_0_14) / d25.age_0_14) * 100).toFixed(1);
                      const isTotal = w === '堺市全体';
                      return (
                        <tr
                          key={w}
                          className={isTotal ? 'bg-blue-50/80 font-extrabold border-b-2 border-blue-200' : 'hover:bg-slate-50'}
                        >
                          <td className="py-2.5 px-3 font-extrabold text-slate-900">{w}</td>
                          <td className="py-2.5 px-2 text-right">{d25.total.toLocaleString()}</td>
                          <td className="py-2.5 px-2 text-right">{d40.total.toLocaleString()}</td>
                          <td className="py-2.5 px-2 text-right text-slate-600">{Number(totPct) >= 0 ? `+${totPct}%` : `${totPct}%`}</td>
                          <td className="py-2.5 px-2 text-right">{d25.age_75_plus.toLocaleString()}</td>
                          <td className="py-2.5 px-2 text-right font-bold">{d40.age_75_plus.toLocaleString()}</td>
                          <td
                            className={`py-2.5 px-2 text-right font-extrabold ${
                              p75Diff >= 0 ? 'text-rose-700' : 'text-emerald-700'
                            }`}
                          >
                            {p75Diff >= 0 ? `+${p75Diff.toLocaleString()}` : p75Diff.toLocaleString()} ({Number(p75Pct) >= 0 ? `+${p75Pct}%` : `${p75Pct}%`})
                          </td>
                          <td className="py-2.5 px-2 text-right font-bold text-indigo-800">{d40.aging_rate}%</td>
                          <td className="py-2.5 px-3 text-right text-sky-800 font-bold">
                            {Number(p014Pct) >= 0 ? `+${p014Pct}%` : `${p014Pct}%`}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* ==================== SUB-TAB 8: MONTHLY DIFF & HISTORY ==================== */}
        {subTab === 'history' && (
          <div className="space-y-5">
            <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
              <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">月次更新 推移・差分ログ（GitHub Actions自動蓄積）</h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    毎月1日の近畿厚生局データ自動更新時に、新規開業・廃止・休止/再開・移転・病床増減を自動で記録します。
                  </p>
                </div>
                {history && (
                  <button
                    type="button"
                    onClick={() => {
                      exportHistoryDiffCsv(history);
                      onToast('月次差分ログCSVをダウンロードしました');
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    月次差分CSV
                  </button>
                )}
              </div>

              {!history || history.snapshots.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">履歴データはまだ蓄積されていません</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                        <th className="py-2.5 px-4 text-left font-bold">更新日</th>
                        <th className="py-2.5 px-3 text-left font-bold">基準時点</th>
                        <th className="py-2.5 px-3 text-right font-bold">総施設</th>
                        <th className="py-2.5 px-3 text-right font-bold">病院</th>
                        <th className="py-2.5 px-3 text-right font-bold">診療所</th>
                        <th className="py-2.5 px-3 text-right font-bold">休止中</th>
                        <th className="py-2.5 px-3 text-right font-bold">総病床数</th>
                        <th className="py-2.5 px-4 text-right font-bold">新規/廃止/変更</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {[...history.snapshots].reverse().map((snap) => (
                        <tr key={snap.updatedAt} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4 font-bold text-slate-900">{snap.updatedAt}</td>
                          <td className="py-2.5 px-3 text-slate-700">{snap.versionLabel}</td>
                          <td className="py-2.5 px-3 text-right font-extrabold">{snap.totals.total}</td>
                          <td className="py-2.5 px-3 text-right">{snap.totals.hospitals}</td>
                          <td className="py-2.5 px-3 text-right">{snap.totals.clinics}</td>
                          <td className="py-2.5 px-3 text-right text-amber-700 font-bold">{snap.totals.suspended}</td>
                          <td className="py-2.5 px-3 text-right font-semibold">{snap.totals.totalBeds.toLocaleString()}</td>
                          <td className="py-2.5 px-4 text-right">
                            <span className="text-emerald-700 font-bold">+{snap.diff.added.length}</span>
                            {' / '}
                            <span className="text-red-700 font-bold">-{snap.diff.removed.length}</span>
                            {' / '}
                            <span className="text-blue-700 font-bold">
                              Δ{snap.diff.statusChanged.length + snap.diff.moved.length + snap.diff.bedsChanged.length}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Latest Snapshot Diff Details */}
            {history && history.snapshots.length > 0 && (() => {
              const latest = history.snapshots[history.snapshots.length - 1];
              const d = latest.diff;
              const totalChanges =
                d.added.length +
                d.removed.length +
                d.statusChanged.length +
                d.moved.length +
                d.bedsChanged.length;
              return (
                <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3">
                  <h3 className="text-sm font-extrabold text-slate-900">
                    最新更新（{latest.updatedAt}）の個別異動明細
                  </h3>
                  {totalChanges === 0 ? (
                    <p className="text-xs text-slate-500">
                      この時点からの初回記録（または前回比で個別異動なし）です。次回の月次更新から新規開業・廃止・休止/再開・移転・病床変更が自動でリスト表示されます。
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      {d.added.length > 0 && (
                        <div className="border border-emerald-200 bg-emerald-50/50 rounded-xl p-3">
                          <div className="font-extrabold text-emerald-900 mb-1.5">新規開業・追加（{d.added.length}件）</div>
                          <ul className="space-y-1 text-slate-700">
                            {d.added.map((x) => (
                              <li key={x.code}>・{x.name}（{x.ward}・{x.type}）</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {d.removed.length > 0 && (
                        <div className="border border-red-200 bg-red-50/50 rounded-xl p-3">
                          <div className="font-extrabold text-red-900 mb-1.5">廃止・除外（{d.removed.length}件）</div>
                          <ul className="space-y-1 text-slate-700">
                            {d.removed.map((x) => (
                              <li key={x.code}>・{x.name}（{x.ward}・{x.type}）</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {d.statusChanged.length > 0 && (
                        <div className="border border-amber-200 bg-amber-50/50 rounded-xl p-3">
                          <div className="font-extrabold text-amber-900 mb-1.5">休止・再開（{d.statusChanged.length}件）</div>
                          <ul className="space-y-1 text-slate-700">
                            {d.statusChanged.map((x) => (
                              <li key={x.code}>・{x.name}（{x.from} → {x.to}）</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {d.bedsChanged.length > 0 && (
                        <div className="border border-blue-200 bg-blue-50/50 rounded-xl p-3">
                          <div className="font-extrabold text-blue-900 mb-1.5">病床数変更（{d.bedsChanged.length}件）</div>
                          <ul className="space-y-1 text-slate-700">
                            {d.bedsChanged.map((x) => (
                              <li key={x.code}>・{x.name}（{x.from}床 → {x.to}床）</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </section>
              );
            })()}
          </div>
        )}
      </div>
    </div>
  );
}
