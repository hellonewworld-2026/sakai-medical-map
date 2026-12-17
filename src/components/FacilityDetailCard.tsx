import { ExternalLink, Globe, MapPin, Pencil, Phone, Stethoscope, X } from 'lucide-react';
import type { Facility } from '../types/medical';
import { badgeColorClasses, labelToCategoryKey } from '../constants/categories';

interface FacilityDetailCardProps {
  facility: Facility | null;
  onClose: () => void;
  onEdit: (code: string) => void;
  onJumpCategory: (catKey: string) => void;
  onSearchDepartment: (deptName: string) => void;
}

export function FacilityDetailCard({
  facility,
  onClose,
  onEdit,
  onJumpCategory,
  onSearchDepartment,
}: FacilityDetailCardProps) {
  if (!facility) return null;

  const gmapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${facility.name} ${facility.address}`
  )}`;

  return (
    <section
      className="no-print fixed lg:absolute left-2 right-2 lg:left-auto lg:right-3.5 bottom-16 lg:bottom-4 lg:w-[410px] max-h-[68dvh] lg:max-h-[calc(100%-84px)] bg-white rounded-2xl border border-slate-200 shadow-2xl z-30 flex flex-col overflow-hidden"
      aria-live="polite"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-100 bg-slate-50 flex items-start justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 mb-1">
            <span className="text-[10.5px] font-bold bg-slate-200/80 text-slate-700 px-2 py-0.5 rounded">
              {facility.ward}
            </span>
            <span className="text-[10.5px] font-bold bg-blue-100 text-blue-800 px-2 py-0.5 rounded">
              {facility.type}
            </span>
            {facility.status === '休止' && (
              <span className="text-[10.5px] font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded">
                休止中
              </span>
            )}
            <span className="text-[10px] text-slate-400 font-mono">#{facility.code}</span>
          </div>
          <h2 className="text-[15px] font-extrabold text-slate-900 leading-snug">{facility.name}</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-7 h-7 rounded-lg bg-slate-200/70 hover:bg-slate-300/70 flex items-center justify-center text-slate-600 shrink-0 cursor-pointer"
          aria-label="詳細を閉じる"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Body */}
      <div className="p-4 overflow-y-auto space-y-3.5 text-xs">
        {/* Quick Actions */}
        <div className="grid grid-cols-3 gap-2">
          {facility.tel ? (
            <a
              href={`tel:${facility.tel}`}
              className="flex items-center justify-center gap-1 py-2 px-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 font-bold no-underline"
            >
              <Phone className="w-3.5 h-3.5" />
              <span>電話</span>
            </a>
          ) : (
            <span className="flex items-center justify-center py-2 px-2 rounded-xl bg-slate-100 text-slate-400 font-bold">
              電話なし
            </span>
          )}
          <a
            href={gmapUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-1 py-2 px-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold no-underline"
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>経路・地図</span>
          </a>
          <button
            type="button"
            onClick={() => onEdit(facility.code)}
            className="flex items-center justify-center gap-1 py-2 px-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 font-bold cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>編集</span>
          </button>
        </div>

        {/* Departments */}
        {facility.departments.length > 0 && (
          <div>
            <div className="flex items-center gap-1 text-[11px] font-bold text-slate-500 mb-1.5">
              <Stethoscope className="w-3.5 h-3.5 text-blue-600" />
              <span>標榜診療科（タップで同診療科を検索）</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {facility.departments.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onSearchDepartment(d)}
                  className="px-2 py-1 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-[11px] font-bold cursor-pointer transition"
                >
                  {d}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Designation Labels */}
        {facility.labels.length > 0 && (
          <div>
            <div className="text-[11px] font-bold text-slate-500 mb-1.5">
              指定区分・主な機能（タップでカテゴリ一覧へ）
            </div>
            <div className="flex flex-wrap gap-1.5">
              {facility.labels.map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => onJumpCategory(labelToCategoryKey(l))}
                  className={`px-2 py-1 rounded-md border text-[11px] font-bold cursor-pointer hover:brightness-95 ${badgeColorClasses(l)}`}
                >
                  {l} ↗
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Basic Info Box */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5">
          <div className="flex gap-2">
            <span className="text-slate-500 font-bold w-16 shrink-0">所在地</span>
            <span className="text-slate-800">
              {facility.zip ? `〒${facility.zip} ` : ''}
              {facility.address}
            </span>
          </div>
          <div className="flex gap-2">
            <span className="text-slate-500 font-bold w-16 shrink-0">電話番号</span>
            <span className="text-slate-800 font-semibold">{facility.tel || '—'}</span>
          </div>
          <div className="flex gap-2">
            <span className="text-slate-500 font-bold w-16 shrink-0">病床数</span>
            <span className="text-slate-800">
              {facility.beds
                ? `${facility.beds}（計${facility.total_beds}床）`
                : facility.total_beds > 0
                ? `${facility.total_beds}床`
                : '無床'}
            </span>
          </div>
          {facility.closed_days && facility.closed_days.length > 0 && (
            <div className="flex gap-2">
              <span className="text-slate-500 font-bold w-16 shrink-0">休診日</span>
              <span className="text-slate-800">{facility.closed_days.join('・')}曜</span>
            </div>
          )}
          {facility.website && (
            <div className="flex gap-2 items-center">
              <span className="text-slate-500 font-bold w-16 shrink-0">公式HP</span>
              <a
                href={facility.website}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-700 hover:underline inline-flex items-center gap-1 truncate font-semibold"
              >
                <Globe className="w-3 h-3 shrink-0" />
                <span className="truncate">{facility.website}</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            </div>
          )}
        </div>

        {/* Highlight Standards */}
        {facility.highlight_stds.length > 0 && (
          <div>
            <div className="text-[11px] font-bold text-slate-500 mb-1">主な届出施設基準（近畿厚生局）</div>
            <ul className="space-y-1 text-[11px] text-slate-700 bg-white border border-slate-200 rounded-xl p-2.5 max-h-40 overflow-y-auto">
              {facility.highlight_stds.slice(0, 15).map((s) => (
                <li key={s} className="leading-snug flex items-start gap-1.5">
                  <span className="text-blue-500 mt-0.5">•</span>
                  <span>{s}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
