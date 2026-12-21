import { useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  FileCheck2,
  Globe,
  Navigation,
  Phone,
  Scale,
  School,
  ShieldAlert,
  Stethoscope,
  X,
} from 'lucide-react';
import type { Facility, SchoolDistrictType } from '../types/medical';
import { badgeColorClasses, labelToCategoryKey } from '../constants/categories';

interface FacilityDetailCardProps {
  facility: Facility | null;
  standardsCatalog: string[];
  isCompared: boolean;
  onClose: () => void;
  onStartRoute: (facility: Facility) => void;
  onToggleCompare: (code: string) => void;
  onJumpCategory: (catKey: string) => void;
  onSearchDepartment: (deptName: string) => void;
  onFilterSchoolDistrict?: (type: SchoolDistrictType, districtName: string) => void;
}

export function FacilityDetailCard({
  facility,
  standardsCatalog,
  isCompared,
  onClose,
  onStartRoute,
  onToggleCompare,
  onJumpCategory,
  onSearchDepartment,
  onFilterSchoolDistrict,
}: FacilityDetailCardProps) {
  const [showAllStds, setShowAllStds] = useState(false);

  if (!facility) return null;

  const bfr = facility.bed_func;
  const op = facility.outpatient;
  const dpc = facility.dpc;
  const hz = facility.hazard;
  const allStdNames = (facility.std_ids || [])
    .map((id) => standardsCatalog[id])
    .filter((s): s is string => Boolean(s));

  return (
    <section
      className="no-print fixed lg:absolute left-2 right-2 lg:left-auto lg:right-3.5 bottom-[66px] lg:bottom-4 lg:w-[420px] max-h-[70dvh] lg:max-h-[calc(100%-84px)] bg-white rounded-2xl border border-slate-200 shadow-2xl z-30 flex flex-col overflow-hidden"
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
              <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded">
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
        {/* Quick Actions: Route / Compare / Phone */}
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => onStartRoute(facility)}
            className="flex items-center justify-center gap-1 py-2 px-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-extrabold shadow-xs cursor-pointer"
          >
            <Navigation className="w-3.5 h-3.5" />
            <span>ルート案内</span>
          </button>
          <button
            type="button"
            onClick={() => onToggleCompare(facility.code)}
            className={`flex items-center justify-center gap-1 py-2 px-2 rounded-xl border font-bold cursor-pointer ${
              isCompared
                ? 'bg-amber-500 border-amber-500 text-white'
                : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-200'
            }`}
          >
            <Scale className="w-3.5 h-3.5" />
            <span>{isCompared ? '比較中 ✓' : '比較に追加'}</span>
          </button>
          {facility.tel ? (
            <a
              href={`tel:${facility.tel}`}
              className="flex items-center justify-center gap-1 py-2 px-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold no-underline"
            >
              <Phone className="w-3.5 h-3.5" />
              <span>電話</span>
            </a>
          ) : (
            <span className="flex items-center justify-center py-2 px-2 rounded-xl bg-slate-100 text-slate-400 font-bold">
              電話なし
            </span>
          )}
        </div>

        {/* Hazard BCP Risk Assessment */}
        {hz && (hz.flood || hz.tsunami || hz.landslide) && (
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-2.5 space-y-1">
            <div className="flex items-center gap-1 text-[11px] font-extrabold text-rose-900">
              <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
              <span>災害BCPハザード判定（国土地理院想定区域内）</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {hz.flood && (
                <span className="px-2 py-0.5 rounded bg-sky-100 text-sky-900 border border-sky-200 text-[10.5px] font-bold">
                  洪水浸水: {hz.flood}
                </span>
              )}
              {hz.tsunami && (
                <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-900 border border-purple-200 text-[10.5px] font-bold">
                  津波浸水: {hz.tsunami}
                </span>
              )}
              {hz.landslide && (
                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-200 text-[10.5px] font-bold">
                  土砂災害警戒区域
                </span>
              )}
            </div>
          </div>
        )}

        {/* Opening Hours & Online Badges */}
        {(facility.hours_summary || (facility.hours_flags && facility.hours_flags.length > 0) || facility.tags.includes('online_care')) && (
          <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-2.5 space-y-1.5">
            <div className="flex items-center gap-1 text-[11px] font-extrabold text-emerald-900">
              <Clock className="w-3.5 h-3.5 text-emerald-600" />
              <span>診療時間・受診対応</span>
            </div>
            {facility.hours_summary && (
              <div className="text-[11px] text-slate-800 font-semibold leading-relaxed">
                {facility.hours_summary}
              </div>
            )}
            <div className="flex flex-wrap gap-1">
              {facility.hours_flags?.includes('night') && (
                <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-bold">夜間(18時以降)</span>
              )}
              {facility.hours_flags?.includes('sat_am') && (
                <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">土曜午前</span>
              )}
              {facility.hours_flags?.includes('sat_pm') && (
                <span className="px-1.5 py-0.5 rounded bg-teal-100 text-teal-800 text-[10px] font-bold">土曜午後</span>
              )}
              {facility.hours_flags?.includes('sun_hol') && (
                <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-bold">日祝診療</span>
              )}
              {facility.tags.includes('online_care') && (
                <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 text-[10px] font-bold">オンライン診療届出</span>
              )}
              {facility.tags.includes('after_hours') && (
                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">時間外対応加算</span>
              )}
            </div>
          </div>
        )}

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

        {/* Bed Function Report & Outpatient Function Report (MHLW) */}
        {(bfr || op) && (
          <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between text-[11px] font-extrabold text-indigo-950">
              <span className="inline-flex items-center gap-1">
                <Activity className="w-3.5 h-3.5 text-indigo-600" />
                病床機能報告・外来機能報告（厚労省）
              </span>
              <span className="text-[10px] font-bold text-indigo-600">{bfr?.year || op?.year}</span>
            </div>

            {bfr && bfr.total > 0 && (
              <div className="space-y-1.5">
                <div className="h-3 rounded-full overflow-hidden flex bg-slate-200">
                  {bfr.highly_acute > 0 && (
                    <div
                      style={{ width: `${(bfr.highly_acute / bfr.total) * 100}%` }}
                      className="bg-red-500"
                      title={`高度急性期 ${bfr.highly_acute}床`}
                    />
                  )}
                  {bfr.acute > 0 && (
                    <div
                      style={{ width: `${(bfr.acute / bfr.total) * 100}%` }}
                      className="bg-orange-400"
                      title={`急性期 ${bfr.acute}床`}
                    />
                  )}
                  {bfr.recovery > 0 && (
                    <div
                      style={{ width: `${(bfr.recovery / bfr.total) * 100}%` }}
                      className="bg-emerald-500"
                      title={`回復期 ${bfr.recovery}床`}
                    />
                  )}
                  {bfr.chronic > 0 && (
                    <div
                      style={{ width: `${(bfr.chronic / bfr.total) * 100}%` }}
                      className="bg-blue-500"
                      title={`慢性期 ${bfr.chronic}床`}
                    />
                  )}
                </div>
                <div className="grid grid-cols-4 gap-1 text-[10px] text-center">
                  <div className="bg-white rounded px-1 py-1 border border-red-100">
                    <div className="text-red-700 font-bold">高度急性</div>
                    <div className="font-extrabold text-slate-900">{bfr.highly_acute}</div>
                  </div>
                  <div className="bg-white rounded px-1 py-1 border border-orange-100">
                    <div className="text-orange-700 font-bold">急性期</div>
                    <div className="font-extrabold text-slate-900">{bfr.acute}</div>
                  </div>
                  <div className="bg-white rounded px-1 py-1 border border-emerald-100">
                    <div className="text-emerald-700 font-bold">回復期</div>
                    <div className="font-extrabold text-slate-900">{bfr.recovery}</div>
                  </div>
                  <div className="bg-white rounded px-1 py-1 border border-blue-100">
                    <div className="text-blue-700 font-bold">慢性期</div>
                    <div className="font-extrabold text-slate-900">{bfr.chronic}</div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-[10.5px] pt-0.5">
                  {bfr.ambulance !== null && (
                    <div className="bg-white/90 rounded-lg px-2 py-1 flex justify-between">
                      <span className="text-slate-500">救急車受入</span>
                      <span className="font-extrabold text-slate-900">{bfr.ambulance.toLocaleString()}件/年</span>
                    </div>
                  )}
                  {bfr.general_anesthesia !== null && (
                    <div className="bg-white/90 rounded-lg px-2 py-1 flex justify-between">
                      <span className="text-slate-500">全身麻酔手術</span>
                      <span className="font-extrabold text-slate-900">{bfr.general_anesthesia.toLocaleString()}件</span>
                    </div>
                  )}
                  {bfr.surgeries !== null && (
                    <div className="bg-white/90 rounded-lg px-2 py-1 flex justify-between">
                      <span className="text-slate-500">手術総数</span>
                      <span className="font-extrabold text-slate-900">{bfr.surgeries.toLocaleString()}件</span>
                    </div>
                  )}
                  {bfr.deliveries !== null && bfr.deliveries > 0 && (
                    <div className="bg-white/90 rounded-lg px-2 py-1 flex justify-between">
                      <span className="text-slate-500">年間分娩数</span>
                      <span className="font-extrabold text-slate-900">{bfr.deliveries.toLocaleString()}件</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {op && (
              <div className="grid grid-cols-2 gap-1.5 text-[10.5px] pt-1 border-t border-indigo-200/70">
                {op.first_visits !== null && (
                  <div className="bg-white/90 rounded-lg px-2 py-1 flex justify-between">
                    <span className="text-slate-500">年間初診</span>
                    <span className="font-extrabold text-slate-900">{op.first_visits.toLocaleString()}件</span>
                  </div>
                )}
                {op.referral_rate !== null && (
                  <div className="bg-white/90 rounded-lg px-2 py-1 flex justify-between">
                    <span className="text-slate-500">紹介率/逆紹介</span>
                    <span className="font-extrabold text-indigo-800">
                      {op.referral_rate}% / {op.reverse_referral_rate ?? '—'}%
                    </span>
                  </div>
                )}
                {(op.ct_count > 0 || op.mri_count > 0) && (
                  <div className="bg-white/90 rounded-lg px-2 py-1 flex justify-between col-span-2">
                    <span className="text-slate-500">高度医療機器（配置台数）</span>
                    <span className="font-extrabold text-slate-900">
                      CT {op.ct_count}台 ／ MRI {op.mri_count}台
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* DPC Clinical Discharge Performance (MHLW) */}
        {dpc && dpc.total > 0 && (
          <div className="bg-sky-50/70 border border-sky-200 rounded-xl p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-extrabold text-sky-950">
              <span>DPC退院患者実績（厚労省 {dpc.year}）</span>
              <span className="text-sky-700">
                計 {dpc.total.toLocaleString()}件（手術 {dpc.surgery.toLocaleString()}）
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1 text-[10px] text-center">
              {[
                ['神経・脳', dpc.neuro],
                ['循環器', dpc.cardio],
                ['呼吸器', dpc.resp],
                ['消化器', dpc.digest],
                ['整形・筋骨', dpc.ortho],
                ['産婦・小児', dpc.obgyn_ped],
                ['外傷・熱傷', dpc.trauma],
                ['手術あり', dpc.surgery],
              ].map(([lbl, val]) => (
                <div key={String(lbl)} className="bg-white rounded px-1 py-1 border border-sky-100">
                  <div className="text-slate-500 font-bold">{lbl}</div>
                  <div className="font-extrabold text-slate-900">{Number(val).toLocaleString()}</div>
                </div>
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
          {(facility.elementary_district || facility.junior_high_district) && (
            <div className="flex gap-2 items-start">
              <span className="text-slate-500 font-bold w-16 shrink-0 inline-flex items-center gap-0.5">
                <School className="w-3 h-3 text-emerald-600 shrink-0" />
                通学校区
              </span>
              <div className="flex flex-wrap gap-1">
                {facility.elementary_district && (
                  <button
                    type="button"
                    onClick={() => onFilterSchoolDistrict?.('elementary', facility.elementary_district!)}
                    className="px-1.5 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10.5px] font-bold cursor-pointer transition"
                    title="この小学校区で絞り込む"
                  >
                    {facility.elementary_district}区
                  </button>
                )}
                {facility.junior_high_district && (
                  <button
                    type="button"
                    onClick={() => onFilterSchoolDistrict?.('junior_high', facility.junior_high_district!)}
                    className="px-1.5 py-0.5 rounded bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-[10.5px] font-bold cursor-pointer transition"
                    title="この中学校区で絞り込む"
                  >
                    {facility.junior_high_district}区
                  </button>
                )}
              </div>
            </div>
          )}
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

        {/* Highlight & Full Facility Standards */}
        {(facility.highlight_stds.length > 0 || allStdNames.length > 0) && (
          <div>
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 mb-1">
              <span className="inline-flex items-center gap-1">
                <FileCheck2 className="w-3.5 h-3.5 text-violet-600" />
                <span>届出施設基準（近畿厚生局）</span>
              </span>
              {allStdNames.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAllStds((v) => !v)}
                  className="inline-flex items-center gap-0.5 text-violet-700 hover:underline font-bold cursor-pointer"
                >
                  {showAllStds ? (
                    <>
                      主要のみ表示 <ChevronUp className="w-3 h-3" />
                    </>
                  ) : (
                    <>
                      全{allStdNames.length}件を表示 <ChevronDown className="w-3 h-3" />
                    </>
                  )}
                </button>
              )}
            </div>
            <ul className="space-y-1 text-[11px] text-slate-700 bg-white border border-slate-200 rounded-xl p-2.5 max-h-48 overflow-y-auto">
              {(showAllStds ? allStdNames : facility.highlight_stds.slice(0, 15)).map((s) => (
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
