import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  FileDown,
  FileSpreadsheet,
  Globe,
  MapPin,
  Phone,
  Scale,
  School,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { Facility, FilterState, SchoolDistrictMeta } from '../types/medical';
import {
  badgeColorClasses,
  DEPT_GROUP_MAP,
  getCategoryDef,
  labelToCategoryKey,
  WARD_ORDER,
} from '../constants/categories';
import {
  MultiCategoryButton,
  MultiDepartmentButton,
  MultiSchoolDistrictButton,
} from './MultiFilterPopover';

interface ListViewProps {
  facilities: Facility[];
  allFacilities: Facility[];
  schoolDistricts?: SchoolDistrictMeta;
  filter: FilterState;
  wardCounts: Record<string, number>;
  compareCodes: string[];
  onChangeFilter: (patch: Partial<FilterState>) => void;
  onSelectWard: (ward: string) => void;
  onGotoMapFacility: (code: string) => void;
  onGotoMapWithFilter: () => void;
  onToggleCompare: (code: string) => void;
  onOpenExport: () => void;
  onDownloadCsv: (rows: Facility[]) => void;
  onDownloadExcel: () => void;
  onDownloadGeoJson: (rows: Facility[]) => void;
}

export function ListView({
  facilities,
  allFacilities,
  schoolDistricts,
  filter,
  wardCounts,
  compareCodes,
  onChangeFilter,
  onSelectWard,
  onGotoMapFacility,
  onGotoMapWithFilter,
  onToggleCompare,
  onOpenExport,
  onDownloadCsv,
  onDownloadExcel,
  onDownloadGeoJson,
}: ListViewProps) {
  const [pageSize, setPageSize] = useState(100);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const totalWardMatched = Object.values(wardCounts).reduce((a, b) => a + b, 0);
  const visible = facilities.slice(0, pageSize);

  const activeCatKeys = filter.categoryKeys.filter((k) => k && k !== 'all');
  const activeSchools = filter.selectedSchoolDistricts || [];
  const activeFilterCount =
    activeCatKeys.length +
    filter.selectedDeptGroups.length +
    activeSchools.length +
    (filter.statusFilter !== 'all' ? 1 : 0);

  const handlePatchAndResetPage = (patch: Partial<FilterState>) => {
    onChangeFilter(patch);
    setPageSize(100);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 min-w-0 w-full overflow-hidden bg-slate-50">
      {/* Toolbar */}
      <div className="bg-white border-b border-slate-200 px-3 lg:px-5 py-2.5 lg:py-3 space-y-2 shrink-0 min-w-0 w-full">
        {/* Mobile Compact Row 1: Search + Count + Filter/Export Drawer Toggle */}
        <div className="flex lg:hidden items-center gap-1.5 min-w-0">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={filter.searchQuery}
              onChange={(e) => onChangeFilter({ searchQuery: e.target.value })}
              placeholder="施設名・診療科・校区・住所..."
              className="w-full min-w-0 pl-8 pr-2.5 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
            />
          </div>
          <span className="px-2 py-1.5 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-extrabold whitespace-nowrap shrink-0">
            {facilities.length.toLocaleString()}件
          </span>
          <button
            type="button"
            onClick={() => setMobileToolsOpen((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer ${
              mobileToolsOpen || activeFilterCount > 0
                ? 'bg-blue-700 border-blue-700 text-white'
                : 'bg-slate-50 border-slate-300 text-slate-700'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>絞込{activeFilterCount > 0 ? `(${activeFilterCount})` : ''}</span>
            {mobileToolsOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        </div>

        {/* Mobile Expandable Multi-Select Filters & Export Buttons */}
        {mobileToolsOpen && (
          <div className="lg:hidden space-y-2 pt-1.5 border-t border-slate-100">
            <div className="flex flex-wrap items-center gap-1.5">
              <MultiSchoolDistrictButton
                filter={filter}
                resultCount={facilities.length}
                schoolDistricts={schoolDistricts}
                allFacilities={allFacilities}
                onChangeFilter={handlePatchAndResetPage}
              />
              <MultiCategoryButton
                filter={filter}
                resultCount={facilities.length}
                onChangeFilter={handlePatchAndResetPage}
              />
              <MultiDepartmentButton
                filter={filter}
                resultCount={facilities.length}
                onChangeFilter={handlePatchAndResetPage}
              />
              <select
                value={filter.statusFilter}
                onChange={(e) => {
                  const st = e.target.value as FilterState['statusFilter'];
                  const patch: Partial<FilterState> = { statusFilter: st };
                  if (st === 'active' && activeCatKeys.includes('suspended')) {
                    patch.categoryKeys = activeCatKeys.filter((k) => k !== 'suspended');
                  }
                  handlePatchAndResetPage(patch);
                }}
                aria-label="稼働状況選択"
                className="px-2 py-2 rounded-lg border border-amber-200 bg-amber-50/60 text-xs font-bold text-amber-900"
              >
                <option value="all">すべて（休止含）</option>
                <option value="active">現存のみ</option>
                <option value="suspended">休止のみ</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={onGotoMapWithFilter}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-700 text-white text-[11px] font-bold cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5" />
                地図で見る
              </button>
              <button
                type="button"
                onClick={() => onDownloadCsv(facilities)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-300 text-[11px] font-bold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
              <button
                type="button"
                onClick={onDownloadExcel}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-300 text-[11px] font-bold cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Excel
              </button>
              <button
                type="button"
                onClick={() => onDownloadGeoJson(facilities)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-50 text-sky-800 border border-sky-300 text-[11px] font-bold cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5" />
                GeoJSON
              </button>
              <button
                type="button"
                onClick={onOpenExport}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-[11px] font-bold cursor-pointer"
              >
                <FileDown className="w-3.5 h-3.5" />
                PDF/PPTX
              </button>
            </div>
          </div>
        )}

        {/* Desktop Full Toolbar */}
        <div className="hidden lg:flex flex-wrap items-center gap-2 min-w-0">
          <MultiSchoolDistrictButton
            filter={filter}
            resultCount={facilities.length}
            schoolDistricts={schoolDistricts}
            allFacilities={allFacilities}
            onChangeFilter={handlePatchAndResetPage}
          />

          <MultiCategoryButton
            filter={filter}
            resultCount={facilities.length}
            onChangeFilter={handlePatchAndResetPage}
          />

          <MultiDepartmentButton
            filter={filter}
            resultCount={facilities.length}
            onChangeFilter={handlePatchAndResetPage}
          />

          <select
            value={filter.statusFilter}
            onChange={(e) => {
              const st = e.target.value as FilterState['statusFilter'];
              const patch: Partial<FilterState> = { statusFilter: st };
              if (st === 'active' && activeCatKeys.includes('suspended')) {
                patch.categoryKeys = activeCatKeys.filter((k) => k !== 'suspended');
              }
              handlePatchAndResetPage(patch);
            }}
            aria-label="稼働状況選択"
            className="px-2.5 py-2 rounded-xl border border-amber-200 bg-amber-50/60 text-xs font-bold text-amber-900 max-w-full"
          >
            <option value="all">状況: すべて（休止含）</option>
            <option value="active">状況: 現存のみ</option>
            <option value="suspended">状況: 休止のみ</option>
          </select>

          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={filter.searchQuery}
              onChange={(e) => onChangeFilter({ searchQuery: e.target.value })}
              placeholder="施設名・診療科・校区・休止・住所で絞り込み..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
            />
          </div>

          <span className="px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-xs font-extrabold whitespace-nowrap">
            {facilities.length.toLocaleString()}件
          </span>

          <div className="flex flex-wrap items-center gap-1.5 ml-auto">
            <button
              type="button"
              onClick={onGotoMapWithFilter}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5" />
              地図で見る
            </button>
            <button
              type="button"
              onClick={() => onDownloadCsv(facilities)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 text-xs font-bold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
            <button
              type="button"
              onClick={onDownloadExcel}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 text-xs font-bold cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Excel
            </button>
            <button
              type="button"
              onClick={() => onDownloadGeoJson(facilities)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-300 text-xs font-bold cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5" />
              GeoJSON
            </button>
            <button
              type="button"
              onClick={onOpenExport}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              PDF/PPTX
            </button>
          </div>
        </div>

        {/* Ward Filter Pills (horizontally scrollable inside bounded width) */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar min-w-0 w-full pb-0.5">
          {(['all', ...WARD_ORDER] as const).map((w) => {
            const cnt = w === 'all' ? totalWardMatched : wardCounts[w] ?? 0;
            const active = filter.selectedWard === w;
            return (
              <button
                key={w}
                type="button"
                onClick={() => onSelectWard(w)}
                className={`px-2.5 py-1 rounded-lg text-[11.5px] lg:text-xs font-bold border whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {w === 'all' ? '全区' : w} ({cnt})
              </button>
            );
          })}
        </div>

        {/* Active Compound Filter Chips */}
        {(activeSchools.length > 0 || activeCatKeys.length > 0 || filter.selectedDeptGroups.length > 0) && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] pt-0.5">
            {activeSchools.length > 0 && (
              <div className="inline-flex flex-wrap items-center gap-1">
                <span className="font-extrabold text-emerald-800">
                  {filter.schoolDistrictType === 'junior_high' ? '中学校区' : '小学校区'}:
                </span>
                {activeSchools.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() =>
                      handlePatchAndResetPage({
                        selectedSchoolDistricts: activeSchools.filter((x) => x !== s),
                      })
                    }
                    className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-200 font-bold cursor-pointer hover:bg-emerald-200"
                  >
                    <span>{s}</span>
                    <X className="w-3 h-3" />
                  </button>
                ))}
              </div>
            )}
            {activeCatKeys.length > 0 && (
              <div className="inline-flex flex-wrap items-center gap-1">
                <span className="font-extrabold text-indigo-800">
                  区分({filter.categoryMatchMode === 'AND' ? 'かつ' : 'または'}):
                </span>
                {activeCatKeys.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => handlePatchAndResetPage({ categoryKeys: activeCatKeys.filter((x) => x !== k) })}
                    className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-900 border border-indigo-200 font-bold cursor-pointer hover:bg-indigo-200"
                  >
                    <span>{getCategoryDef(k).label}</span>
                    <X className="w-3 h-3" />
                  </button>
                ))}
              </div>
            )}
            {filter.selectedDeptGroups.length > 0 && (
              <div className="inline-flex flex-wrap items-center gap-1">
                <span className="font-extrabold text-blue-800">
                  診療科({filter.deptMatchMode === 'AND' ? 'かつ' : 'または'}):
                </span>
                {filter.selectedDeptGroups.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() =>
                      handlePatchAndResetPage({
                        selectedDeptGroups: filter.selectedDeptGroups.filter((x) => x !== k),
                      })
                    }
                    className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-blue-100 text-blue-900 border border-blue-200 font-bold cursor-pointer hover:bg-blue-200"
                  >
                    <span>{DEPT_GROUP_MAP[k]?.shortLabel || k}</span>
                    <X className="w-3 h-3" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0 w-full overflow-y-auto overflow-x-hidden p-3 pb-6 lg:p-5">
        {visible.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm text-slate-400">
            該当する医療機関がありません
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="lg:hidden space-y-2.5 w-full min-w-0">
              {visible.map((f) => {
                const hz = f.hazard;
                const hasHazard = Boolean(hz && (hz.flood || hz.tsunami || hz.landslide));
                return (
                  <article
                    key={f.code}
                    className="w-full min-w-0 bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs space-y-2 overflow-hidden"
                  >
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="min-w-0 flex-1">
                        <h3 className="text-[13.5px] font-extrabold text-slate-900 leading-snug break-words">
                          {f.name}
                        </h3>
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[11px] text-slate-600">
                          <span className="font-bold text-slate-800">{f.type}</span>
                          <span>{f.total_beds > 0 ? `${f.total_beds.toLocaleString()}床` : '無床'}</span>
                          {f.status === '休止' && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 font-extrabold">
                              休止中
                            </span>
                          )}
                          {f.dpc && f.dpc.total > 0 && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200 font-bold">
                              DPC {f.dpc.total.toLocaleString()}件
                            </span>
                          )}
                        </div>
                      </div>
                      <span className="text-[10.5px] font-bold bg-slate-100 text-slate-700 px-2 py-0.5 rounded shrink-0 whitespace-nowrap">
                        {f.ward}
                      </span>
                    </div>

                    {/* Address, School District & Phone */}
                    <div className="text-[11.5px] text-slate-600 space-y-1 break-words">
                      <div>{f.address}</div>
                      {(f.elementary_district || f.junior_high_district) && (
                        <div className="flex flex-wrap items-center gap-1 text-[10.5px]">
                          <School className="w-3 h-3 text-emerald-600 shrink-0" />
                          {f.elementary_district && (
                            <button
                              type="button"
                              onClick={() =>
                                handlePatchAndResetPage({
                                  schoolDistrictType: 'elementary',
                                  selectedSchoolDistricts: [f.elementary_district!],
                                })
                              }
                              className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold cursor-pointer"
                            >
                              {f.elementary_district}区
                            </button>
                          )}
                          {f.junior_high_district && (
                            <button
                              type="button"
                              onClick={() =>
                                handlePatchAndResetPage({
                                  schoolDistrictType: 'junior_high',
                                  selectedSchoolDistricts: [f.junior_high_district!],
                                })
                              }
                              className="px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200 font-bold cursor-pointer"
                            >
                              {f.junior_high_district}区
                            </button>
                          )}
                        </div>
                      )}
                      {f.tel && <div className="font-semibold text-slate-700">TEL: {f.tel}</div>}
                    </div>

                    {/* Opening hours summary */}
                    {f.hours_summary && (
                      <div className="flex items-start gap-1 text-[11px] text-emerald-900 bg-emerald-50/70 border border-emerald-100 rounded-lg px-2 py-1 leading-snug break-words">
                        <Clock className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        <span className="min-w-0">{f.hours_summary}</span>
                      </div>
                    )}

                    {/* Hazard risk badge */}
                    {hasHazard && hz && (
                      <div className="flex flex-wrap items-center gap-1 text-[10.5px] text-rose-900 bg-rose-50 border border-rose-200 rounded-lg px-2 py-1">
                        <ShieldAlert className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                        <span className="font-bold">ハザード:</span>
                        {hz.flood && <span className="font-semibold">洪水({hz.flood})</span>}
                        {hz.tsunami && <span className="font-semibold">津波({hz.tsunami})</span>}
                        {hz.landslide && <span className="font-semibold">土砂警戒</span>}
                      </div>
                    )}

                    {/* Bed function summary (4 functions) */}
                    {f.bed_func && f.bed_func.total > 0 && (
                      <div className="text-[10.5px] text-indigo-900 bg-indigo-50/70 border border-indigo-100 rounded-lg px-2 py-1 font-semibold">
                        病床機能: 高度{f.bed_func.highly_acute} / 急性{f.bed_func.acute} / 回復{f.bed_func.recovery} / 慢性
                        {f.bed_func.chronic}
                      </div>
                    )}

                    {/* Departments */}
                    {f.departments.length > 0 && (
                      <div className="flex flex-wrap gap-1 min-w-0">
                        {f.departments.slice(0, 6).map((d) => (
                          <span
                            key={d}
                            className="text-[10.5px] font-semibold px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-100 break-words"
                          >
                            {d}
                          </span>
                        ))}
                        {f.departments.length > 6 && (
                          <span className="text-[10px] text-slate-500 self-center">他{f.departments.length - 6}科</span>
                        )}
                      </div>
                    )}

                    {/* Designation Labels */}
                    {f.labels.length > 0 && (
                      <div className="flex flex-wrap gap-1 min-w-0">
                        {f.labels.map((l) => (
                          <button
                            key={l}
                            type="button"
                            onClick={() => {
                              const k = labelToCategoryKey(l);
                              handlePatchAndResetPage({ categoryKeys: k && k !== 'all' ? [k] : [] });
                            }}
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded border text-left break-words cursor-pointer ${badgeColorClasses(l)}`}
                          >
                            {l}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Card Actions */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => onGotoMapFacility(f.code)}
                        className="flex-1 min-w-[110px] inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold cursor-pointer"
                      >
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        地図・詳細を見る
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleCompare(f.code)}
                        className={`inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg text-xs font-bold cursor-pointer ${
                          compareCodes.includes(f.code)
                            ? 'bg-amber-500 text-white'
                            : 'bg-amber-50 text-amber-900 border border-amber-200'
                        }`}
                      >
                        <Scale className="w-3.5 h-3.5 shrink-0" />
                        {compareCodes.includes(f.code) ? '比較中' : '比較'}
                      </button>
                      {f.tel && (
                        <a
                          href={`tel:${f.tel}`}
                          className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold no-underline"
                        >
                          <Phone className="w-3.5 h-3.5 shrink-0" />
                          電話
                        </a>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden lg:block bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-600 text-left border-b border-slate-200">
                    <th className="py-2.5 px-3 font-bold w-32">区・通学校区</th>
                    <th className="py-2.5 px-3 font-bold">医療機関名</th>
                    <th className="py-2.5 px-3 font-bold w-28">区分・病床</th>
                    <th className="py-2.5 px-3 font-bold w-64">標榜診療科</th>
                    <th className="py-2.5 px-3 font-bold w-60">指定区分・主な機能</th>
                    <th className="py-2.5 px-3 font-bold w-56">所在地・電話</th>
                    <th className="py-2.5 px-3 font-bold text-center w-28">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visible.map((f) => (
                    <tr key={f.code} className="hover:bg-slate-50/90 align-top">
                      <td className="py-2.5 px-3 space-y-1">
                        <span className="inline-block text-[11px] font-bold bg-slate-100 text-slate-700 px-2 py-0.5 rounded">
                          {f.ward}
                        </span>
                        {f.elementary_district && (
                          <div>
                            <button
                              type="button"
                              onClick={() =>
                                handlePatchAndResetPage({
                                  schoolDistrictType: 'elementary',
                                  selectedSchoolDistricts: [f.elementary_district!],
                                })
                              }
                              className="text-[10.5px] font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-1.5 py-0.5 rounded cursor-pointer text-left"
                              title="この小学校区で絞り込む"
                            >
                              {f.elementary_district.replace(/小学校$/, '小')}区
                            </button>
                          </div>
                        )}
                        {f.junior_high_district && (
                          <div>
                            <button
                              type="button"
                              onClick={() =>
                                handlePatchAndResetPage({
                                  schoolDistrictType: 'junior_high',
                                  selectedSchoolDistricts: [f.junior_high_district!],
                                })
                              }
                              className="text-[10px] font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 px-1.5 py-0.5 rounded cursor-pointer text-left"
                              title="この中学校区で絞り込む"
                            >
                              {f.junior_high_district.replace(/中学校$/, '中')}区
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-900">
                          {f.name}
                          {f.status === '休止' && (
                            <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 font-extrabold">
                              休止中
                            </span>
                          )}
                        </div>
                        <div className="text-[10.5px] text-slate-400 font-mono">#{f.code}</div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-semibold text-slate-800">{f.type}</div>
                        <div className="text-[11px] text-slate-500">
                          {f.total_beds > 0 ? `${f.total_beds}床` : '無床'}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex flex-wrap gap-1">
                          {f.departments.slice(0, 6).map((d) => (
                            <span
                              key={d}
                              className="text-[10.5px] font-medium px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-100"
                            >
                              {d}
                            </span>
                          ))}
                          {f.departments.length > 6 && (
                            <span className="text-[10px] text-slate-400">+{f.departments.length - 6}</span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex flex-wrap gap-1">
                          {f.labels.map((l) => (
                            <button
                              key={l}
                              type="button"
                              onClick={() => {
                              const k = labelToCategoryKey(l);
                              handlePatchAndResetPage({ categoryKeys: k && k !== 'all' ? [k] : [] });
                            }}
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded border cursor-pointer hover:brightness-95 ${badgeColorClasses(l)}`}
                            >
                              {l}
                            </button>
                          ))}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="text-slate-700">{f.address}</div>
                        {f.tel && (
                          <a href={`tel:${f.tel}`} className="text-blue-700 font-bold no-underline hover:underline">
                            {f.tel}
                          </a>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <div className="inline-flex gap-1">
                          <button
                            type="button"
                            onClick={() => onGotoMapFacility(f.code)}
                            className="px-2 py-1 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-bold cursor-pointer"
                          >
                            地図
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleCompare(f.code)}
                            className={`px-2 py-1 rounded-md text-[11px] font-bold border cursor-pointer ${
                              compareCodes.includes(f.code)
                                ? 'bg-amber-500 border-amber-500 text-white'
                                : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-200'
                            }`}
                          >
                            {compareCodes.includes(f.code) ? '比較中' : '比較'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {facilities.length > pageSize && (
              <div className="mt-4 text-center">
                <button
                  type="button"
                  onClick={() => setPageSize((n) => n + 150)}
                  className="px-5 py-2.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-xs font-bold text-slate-700 shadow-xs cursor-pointer"
                >
                  さらに表示する（残り {facilities.length - pageSize}件）
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
