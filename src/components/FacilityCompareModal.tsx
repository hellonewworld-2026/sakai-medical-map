import { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Download, Scale, SlidersHorizontal, Trash2, X } from 'lucide-react';
import type { Facility } from '../types/medical';

interface FacilityCompareModalProps {
  open: boolean;
  facilities: Facility[];
  onRemove: (code: string) => void;
  onClear: () => void;
  onClose: () => void;
  onToast: (msg: string) => void;
}

interface CompareItemDef {
  id: string;
  label: string;
  shortLabel: string;
  group: '基本・病床・構想' | '実績・DPC・外来' | '災害・診療体制';
  defaultOn: boolean;
  render: (f: Facility) => string;
}

const COMPARE_ITEMS: CompareItemDef[] = [
  {
    id: 'basic',
    label: '行政区 / 施設区分',
    shortLabel: '行政区・区分',
    group: '基本・病床・構想',
    defaultOn: true,
    render: (f) => `${f.ward} ／ ${f.type}${f.status === '休止' ? '（休止中）' : ''}`,
  },
  {
    id: 'school_district',
    label: '通学校区（小学校区 / 中学校区）',
    shortLabel: '通学校区',
    group: '基本・病床・構想',
    defaultOn: false,
    render: (f) =>
      f.elementary_district || f.junior_high_district
        ? `${f.elementary_district || '—'} ／ ${f.junior_high_district || '—'}`
        : '—',
  },
  {
    id: 'beds',
    label: '届出総病床数・内訳',
    shortLabel: '病床数',
    group: '基本・病床・構想',
    defaultOn: true,
    render: (f) => (f.total_beds > 0 ? `${f.total_beds.toLocaleString()}床（${f.beds || '—'}）` : '無床'),
  },
  {
    id: 'bfr_vision',
    label: '地域医療構想区分（病床機能報告）',
    shortLabel: '医療構想区分',
    group: '基本・病床・構想',
    defaultOn: true,
    render: (f) => {
      if (!f.bed_func) return '—';
      const parts = [
        f.bed_func.highly_acute > 0 ? `高度急性期 ${f.bed_func.highly_acute}` : '',
        f.bed_func.acute > 0 ? `急性期 ${f.bed_func.acute}` : '',
        f.bed_func.recovery > 0 ? `回復期 ${f.bed_func.recovery}` : '',
        f.bed_func.chronic > 0 ? `慢性期 ${f.bed_func.chronic}` : '',
        f.bed_func.inactive > 0 ? `休棟等 ${f.bed_func.inactive}` : '',
      ].filter(Boolean);
      return parts.length > 0 ? `${parts.join(' / ')}（計${f.bed_func.total}床）` : '—';
    },
  },
  {
    id: 'labels',
    label: '指定区分・公的機能',
    shortLabel: '指定区分',
    group: '基本・病床・構想',
    defaultOn: true,
    render: (f) => (f.labels || []).join('／') || '—',
  },
  {
    id: 'standards',
    label: '施設基準（届出数・主要基準）',
    shortLabel: '施設基準',
    group: '基本・病床・構想',
    defaultOn: true,
    render: (f) => {
      const totalCnt = f.std_ids?.length ?? 0;
      const hi = (f.highlight_stds || []).slice(0, 6);
      if (totalCnt === 0 && hi.length === 0) return '届出なし';
      const head = totalCnt > 0 ? `全${totalCnt}件` : '';
      const body = hi.length > 0 ? hi.join('・') + ((f.highlight_stds?.length ?? 0) > 6 ? ' ほか' : '') : '';
      return [head, body].filter(Boolean).join('：');
    },
  },
  {
    id: 'departments',
    label: '標榜診療科',
    shortLabel: '診療科',
    group: '基本・病床・構想',
    defaultOn: true,
    render: (f) => (f.departments || []).join('・') || '—',
  },
  {
    id: 'emergency_ops',
    label: '救急車受入 / 全身麻酔 / 分娩',
    shortLabel: '救急・手術実績',
    group: '実績・DPC・外来',
    defaultOn: false,
    render: (f) => {
      if (!f.bed_func) return '—';
      const amb = f.bed_func.ambulance != null ? `救急車 ${f.bed_func.ambulance.toLocaleString()}件` : '';
      const ga = f.bed_func.general_anesthesia != null ? `全麻 ${f.bed_func.general_anesthesia.toLocaleString()}件` : '';
      const deliv = f.bed_func.deliveries != null && f.bed_func.deliveries > 0 ? `分娩 ${f.bed_func.deliveries.toLocaleString()}件` : '';
      return [amb, ga, deliv].filter(Boolean).join(' ／ ') || '—';
    },
  },
  {
    id: 'outpatient',
    label: '外来機能報告（初診・紹介/逆紹介率）',
    shortLabel: '外来・紹介率',
    group: '実績・DPC・外来',
    defaultOn: false,
    render: (f) =>
      f.outpatient
        ? `初診 ${f.outpatient.first_visits?.toLocaleString() ?? '—'}件 ／ 紹介 ${f.outpatient.referral_rate ?? '—'}%・逆紹介 ${f.outpatient.reverse_referral_rate ?? '—'}%`
        : '—',
  },
  {
    id: 'ct_mri',
    label: 'CT / MRI 配置台数',
    shortLabel: 'CT/MRI台数',
    group: '実績・DPC・外来',
    defaultOn: false,
    render: (f) => (f.outpatient ? `CT ${f.outpatient.ct_count}台 ／ MRI ${f.outpatient.mri_count}台` : '—'),
  },
  {
    id: 'dpc_total',
    label: 'DPC年間退院総数（手術件数）',
    shortLabel: 'DPC退院総数',
    group: '実績・DPC・外来',
    defaultOn: false,
    render: (f) => (f.dpc ? `${f.dpc.total.toLocaleString()}件（手術 ${f.dpc.surgery.toLocaleString()}件）` : '—'),
  },
  {
    id: 'dpc_mdc',
    label: 'DPC主要疾患（脳/心/呼吸/消化/整形）',
    shortLabel: 'DPC疾患内訳',
    group: '実績・DPC・外来',
    defaultOn: false,
    render: (f) =>
      f.dpc
        ? `脳${f.dpc.neuro} / 心${f.dpc.cardio} / 呼${f.dpc.resp} / 消${f.dpc.digest} / 整${f.dpc.ortho}`
        : '—',
  },
  {
    id: 'hazard',
    label: '災害BCP・ハザード浸水リスク',
    shortLabel: 'ハザード判定',
    group: '災害・診療体制',
    defaultOn: false,
    render: (f) => {
      if (!f.hazard) return '想定区域外';
      const parts: string[] = [];
      if (f.hazard.flood) parts.push(`洪水(${f.hazard.flood})`);
      if (f.hazard.tsunami) parts.push(`津波(${f.hazard.tsunami})`);
      if (f.hazard.landslide) parts.push('土砂災害警戒');
      return parts.join('・') || '想定区域外';
    },
  },
  {
    id: 'dialysis',
    label: '人工透析関連 施設基準',
    shortLabel: '人工透析基準',
    group: '災害・診療体制',
    defaultOn: false,
    render: (f) => (f.dialysis_stds && f.dialysis_stds.length > 0 ? f.dialysis_stds.join('・') : '—'),
  },
  {
    id: 'doctors',
    label: '医師数（常勤 / 非常勤）',
    shortLabel: '医師数',
    group: '災害・診療体制',
    defaultOn: false,
    render: (f) =>
      f.doctors_ft != null || f.doctors_pt != null
        ? `常勤 ${f.doctors_ft ?? '—'}名 ／ 非常勤 ${f.doctors_pt ?? '—'}名`
        : '—',
  },
  {
    id: 'hours',
    label: '診療時間・オンライン/時間外対応',
    shortLabel: '診療時間・対応',
    group: '災害・診療体制',
    defaultOn: false,
    render: (f) => {
      const extras = [
        f.tags.includes('online_care') ? 'オンライン診療' : '',
        f.tags.includes('after_hours') ? '時間外加算' : '',
      ].filter(Boolean);
      const base = f.hours_summary || '';
      if (!base && extras.length === 0) return '—';
      return [base, extras.length > 0 ? `【${extras.join('・')}】` : ''].filter(Boolean).join(' ');
    },
  },
  {
    id: 'contact',
    label: '所在地 / 電話番号',
    shortLabel: '所在地・電話',
    group: '災害・診療体制',
    defaultOn: false,
    render: (f) => `${f.address} ／ ${f.tel || '—'}`,
  },
];

