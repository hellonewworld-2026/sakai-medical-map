import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  FileCheck2,
  PauseCircle,
  RotateCcw,
  School,
  Search,
  Stethoscope,
  X,
} from 'lucide-react';
import type { Facility, FilterState, SchoolDistrictMeta, StatusFilter } from '../types/medical';
import {
  ALL_CATEGORIES,
  badgeColorClasses,
  CATEGORY_GROUPS,
  computeTier,
  DEPT_GROUPS,
  getCategoryDef,
  TIER_STYLE_MAP,
  WARD_ORDER,
} from '../constants/categories';
import {
  formatDistanceJp,
  haversineMeters,
  HOURS_FILTER_OPTIONS,
  matchesCategories,
  matchesSpatialFilters,
  matchesStatus,
} from '../utils/filters';
import { MultiSchoolDistrictButton } from './MultiFilterPopover';

interface FilterSidebarProps {
  allFacilities: Facility[];
  filteredFacilities: Facility[];
  schoolDistricts?: SchoolDistrictMeta;
  filter: FilterState;
  wardCounts: Record<string, number>;
  standardsCatalog: string[];
  selectedCode: string | null;
  mobileOpen: boolean;
  collapsed?: boolean;
  onCloseMobile: () => void;
  onChangeFilter: (patch: Partial<FilterState>) => void;
  onSelectWard: (ward: string) => void;
  onResetFilters: () => void;
  onSelectFacility: (code: string) => void;
}

const ACCENT_ACTIVE: Record<string, string> = {
  slate: 'bg-slate-800 border-slate-800 text-white',
  red: 'bg-red-600 border-red-600 text-white',
  indigo: 'bg-indigo-600 border-indigo-600 text-white',
  blue: 'bg-blue-700 border-blue-700 text-white',
  teal: 'bg-teal-600 border-teal-600 text-white',
};

