import { useState } from 'react';
import { Download, FileDown, FileSpreadsheet, Globe, MapPin, Phone, Scale, Search } from 'lucide-react';
import type { Facility, FilterState } from '../types/medical';
import {
  ALL_CATEGORIES,
  badgeColorClasses,
  CATEGORY_GROUPS,
  DEPT_GROUPS,
  labelToCategoryKey,
  WARD_ORDER,
} from '../constants/categories';

interface ListViewProps {
  facilities: Facility[];
  allFacilities: Facility[];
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
  const totalWardMatched = Object.values(wardCounts).reduce((a, b) => a + b, 0);
  const visible = facilities.slice(0, pageSize);

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-slate-50">
      {/* Toolbar */}
      <div className="bg-white border-b border-slate-200 px-3 lg:px-5 py-3 space-y-2.5 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filter.categoryKey}
            onChange={(e) => {
              onChangeFilter({ categoryKey: e.target.value });
              setPageSize(100);
            }}
            aria-label="カテゴリ選択"
            className="px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800 max-w-full"
          >
            {CATEGORY_GROUPS.map((grp) => (
              <optgroup key={grp.key} label={grp.title}>
                {ALL_CATEGORIES.filter((c) => c.group === grp.key).map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>

          <select
            value={filter.selectedDeptGroups[0] || ''}
            onChange={(e) => {
              onChangeFilter({ selectedDeptGroups: e.target.value ? [e.target.value] : [] });
              setPageSize(100);
            }}
            aria-label="診療科選択"
            className="px-2.5 py-2 rounded-xl border border-blue-200 bg-blue-50/50 text-xs font-bold text-blue-900 max-w-full"
          >
            <option value="">すべての診療科</option>
            {DEPT_GROUPS.map((g) => (
              <option key={g.key} value={g.key}>
                診療科: {g.label}
              </option>
            ))}
          </select>

          <select
            value={filter.statusFilter}
            onChange={(e) => {
              const st = e.target.value as FilterState['statusFilter'];
              const patch: Partial<FilterState> = { statusFilter: st };
              if (st === 'active' && filter.categoryKey === 'suspended') patch.categoryKey = 'all';
              onChangeFilter(patch);
              setPageSize(100);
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
              placeholder="施設名・診療科・休止・住所で絞り込み..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
            />
          </div>

          <span className="px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-xs font-extrabold">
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

        {/* Ward Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {(['all', ...WARD_ORDER] as const).map((w) => {
            const cnt = w === 'all' ? totalWardMatched : wardCounts[w] ?? 0;
            const active = filter.selectedWard === w;
            return (
              <button
                key={w}
                type="button"
                onClick={() => onSelectWard(w)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold border whitespace-nowrap cursor-pointer ${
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
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-3 lg:p-5">
        {visible.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm text-slate-400">
            該当する医療機関がありません
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="lg:hidden space-y-2.5">
              {visible.map((f) => (
                <article
                  key={f.code}
                  className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-extrabold text-slate-900 leading-snug">{f.name}</h3>
                    <span className="text-[10.5px] font-bold bg-slate-100 text-slate-600 px-2 py-0.5 rounded shrink-0">
                      {f.ward}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500">
                    <div>
                      {f.type}
                      {f.total_beds > 0 ? ` ・ ${f.total_beds}床` : '（無床）'}
                    </div>
                    <div>{f.address}</div>
                  </div>
                  {f.departments.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {f.departments.slice(0, 6).map((d) => (
                        <span
                          key={d}
                          className="text-[10.5px] font-semibold px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-100"
                        >
                          {d}
                        </span>
                      ))}
                      {f.departments.length > 6 && (
                        <span className="text-[10px] text-slate-400">+{f.departments.length - 6}</span>
                      )}
                    </div>
                  )}
                  {f.labels.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {f.labels.map((l) => (
                        <button
                          key={l}
                          type="button"
                          onClick={() => onChangeFilter({ categoryKey: labelToCategoryKey(l) })}
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded border cursor-pointer ${badgeColorClasses(l)}`}
                        >
                          {l}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {f.tel && (
                      <a
                        href={`tel:${f.tel}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold no-underline"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        電話
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => onGotoMapFacility(f.code)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-bold cursor-pointer"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      地図で見る
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleCompare(f.code)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                        compareCodes.includes(f.code)
                          ? 'bg-amber-500 text-white'
                          : 'bg-amber-50 text-amber-900 border border-amber-200'
                      }`}
                    >
                      <Scale className="w-3.5 h-3.5" />
                      {compareCodes.includes(f.code) ? '比較中' : '比較'}
                    </button>
                  </div>
                </article>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden lg:block bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-600 text-left border-b border-slate-200">
                    <th className="py-2.5 px-3 font-bold w-16">区</th>
                    <th className="py-2.5 px-3 font-bold">医療機関名</th>
                    <th className="py-2.5 px-3 font-bold w-28">区分・病床</th>
                    <th className="py-2.5 px-3 font-bold w-64">標榜診療科</th>
                    <th className="py-2.5 px-3 font-bold w-64">指定区分・主な機能</th>
                    <th className="py-2.5 px-3 font-bold w-56">所在地・電話</th>
                    <th className="py-2.5 px-3 font-bold text-center w-28">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visible.map((f) => (
                    <tr key={f.code} className="hover:bg-slate-50/90 align-top">
                      <td className="py-2.5 px-3">
                        <span className="inline-block text-[11px] font-bold bg-slate-100 text-slate-700 px-2 py-0.5 rounded">
                          {f.ward}
                        </span>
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
                              onClick={() => onChangeFilter({ categoryKey: labelToCategoryKey(l) })}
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