const DEFAULT_SELECTED_IDS = COMPARE_ITEMS.filter((it) => it.defaultOn).map((it) => it.id);
const POLICY_PRESET_IDS = [
  'basic',
  'beds',
  'bfr_vision',
  'labels',
  'standards',
  'emergency_ops',
  'outpatient',
  'dpc_total',
  'hazard',
];

export function FacilityCompareModal({
  open,
  facilities,
  onRemove,
  onClear,
  onClose,
  onToast,
}: FacilityCompareModalProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>(DEFAULT_SELECTED_IDS);
  const [pickerOpen, setPickerOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );

  const activeRows = useMemo(
    () => COMPARE_ITEMS.filter((it) => selectedIds.includes(it.id)),
    [selectedIds]
  );

  if (!open) return null;

  const toggleItem = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleDownloadCsv = () => {
    if (activeRows.length === 0) {
      onToast('比較項目を1つ以上選択してください');
      return;
    }
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const lines = [
      ['比較項目', ...facilities.map((f) => f.name)].map(esc).join(','),
      ...activeRows.map((r) => [r.label, ...facilities.map((f) => r.render(f))].map(esc).join(',')),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sakai_facility_compare_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onToast('選択中の項目で比較表CSVをダウンロードしました');
  };

  const groups: CompareItemDef['group'][] = ['基本・病床・構想', '実績・DPC・外来', '災害・診療体制'];

  return (
    <div
      className="no-print fixed inset-0 bg-slate-900/55 z-[60] flex items-center justify-center p-2.5 sm:p-3"
      role="dialog"
      aria-modal="true"
      aria-labelledby="compareModalTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-2xl w-full max-w-5xl max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2 flex-wrap shrink-0">
          <h2 id="compareModalTitle" className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
            <Scale className="w-5 h-5 text-blue-700 shrink-0" />
            <span>医療機関 横並び比較（{facilities.length} / 4施設）</span>
          </h2>
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setPickerOpen((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-bold cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-blue-700" />
              <span>比較項目 ({selectedIds.length}/{COMPARE_ITEMS.length})</span>
              {pickerOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
            {facilities.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">比較CSV出力</span>
                  <span className="sm:hidden">CSV</span>
                </button>
                <button
                  type="button"
                  onClick={onClear}
                  className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-bold cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">全解除</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-slate-200/70 hover:bg-slate-300/70 flex items-center justify-center text-slate-600 cursor-pointer"
              aria-label="閉じる"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Selectable Comparison Items Drawer */}
        {pickerOpen && (
          <div className="px-4 sm:px-5 py-3 bg-blue-50/50 border-b border-slate-200 space-y-2.5 shrink-0">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="text-[11px] font-extrabold text-slate-700">
                比較する項目を選択（クリックでON/OFF・CSV出力にも連動）
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setSelectedIds(DEFAULT_SELECTED_IDS)}
                  className="px-2 py-1 rounded-md bg-white hover:bg-blue-100 border border-blue-200 text-[10.5px] font-bold text-blue-800 cursor-pointer"
                >
                  標準（病床・医療構想・施設基準）
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds(POLICY_PRESET_IDS)}
                  className="px-2 py-1 rounded-md bg-white hover:bg-blue-100 border border-slate-300 text-[10.5px] font-bold text-slate-700 cursor-pointer"
                >
                  政策・実績分析セット
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds(COMPARE_ITEMS.map((i) => i.id))}
                  className="px-2 py-1 rounded-md bg-white hover:bg-slate-100 border border-slate-300 text-[10.5px] font-bold text-slate-700 cursor-pointer"
                >
                  すべて選択
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              {groups.map((grp) => (
                <div key={grp} className="flex items-start gap-2 flex-wrap sm:flex-nowrap">
                  <span className="text-[10px] font-bold text-slate-500 sm:w-28 shrink-0 pt-1">{grp}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {COMPARE_ITEMS.filter((it) => it.group === grp).map((it) => {
                      const active = selectedIds.includes(it.id);
                      return (
                        <button
                          key={it.id}
                          type="button"
                          onClick={() => toggleItem(it.id)}
                          aria-pressed={active}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                            active
                              ? 'bg-blue-700 border-blue-700 text-white shadow-xs'
                              : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {active && <Check className="w-3 h-3" />}
                          <span>{it.shortLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Comparison Table */}
        <div className="p-3 sm:p-4 overflow-auto flex-1">
          {facilities.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-400">
              施設詳細カードまたは一覧から「比較に追加」を押すと最大4施設を並べて比較できます。
            </div>
          ) : activeRows.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              上の「比較する項目を選択」から、比較したい項目を1つ以上選んでください。
            </div>
          ) : (
            <table className="w-full min-w-[460px] text-xs border-collapse">
              <thead>
                <tr className="bg-slate-900 text-white">
                  <th className="py-2.5 px-2.5 sm:px-3 text-left font-bold min-w-[120px] sm:w-48 whitespace-nowrap sticky left-0 bg-slate-900">
                    比較項目
                  </th>
                  {facilities.map((f) => (
                    <th key={f.code} className="py-2.5 px-2.5 sm:px-3 text-left font-bold min-w-[175px] sm:min-w-[190px]">
                      <div className="flex items-start justify-between gap-2">
                        <span className="leading-snug">{f.name}</span>
                        <button
                          type="button"
                          onClick={() => onRemove(f.code)}
                          className="text-slate-400 hover:text-white shrink-0 cursor-pointer"
                          aria-label={`${f.name}を比較から外す`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {activeRows.map((r, idx) => (
                  <tr key={r.id} className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                    <td className="py-2.5 px-2.5 sm:px-3 font-extrabold text-slate-700 align-top sticky left-0 bg-inherit border-r border-slate-200 min-w-[120px]">
                      {r.shortLabel}
                      <span className="hidden sm:inline font-normal text-[10px] text-slate-500 block">
                        {r.label !== r.shortLabel ? r.label : ''}
                      </span>
                    </td>
                    {facilities.map((f) => (
                      <td key={f.code} className="py-2.5 px-3 text-slate-800 align-top leading-relaxed">
                        {r.render(f)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
