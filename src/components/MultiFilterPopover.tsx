import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Filter, RotateCcw, Stethoscope, X } from 'lucide-react';
import type { FilterState } from '../types/medical';
import {
  ALL_CATEGORIES,
  CATEGORY_GROUPS,
  DEPT_GROUPS,
  DEPT_GROUP_MAP,
  getCategoryDef,
} from '../constants/categories';

const ACCENT_CHIP: Record<string, string> = {
  slate: 'bg-slate-800 border-slate-800 text-white',
  red: 'bg-red-600 border-red-600 text-white',
  indigo: 'bg-indigo-600 border-indigo-600 text-white',
  blue: 'bg-blue-700 border-blue-700 text-white',
  teal: 'bg-teal-600 border-teal-600 text-white',
};

interface MultiSelectTriggerProps {
  filter: FilterState;
  resultCount: number;
  onChangeFilter: (patch: Partial<FilterState>) => void;
  compact?: boolean;
}

export function MultiCategoryButton({
  filter,
  resultCount,
  onChangeFilter,
  compact = false,
}: MultiSelectTriggerProps) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const activeKeys = filter.categoryKeys.filter((k) => k && k !== 'all');
  const modeLabel = filter.categoryMatchMode === 'AND' ? 'かつ' : 'または';

  const buttonText =
    activeKeys.length === 0
      ? '区分・機能: すべて'
      : activeKeys.length === 1
      ? getCategoryDef(activeKeys[0]).label
      : `区分 ${activeKeys.length}件(${modeLabel})`;

  const toggleCategory = (key: string) => {
    if (key === 'all') {
      const patch: Partial<FilterState> = { categoryKeys: [] };
      if (activeKeys.includes('suspended') && filter.statusFilter === 'suspended') {
        patch.statusFilter = 'all';
      }
      onChangeFilter(patch);
      return;
    }
    const exists = activeKeys.includes(key);
    const next = exists ? activeKeys.filter((k) => k !== key) : [...activeKeys, key];
    const patch: Partial<FilterState> = { categoryKeys: next };
    if (!exists && key === 'suspended') {
      patch.statusFilter = 'suspended';
    } else if (exists && key === 'suspended' && filter.statusFilter === 'suspended') {
      patch.statusFilter = 'all';
    }
    onChangeFilter(patch);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="施設区分・機能で複数絞り込み"
        className={`inline-flex items-center gap-1 rounded-lg font-bold border whitespace-nowrap shrink-0 transition cursor-pointer ${
          compact ? 'px-2 py-1 text-[11.5px]' : 'px-2.5 py-2 text-xs'
        } ${
          activeKeys.length > 0
            ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
            : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100'
        }`}
      >
        <Filter className="w-3.5 h-3.5 shrink-0" />
        <span className="max-w-[140px] truncate">{buttonText}</span>
        <ChevronDown className="w-3 h-3 shrink-0 opacity-80" />
      </button>

      {open &&
        createPortal(
          <div
            className="no-print fixed inset-0 bg-slate-900/45 z-[65] flex items-end sm:items-center justify-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label="施設区分・機能の複数選択"
            onClick={(e) => {
              if (e.target === e.currentTarget) setOpen(false);
            }}
          >
            <div className="bg-white w-full sm:max-w-lg max-h-[82dvh] rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden">
              {/* Header */}
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                    <Filter className="w-4 h-4 text-indigo-600" />
                    <span>施設区分・機能（複数選択）</span>
                  </h3>
                  <p className="text-[10.5px] text-slate-500 mt-0.5">
                    例: 「全病院」かつ「オンライン診療届出」など自由に組み合わせ可能
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="w-8 h-8 rounded-lg bg-slate-200/70 hover:bg-slate-300/70 flex items-center justify-center text-slate-600 shrink-0 cursor-pointer"
                  aria-label="閉じる"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* AND / OR Mode Switcher */}
              <div className="px-4 py-2.5 bg-indigo-50/70 border-b border-indigo-100 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div className="inline-flex bg-white border border-indigo-200 rounded-xl p-0.5 text-[11px] font-extrabold">
                  <button
                    type="button"
                    onClick={() => onChangeFilter({ categoryMatchMode: 'AND' })}
                    className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                      filter.categoryMatchMode === 'AND'
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    A かつ B（すべて満たす）
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeFilter({ categoryMatchMode: 'OR' })}
                    className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                      filter.categoryMatchMode === 'OR'
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    A または B（いずれか）
                  </button>
                </div>

                {activeKeys.length > 0 && (
                  <button
                    type="button"
                    onClick={() => toggleCategory('all')}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    クリア
                  </button>
                )}
              </div>

              {/* Category Groups Checklist */}
              <div className="p-4 overflow-y-auto space-y-3.5 text-xs">
                {CATEGORY_GROUPS.map((grp) => {
                  const defs = ALL_CATEGORIES.filter((c) => c.group === grp.key && c.key !== 'all');
                  if (defs.length === 0) return null;
                  return (
                    <div key={grp.key}>
                      <div className="text-[11px] font-extrabold text-slate-500 mb-1.5">{grp.title}</div>
                      <div className="flex flex-wrap gap-1.5">
                        {defs.map((def) => {
                          const active = activeKeys.includes(def.key);
                          return (
                            <button
                              key={def.key}
                              type="button"
                              onClick={() => toggleCategory(def.key)}
                              aria-pressed={active}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11.5px] font-bold border transition cursor-pointer ${
                                active
                                  ? def.key === 'suspended'
                                    ? 'bg-amber-600 border-amber-600 text-white shadow-xs'
                                    : ACCENT_CHIP[grp.accent]
                                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              {active && <Check className="w-3 h-3 shrink-0" />}
                              <span>{def.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Footer */}
              <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
                <div className="text-xs font-bold text-slate-700">
                  現在の該当: <span className="text-blue-700 text-sm font-black">{resultCount.toLocaleString()}</span> 施設
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-extrabold cursor-pointer"
                >
                  この条件で表示
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

export function MultiDepartmentButton({
  filter,
  resultCount,
  onChangeFilter,
  compact = false,
}: MultiSelectTriggerProps) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const activeDepts = filter.selectedDeptGroups;
  const modeLabel = filter.deptMatchMode === 'AND' ? 'かつ' : 'または';

  const buttonText =
    activeDepts.length === 0
      ? '診療科: すべて'
      : activeDepts.length === 1
      ? DEPT_GROUP_MAP[activeDepts[0]]?.shortLabel || activeDepts[0]
      : `診療科 ${activeDepts.length}件(${modeLabel})`;

  const toggleDept = (key: string) => {
    const exists = activeDepts.includes(key);
    const next = exists ? activeDepts.filter((k) => k !== key) : [...activeDepts, key];
    onChangeFilter({ selectedDeptGroups: next });
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="診療科で複数絞り込み"
        className={`inline-flex items-center gap-1 rounded-lg font-bold border whitespace-nowrap shrink-0 transition cursor-pointer ${
          compact ? 'px-2 py-1 text-[11.5px]' : 'px-2.5 py-2 text-xs'
        } ${
          activeDepts.length > 0
            ? 'bg-blue-600 border-blue-600 text-white shadow-xs'
            : 'bg-blue-50/70 border-blue-200 text-blue-900 hover:bg-blue-100/70'
        }`}
      >
        <Stethoscope className="w-3.5 h-3.5 shrink-0" />
        <span className="max-w-[130px] truncate">{buttonText}</span>
        <ChevronDown className="w-3 h-3 shrink-0 opacity-80" />
      </button>

      {open &&
        createPortal(
          <div
            className="no-print fixed inset-0 bg-slate-900/45 z-[65] flex items-end sm:items-center justify-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label="診療科の複数選択"
            onClick={(e) => {
              if (e.target === e.currentTarget) setOpen(false);
            }}
          >
            <div className="bg-white w-full sm:max-w-md max-h-[80dvh] rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden">
              {/* Header */}
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                    <Stethoscope className="w-4 h-4 text-blue-600" />
                    <span>診療科（複数選択）</span>
                  </h3>
                  <p className="text-[10.5px] text-slate-500 mt-0.5">
                    例: 「内科」かつ「精神科」など複数診療科で絞り込み可能
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="w-8 h-8 rounded-lg bg-slate-200/70 hover:bg-slate-300/70 flex items-center justify-center text-slate-600 shrink-0 cursor-pointer"
                  aria-label="閉じる"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* AND / OR Mode Switcher */}
              <div className="px-4 py-2.5 bg-blue-50/70 border-b border-blue-100 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div className="inline-flex bg-white border border-blue-200 rounded-xl p-0.5 text-[11px] font-extrabold">
                  <button
                    type="button"
                    onClick={() => onChangeFilter({ deptMatchMode: 'AND' })}
                    className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                      filter.deptMatchMode === 'AND'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    A かつ B（すべて含む）
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeFilter({ deptMatchMode: 'OR' })}
                    className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                      filter.deptMatchMode === 'OR'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    A または B（いずれか）
                  </button>
                </div>

                {activeDepts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onChangeFilter({ selectedDeptGroups: [] })}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    クリア
                  </button>
                )}
              </div>

              {/* Departments Grid */}
              <div className="p-4 overflow-y-auto">
                <div className="grid grid-cols-2 gap-2">
                  {DEPT_GROUPS.map((g) => {
                    const active = activeDepts.includes(g.key);
                    return (
                      <button
                        key={g.key}
                        type="button"
                        onClick={() => toggleDept(g.key)}
                        aria-pressed={active}
                        className={`flex items-center justify-between gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                          active
                            ? 'bg-blue-600 border-blue-600 text-white shadow-xs'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-blue-50'
                        }`}
                      >
                        <span className="truncate">{g.label}</span>
                        {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Footer */}
              <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
                <div className="text-xs font-bold text-slate-700">
                  現在の該当: <span className="text-blue-700 text-sm font-black">{resultCount.toLocaleString()}</span> 施設
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-extrabold cursor-pointer"
                >
                  この条件で表示
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