export function FilterSidebar({
  allFacilities,
  filteredFacilities,
  schoolDistricts,
  filter,
  wardCounts,
  standardsCatalog,
  selectedCode,
  mobileOpen,
  collapsed = false,
  onCloseMobile,
  onChangeFilter,
  onSelectWard,
  onResetFilters,
  onSelectFacility,
}: FilterSidebarProps) {
  const [showAllDepts, setShowAllDepts] = useState(false);
  const [showFuncCats, setShowFuncCats] = useState(true);
  const [showStdSearch, setShowStdSearch] = useState(false);
  const [stdQuery, setStdQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(80);

  // Status counts in current ward + spatial filter
  const statusCounts = useMemo(() => {
    const inWard = allFacilities.filter(
      (f) => (filter.selectedWard === 'all' || f.ward === filter.selectedWard) && matchesSpatialFilters(f, filter)
    );
    const suspended = inWard.filter((f) => f.status === '休止').length;
    return {
      all: inWard.length,
      active: inWard.length - suspended,
      suspended,
    };
  }, [allFacilities, filter]);

  // Base set matching current ward + status + spatial + category (for department chip counts)
  const deptCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const g of DEPT_GROUPS) counts[g.key] = 0;
    for (const f of allFacilities) {
      if (!matchesStatus(f, filter.statusFilter, filter.categoryKeys)) continue;
      if (!matchesSpatialFilters(f, filter)) continue;
      if (filter.selectedWard !== 'all' && f.ward !== filter.selectedWard) continue;
      if (!matchesCategories(f, filter.categoryKeys, filter.categoryMatchMode)) continue;
      for (const dg of f.dept_groups || []) {
        if (counts[dg] !== undefined) counts[dg]++;
      }
    }
    return counts;
  }, [allFacilities, filter]);

  // Hours & online counts
  const hoursCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const opt of HOURS_FILTER_OPTIONS) map[opt.key] = 0;
    for (const f of allFacilities) {
      if (!matchesStatus(f, filter.statusFilter, filter.categoryKeys)) continue;
      if (!matchesSpatialFilters(f, filter)) continue;
      if (filter.selectedWard !== 'all' && f.ward !== filter.selectedWard) continue;
      const flags = f.hours_flags || [];
      if (flags.includes('night')) map.night++;
      if (flags.includes('sat_am')) map.sat_am++;
      if (flags.includes('sat_pm')) map.sat_pm++;
      if (flags.includes('sun_hol')) map.sun_hol++;
      if (f.tags.includes('online_care')) map.online_care++;
      if (f.tags.includes('after_hours')) map.after_hours++;
    }
    return map;
  }, [allFacilities, filter]);

  // Full 675 facility-standards counts
  const stdCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const f of allFacilities) {
      if (!matchesStatus(f, filter.statusFilter, filter.categoryKeys)) continue;
      if (filter.selectedWard !== 'all' && f.ward !== filter.selectedWard) continue;
      for (const id of f.std_ids || []) {
        counts.set(id, (counts.get(id) || 0) + 1);
      }
    }
    return counts;
  }, [allFacilities, filter.statusFilter, filter.categoryKeys, filter.selectedWard]);

  const matchingStandards = useMemo(() => {
    const q = stdQuery.trim().toLowerCase();
    const list: { id: number; name: string; count: number }[] = [];
    for (let i = 0; i < standardsCatalog.length; i++) {
      const name = standardsCatalog[i];
      if (q && !name.toLowerCase().includes(q)) continue;
      const count = stdCounts.get(i) || 0;
      if (count > 0 || q) list.push({ id: i, name, count });
    }
    list.sort((a, b) => b.count - a.count);
    return list.slice(0, 40);
  }, [standardsCatalog, stdQuery, stdCounts]);

  // Base set matching current ward + status + spatial + dept filter (for category chip counts)
  const catCounts = useMemo(() => {
    const baseAllStatus = allFacilities.filter((f) => {
      if (!matchesSpatialFilters(f, filter)) return false;
      if (filter.selectedWard !== 'all' && f.ward !== filter.selectedWard) return false;
      if (filter.selectedDeptGroups.length > 0) {
        const gs = f.dept_groups || [];
        return filter.deptMatchMode === 'AND'
          ? filter.selectedDeptGroups.every((g) => gs.includes(g))
          : filter.selectedDeptGroups.some((g) => gs.includes(g));
      }
      return true;
    });
    const baseWithStatus = baseAllStatus.filter((f) => matchesStatus(f, filter.statusFilter));
    const map: Record<string, number> = {};
    for (const c of ALL_CATEGORIES) {
      map[c.key] = c.key === 'suspended' ? baseAllStatus.filter(c.match).length : baseWithStatus.filter(c.match).length;
    }
    return map;
  }, [allFacilities, filter]);

  const activeCategoryKeys = filter.categoryKeys.filter((k) => k && k !== 'all');

  const toggleCategory = (key: string) => {
    if (key === 'all') {
      const patch: Partial<FilterState> = { categoryKeys: [] };
      if (activeCategoryKeys.includes('suspended') && filter.statusFilter === 'suspended') {
        patch.statusFilter = 'all';
      }
      onChangeFilter(patch);
      setVisibleLimit(80);
      return;
    }
    const exists = activeCategoryKeys.includes(key);
    const next = exists ? activeCategoryKeys.filter((k) => k !== key) : [...activeCategoryKeys, key];
    const patch: Partial<FilterState> = { categoryKeys: next };
    if (!exists && key === 'suspended') {
      patch.statusFilter = 'suspended';
    } else if (exists && key === 'suspended' && filter.statusFilter === 'suspended') {
      patch.statusFilter = 'all';
    }
    onChangeFilter(patch);
    setVisibleLimit(80);
  };

  const toggleDept = (key: string) => {
    const cur = filter.selectedDeptGroups;
    const next = cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key];
    onChangeFilter({ selectedDeptGroups: next });
    setVisibleLimit(80);
  };

  const toggleHours = (key: string) => {
    const cur = filter.hoursFilters || [];
    const next = cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key];
    onChangeFilter({ hoursFilters: next });
    setVisibleLimit(80);
  };

  const handleStatusChange = (st: StatusFilter) => {
    const patch: Partial<FilterState> = { statusFilter: st };
    if (st === 'active' && activeCategoryKeys.includes('suspended')) {
      patch.categoryKeys = activeCategoryKeys.filter((k) => k !== 'suspended');
    }
    onChangeFilter(patch);
    setVisibleLimit(80);
  };

  const totalWardMatched = Object.values(wardCounts).reduce((a, b) => a + b, 0);
  const displayedDepts = showAllDepts ? DEPT_GROUPS : DEPT_GROUPS.slice(0, 14);
  const activeSchools = filter.selectedSchoolDistricts || [];
  const hasActiveFilter =
    filter.selectedWard !== 'all' ||
    activeSchools.length > 0 ||
    activeCategoryKeys.length > 0 ||
    filter.statusFilter !== 'all' ||
    filter.selectedDeptGroups.length > 0 ||
    (filter.hoursFilters && filter.hoursFilters.length > 0) ||
    filter.selectedStandardId !== null ||
    filter.searchQuery.trim() !== '' ||
    Boolean(filter.boundsFilter) ||
    Boolean(filter.radiusFilter);

  const shownRows = filteredFacilities.slice(0, visibleLimit);

  return (
    <>
      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 bg-slate-900/40 z-40"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`no-print fixed lg:static left-0 right-0 bottom-14 lg:bottom-auto h-[80dvh] lg:h-full ${
          collapsed ? 'lg:hidden' : 'lg:w-[395px] xl:w-[415px]'
        } bg-white lg:border-r border-slate-200 rounded-t-2xl lg:rounded-none shadow-2xl lg:shadow-none flex flex-col z-50 lg:z-10 transition-transform duration-200 ${
          mobileOpen ? 'translate-y-0' : 'translate-y-[115%] lg:translate-y-0'
        }`}
      >
        {/* Mobile Sheet Header */}
        <div className="lg:hidden flex items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-100 shrink-0">
          <div className="text-sm font-extrabold text-slate-900 truncate">絞り込み検索</div>
          <button
            type="button"
            onClick={onCloseMobile}
            className="px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            地図を見る ({filteredFacilities.length})
          </button>
        </div>

        {/* Scrollable Filter Controls */}
        <div className="p-3 border-b border-slate-200 bg-slate-50/90 max-h-[58%] overflow-y-auto shrink-0 space-y-2.5">
          {/* Free-text search */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={filter.searchQuery}
              onChange={(e) => {
                onChangeFilter({ searchQuery: e.target.value });
                setVisibleLimit(80);
              }}
              placeholder="施設名・診療科・校区・休止・住所・施設基準で検索..."
              className="w-full pl-9 pr-8 py-2 text-xs lg:text-[13px] bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            />
            {filter.searchQuery && (
              <button
                type="button"
                onClick={() => onChangeFilter({ searchQuery: '' })}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                aria-label="検索語をクリア"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Result Count & 3-Way Status Filter (All / Active / Suspended) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-extrabold text-blue-700 text-xs">
                {filteredFacilities.length.toLocaleString()}件 表示中
              </span>
              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="inline-flex items-center gap-1 text-slate-600 hover:text-blue-700 font-bold cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  条件リセット
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-1 bg-slate-200/70 p-0.5 rounded-xl" role="group" aria-label="稼働状況フィルター">
              {(
                [
                  { id: 'all', label: 'すべて(休止含)', count: statusCounts.all },
                  { id: 'active', label: '現存のみ', count: statusCounts.active },
                  { id: 'suspended', label: '休止のみ', count: statusCounts.suspended },
                ] as const
              ).map((item) => {
                const active = filter.statusFilter === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleStatusChange(item.id)}
                    className={`py-1.5 px-1.5 rounded-lg text-[10.5px] font-bold transition cursor-pointer flex items-center justify-center gap-1 ${
                      active
                        ? item.id === 'suspended'
                          ? 'bg-amber-600 text-white shadow-xs'
                          : 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {item.id === 'suspended' && <PauseCircle className="w-3 h-3 shrink-0" />}
                    <span className="truncate">{item.label}</span>
                    <span className="opacity-75 text-[9.5px]">{item.count}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Ward Filter */}
          <div>
            <div className="text-[11px] font-bold text-slate-500 mb-1">行政区（堺市全7区）</div>
            <div className="flex flex-wrap gap-1">
              {(['all', ...WARD_ORDER] as const).map((w) => {
                const cnt = w === 'all' ? totalWardMatched : wardCounts[w] ?? 0;
                const active = filter.selectedWard === w;
                return (
                  <button
                    key={w}
                    type="button"
                    onClick={() => {
                      onSelectWard(w);
                      setVisibleLimit(80);
                    }}
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                      active
                        ? 'bg-blue-700 border-blue-700 text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {w === 'all' ? '全体' : w}
                    <span className="ml-1 opacity-75 text-[10px]">{cnt}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* School District Filter */}
          <div className="bg-white border border-emerald-100 rounded-xl p-2.5 shadow-2xs space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-extrabold text-emerald-900 inline-flex items-center gap-1">
                <School className="w-3.5 h-3.5 text-emerald-600" />
                通学校区で探す（小・中学校区）
              </span>
              {activeSchools.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChangeFilter({ selectedSchoolDistricts: [] })}
                  className="text-[10px] font-bold text-red-700 hover:underline cursor-pointer"
                >
                  解除
                </button>
              )}
            </div>
            <MultiSchoolDistrictButton
              filter={filter}
              resultCount={filteredFacilities.length}
              schoolDistricts={schoolDistricts}
              allFacilities={allFacilities}
              onChangeFilter={(patch) => {
                onChangeFilter(patch);
                setVisibleLimit(80);
              }}
              fullWidth
            />
            {activeSchools.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-0.5">
                {activeSchools.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() =>
                      onChangeFilter({
                        selectedSchoolDistricts: activeSchools.filter((x) => x !== s),
                      })
                    }
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-900 border border-emerald-200 text-[10px] font-bold cursor-pointer hover:bg-emerald-200"
                  >
                    <span>{s}</span>
                    <X className="w-2.5 h-2.5" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Medical Departments Filter */}
          <div className="bg-white border border-blue-100 rounded-xl p-2.5 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
              <div className="flex items-center gap-1 text-[11px] font-extrabold text-blue-900">
                <Stethoscope className="w-3.5 h-3.5 text-blue-600" />
                <span>診療科で探す（複数可）</span>
              </div>
              <div className="flex items-center gap-1">
                <div className="inline-flex bg-slate-100 border border-slate-200 rounded-md p-0.5 text-[10px] font-extrabold">
                  <button
                    type="button"
                    onClick={() => onChangeFilter({ deptMatchMode: 'AND' })}
                    className={`px-1.5 py-0.5 rounded cursor-pointer ${
                      filter.deptMatchMode === 'AND' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    かつ(AND)
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeFilter({ deptMatchMode: 'OR' })}
                    className={`px-1.5 py-0.5 rounded cursor-pointer ${
                      filter.deptMatchMode === 'OR' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    または(OR)
                  </button>
                </div>
                {filter.selectedDeptGroups.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onChangeFilter({ selectedDeptGroups: [] })}
                    className="text-[10px] font-bold text-slate-500 hover:text-red-600 cursor-pointer"
                  >
                    解除
                  </button>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-1">
              {displayedDepts.map((g) => {
                const active = filter.selectedDeptGroups.includes(g.key);
                const cnt = deptCounts[g.key] ?? 0;
                return (
                  <button
                    key={g.key}
                    type="button"
                    onClick={() => toggleDept(g.key)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                      active
                        ? 'bg-blue-600 border-blue-600 text-white shadow-2xs'
                        : cnt === 0
                        ? 'bg-slate-50 border-slate-200 text-slate-400'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-blue-50 hover:border-blue-200'
                    }`}
                  >
                    {g.shortLabel}
                    <span className="ml-1 opacity-75 text-[10px]">{cnt}</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => setShowAllDepts((v) => !v)}
              className="mt-1.5 inline-flex items-center gap-1 text-[10.5px] font-bold text-blue-700 hover:underline cursor-pointer"
            >
              {showAllDepts ? (
                <>
                  <ChevronUp className="w-3 h-3" /> 主要診療科のみ表示
                </>
              ) : (
                <>
                  <ChevronDown className="w-3 h-3" /> すべての診療科を表示（全{DEPT_GROUPS.length}区分）
                </>
              )}
            </button>
          </div>

          {/* Opening Hours & Online Consultation Filters */}
          <div className="bg-white border border-emerald-100 rounded-xl p-2.5 shadow-2xs">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <div className="flex items-center gap-1 text-[11px] font-extrabold text-emerald-900">
                <Clock className="w-3.5 h-3.5 text-emerald-600" />
                <span>診療時間・オンライン対応（AND条件）</span>
              </div>
              {filter.hoursFilters && filter.hoursFilters.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChangeFilter({ hoursFilters: [] })}
                  className="text-[10px] font-bold text-slate-500 hover:text-red-600 cursor-pointer"
                >
                  解除
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1">
              {HOURS_FILTER_OPTIONS.map((opt) => {
                const active = (filter.hoursFilters || []).includes(opt.key);
                const cnt = hoursCounts[opt.key] ?? 0;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => toggleHours(opt.key)}
                    className={`px-2 py-1 rounded-lg text-[10.5px] font-bold border transition cursor-pointer ${
                      active
                        ? 'bg-emerald-600 border-emerald-600 text-white shadow-2xs'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-emerald-50 hover:border-emerald-200'
                    }`}
                  >
                    {opt.shortLabel}
                    <span className="ml-1 opacity-75 text-[9.5px]">{cnt}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Full 675 Facility Standards Search (Kinki Bureau) */}
          {standardsCatalog.length > 0 && (
            <div className="bg-white border border-violet-100 rounded-xl p-2.5 shadow-2xs">
              <button
                type="button"
                onClick={() => setShowStdSearch((v) => !v)}
                className="w-full flex items-center justify-between text-[11px] font-extrabold text-violet-900 cursor-pointer"
              >
                <span className="inline-flex items-center gap-1">
                  <FileCheck2 className="w-3.5 h-3.5 text-violet-600" />
                  <span>届出施設基準 詳細検索（全{standardsCatalog.length}種）</span>
                </span>
                {showStdSearch ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>

              {filter.selectedStandardId !== null && standardsCatalog[filter.selectedStandardId] && (
                <div className="mt-1.5 flex items-center justify-between gap-1.5 bg-violet-50 border border-violet-200 rounded-lg px-2 py-1 text-[10.5px] font-bold text-violet-900">
                  <span className="truncate">{standardsCatalog[filter.selectedStandardId]}</span>
                  <button
                    type="button"
                    onClick={() => onChangeFilter({ selectedStandardId: null })}
                    className="text-violet-500 hover:text-red-600 shrink-0 cursor-pointer"
                    aria-label="施設基準の選択を解除"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {showStdSearch && (
                <div className="mt-2 space-y-1.5">
                  <input
                    type="search"
                    value={stdQuery}
                    onChange={(e) => setStdQuery(e.target.value)}
                    placeholder="例: 特定集中治療室, 機能強化, 緩和ケア, 在宅..."
                    className="w-full px-2.5 py-1.5 text-[11px] bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-violet-500"
                  />
                  <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 border border-slate-100 rounded-lg">
                    {matchingStandards.length === 0 ? (
                      <div className="p-2 text-center text-[10.5px] text-slate-400">該当する基準がありません</div>
                    ) : (
                      matchingStandards.map((item) => {
                        const active = filter.selectedStandardId === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              onChangeFilter({ selectedStandardId: active ? null : item.id });
                              setVisibleLimit(80);
                            }}
                            className={`w-full text-left px-2 py-1.5 text-[10.5px] flex items-center justify-between gap-2 cursor-pointer ${
                              active ? 'bg-violet-600 text-white font-bold' : 'hover:bg-violet-50 text-slate-700'
                            }`}
                          >
                            <span className="truncate">{item.name}</span>
                            <span className={`shrink-0 text-[10px] font-bold ${active ? 'text-violet-100' : 'text-slate-400'}`}>
                              {item.count}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Functional / Designation Categories (Multi-select + AND/OR) */}
          <div className="bg-white border border-slate-200 rounded-xl p-2.5 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
              <button
                type="button"
                onClick={() => setShowFuncCats((v) => !v)}
                className="flex items-center gap-1 text-[11px] font-extrabold text-slate-800 cursor-pointer"
              >
                <span>
                  施設区分・指定機能（複数可
                  {activeCategoryKeys.length > 0 ? `: ${activeCategoryKeys.length}件` : ''}）
                </span>
                {showFuncCats ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
              <div className="flex items-center gap-1">
                <div className="inline-flex bg-slate-100 border border-slate-200 rounded-md p-0.5 text-[10px] font-extrabold">
                  <button
                    type="button"
                    onClick={() => onChangeFilter({ categoryMatchMode: 'AND' })}
                    className={`px-1.5 py-0.5 rounded cursor-pointer ${
                      filter.categoryMatchMode === 'AND'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    かつ(AND)
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeFilter({ categoryMatchMode: 'OR' })}
                    className={`px-1.5 py-0.5 rounded cursor-pointer ${
                      filter.categoryMatchMode === 'OR'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    または(OR)
                  </button>
                </div>
                {activeCategoryKeys.length > 0 && (
                  <button
                    type="button"
                    onClick={() => toggleCategory('all')}
                    className="text-[10px] font-bold text-slate-500 hover:text-red-600 cursor-pointer"
                  >
                    解除
                  </button>
                )}
              </div>
            </div>

            {activeCategoryKeys.length > 0 && (
              <div className="text-[10px] text-indigo-800 font-bold mb-1.5 truncate">
                選択中:{' '}
                {activeCategoryKeys
                  .map((k) => getCategoryDef(k).label)
                  .join(filter.categoryMatchMode === 'AND' ? ' かつ ' : ' または ')}
              </div>
            )}

            {showFuncCats && (
              <div className="space-y-2 mt-1.5">
                {CATEGORY_GROUPS.map((grp) => {
                  const defs = ALL_CATEGORIES.filter((c) => c.group === grp.key);
                  return (
                    <div key={grp.key}>
                      <div className="text-[10px] font-bold text-slate-400 mb-1">{grp.title}</div>
                      <div className="flex flex-wrap gap-1">
                        {defs.map((def) => {
                          const cnt = catCounts[def.key] ?? 0;
                          const active =
                            def.key === 'all'
                              ? activeCategoryKeys.length === 0
                              : activeCategoryKeys.includes(def.key);
                          return (
                            <button
                              key={def.key}
                              type="button"
                              onClick={() => toggleCategory(def.key)}
                              aria-pressed={active}
                              className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                                active
                                  ? def.key === 'suspended'
                                    ? 'bg-amber-600 border-amber-600 text-white'
                                    : ACCENT_ACTIVE[grp.accent]
                                  : cnt === 0
                                  ? 'bg-white/60 border-slate-200 text-slate-400'
                                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              {def.label}
                              <span className="ml-1 opacity-75 text-[10px]">{cnt}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Scrollable Facility List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {shownRows.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              該当する医療機関がありません。絞り込み条件を緩めてお試しください。
            </div>
          ) : (
            <>
              {shownRows.map((f) => {
                const st = TIER_STYLE_MAP[computeTier(f)];
                const isSel = selectedCode === f.code;
                const isSusp = f.status === '休止';
                return (
                  <button
                    key={f.code}
                    type="button"
                    onClick={() => {
                      onCloseMobile();
                      onSelectFacility(f.code);
                    }}
                    className={`w-full text-left px-3.5 py-2.5 transition cursor-pointer block ${
                      isSel
                        ? 'bg-blue-50 border-l-4 border-l-blue-700 pl-2.5'
                        : isSusp
                        ? 'bg-amber-50/40 hover:bg-amber-50'
                        : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <span
                        className="w-2.5 h-2.5 rounded-full mt-1.5 shrink-0"
                        style={{
                          backgroundColor: isSusp ? '#94a3b8' : st.fill,
                          outline: isSusp ? '2px solid #d97706' : undefined,
                        }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13px] font-bold text-slate-900 truncate">
                            {f.name}
                            {isSusp && (
                              <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 font-extrabold">
                                休止中
                              </span>
                            )}
                          </span>
                          <span className="flex items-center gap-1 shrink-0">
                            {filter.radiusFilter && (
                              <span className="text-[10px] font-extrabold bg-blue-100 text-blue-800 px-1.5 py-0.5 rounded">
                                {formatDistanceJp(
                                  haversineMeters(
                                    filter.radiusFilter.lat,
                                    filter.radiusFilter.lng,
                                    f.lat,
                                    f.lng
                                  )
                                )}
                              </span>
                            )}
                            <span className="text-[10px] font-bold bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                              {f.ward}
                            </span>
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          {f.address}
                          {f.total_beds > 0 ? ` ・ ${f.total_beds}床` : ''}
                        </div>
                        {f.departments.length > 0 && (
                          <div className="text-[10.5px] text-blue-700/90 font-medium truncate mt-0.5">
                            {f.departments.slice(0, 5).join('・')}
                            {f.departments.length > 5 ? ` 他${f.departments.length - 5}科` : ''}
                          </div>
                        )}
                        {f.labels.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {f.labels.slice(0, 3).map((l) => (
                              <span
                                key={l}
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${badgeColorClasses(l)}`}
                              >
                                {l}
                              </span>
                            ))}
                            {f.labels.length > 3 && (
                              <span className="text-[10px] text-slate-400">+{f.labels.length - 3}</span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}

              {filteredFacilities.length > visibleLimit && (
                <div className="p-3 text-center">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((n) => n + 100)}
                    className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                  >
                    さらに表示する（残り {filteredFacilities.length - visibleLimit}件）
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </aside>
    </>
  );
}
