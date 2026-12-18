import { Download, Scale, Trash2, X } from 'lucide-react';
import type { Facility } from '../types/medical';

interface FacilityCompareModalProps {
  open: boolean;
  facilities: Facility[];
  onRemove: (code: string) => void;
  onClear: () => void;
  onClose: () => void;
  onToast: (msg: string) => void;
}

export function FacilityCompareModal({
  open,
  facilities,
  onRemove,
  onClear,
  onClose,
  onToast,
}: FacilityCompareModalProps) {
  if (!open) return null;

  const rows: { label: string; render: (f: Facility) => string }[] = [
    { label: '行政区 / 区分', render: (f) => `${f.ward} ／ ${f.type}${f.status === '休止' ? '（休止中）' : ''}` },
    { label: '届出総病床数', render: (f) => (f.total_beds > 0 ? `${f.total_beds.toLocaleString()}床（${f.beds || '—'}）` : '無床') },
    {
      label: '病床機能報告（4機能）',
      render: (f) =>
        f.bed_func
          ? `高度${f.bed_func.highly_acute} / 急性${f.bed_func.acute} / 回復${f.bed_func.recovery} / 慢性${f.bed_func.chronic}`
          : '—',
    },
    {
      label: '救急車受入 / 全身麻酔',
      render: (f) =>
        f.bed_func
          ? `${f.bed_func.ambulance?.toLocaleString() ?? '—'}件 / ${f.bed_func.general_anesthesia?.toLocaleString() ?? '—'}件`
          : '—',
    },
    {
      label: '年間初診 / 紹介・逆紹介率',
      render: (f) =>
        f.outpatient
          ? `${f.outpatient.first_visits?.toLocaleString() ?? '—'}件 / ${f.outpatient.referral_rate ?? '—'}%・${f.outpatient.reverse_referral_rate ?? '—'}%`
          : '—',
    },
    {
      label: 'CT / MRI 配置台数',
      render: (f) => (f.outpatient ? `CT ${f.outpatient.ct_count}台 ／ MRI ${f.outpatient.mri_count}台` : '—'),
    },
    {
      label: 'DPC年間退院総数（手術）',
      render: (f) => (f.dpc ? `${f.dpc.total.toLocaleString()}件（手術 ${f.dpc.surgery.toLocaleString()}件）` : '—'),
    },
    {
      label: 'DPC主要疾患（脳/心/呼吸/消化）',
      render: (f) =>
        f.dpc ? `脳${f.dpc.neuro} / 心${f.dpc.cardio} / 呼${f.dpc.resp} / 消${f.dpc.digest}` : '—',
    },
    {
      label: 'ハザードリスク判定',
      render: (f) => {
        if (!f.hazard) return '想定区域外';
        const parts: string[] = [];
        if (f.hazard.flood) parts.push(`洪水(${f.hazard.flood})`);
        if (f.hazard.tsunami) parts.push(`津波(${f.hazard.tsunami})`);
        if (f.hazard.landslide) parts.push('土砂災害警戒');
        return parts.join('・') || '想定区域外';
      },
    },
    { label: '診療時間概要', render: (f) => f.hours_summary || '—' },
    {
      label: 'オンライン / 時間外対応',
      render: (f) =>
        [
          f.tags.includes('online_care') ? 'オンライン診療' : '',
          f.tags.includes('after_hours') ? '時間外加算' : '',
        ]
          .filter(Boolean)
          .join('・') || '—',
    },
    { label: '指定区分・機能', render: (f) => (f.labels || []).join('／') || '—' },
    { label: '標榜診療科', render: (f) => (f.departments || []).join('・') || '—' },
    { label: '所在地 / 電話', render: (f) => `${f.address} ／ ${f.tel || '—'}` },
  ];

  const handleDownloadCsv = () => {
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const lines = [
      ['比較項目', ...facilities.map((f) => f.name)].map(esc).join(','),
      ...rows.map((r) => [r.label, ...facilities.map((f) => r.render(f))].map(esc).join(',')),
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
    onToast('施設比較表CSVをダウンロードしました');
  };

  return (
    <div
      className="no-print fixed inset-0 bg-slate-900/55 z-[60] flex items-center justify-center p-3"
      role="dialog"
      aria-modal="true"
      aria-labelledby="compareModalTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-2xl w-full max-w-5xl max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
          <h2 id="compareModalTitle" className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <Scale className="w-5 h-5 text-blue-700" />
            医療機関 横並び比較（{facilities.length} / 4施設）
          </h2>
          <div className="flex items-center gap-2">
            {facilities.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  比較CSV出力
                </button>
                <button
                  type="button"
                  onClick={onClear}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-bold cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  全解除
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-slate-200/70 hover:bg-slate-300/70 flex items-center justify-center text-slate-600 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 overflow-auto">
          {facilities.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-400">
              施設詳細カードまたは一覧から「比較に追加」を押すと最大4施設を並べて比較できます。
            </div>
          ) : (
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-900 text-white">
                  <th className="py-2.5 px-3 text-left font-bold w-40 sticky left-0 bg-slate-900">比較項目</th>
                  {facilities.map((f) => (
                    <th key={f.code} className="py-2.5 px-3 text-left font-bold min-w-[200px]">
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
                {rows.map((r, idx) => (
                  <tr key={r.label} className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                    <td className="py-2.5 px-3 font-extrabold text-slate-700 align-top sticky left-0 bg-inherit border-r border-slate-200">
                      {r.label}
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
