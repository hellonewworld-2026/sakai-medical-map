import { ExternalLink, FileDown, Building2, Stethoscope, Activity, Bed, CalendarClock } from 'lucide-react';
import type { DatasetMeta, Facility, FilterState } from '../types/medical';
import { DEPT_GROUPS, WARD_ORDER } from '../constants/categories';
import { formatDateJp, matchesStatus } from '../utils/filters';

interface AnalyticsViewProps {
  allFacilities: Facility[];
  filteredFacilities: Facility[];
  meta: DatasetMeta;
  filter: FilterState;
  onJumpDept: (deptKey: string) => void;
  onJumpWard: (ward: string) => void;
  onOpenExport: () => void;
}

export function AnalyticsView({
  allFacilities,
  filteredFacilities,
  meta,
  filter,
  onJumpDept,
  onJumpWard,
  onOpenExport,
}: AnalyticsViewProps) {
  const activeAll = allFacilities.filter((f) => matchesStatus(f, filter.statusFilter));
  const suspendedTotal = allFacilities.filter((f) => f.status === '休止').length;
  const hospCount = activeAll.filter((f) => f.type === '病院').length;
  const bedClinicCount = activeAll.filter((f) => f.type === '有床診療所').length;
  const clinicCount = activeAll.length - hospCount;
  const totalBeds = activeAll.reduce((s, f) => s + (f.total_beds || 0), 0);
  const updatedJp = formatDateJp(meta.updatedAt);

  const deptRanking = DEPT_GROUPS.map((g) => ({
    ...g,
    total: activeAll.filter((f) => (f.dept_groups || []).includes(g.key)).length,
    hospitals: activeAll.filter((f) => f.type === '病院' && (f.dept_groups || []).includes(g.key)).length,
  }))
    .filter((d) => d.total > 0)
    .sort((a, b) => b.total - a.total);

  const maxDept = Math.max(1, ...deptRanking.map((d) => d.total));

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 p-4 lg:p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Top Action Banner */}
        <div className="bg-gradient-to-r from-slate-900 to-blue-900 text-white rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 shadow-md">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-blue-300">
              <span>堺市 二次医療圏 医療資源ダッシュボード</span>
              {updatedJp && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 text-blue-100 border border-white/20 text-[11px]">
                  <CalendarClock className="w-3 h-3" />
                  最終更新日: {updatedJp}
                </span>
              )}
            </div>
            <h2 className="text-xl font-extrabold mt-1">堺市 全医科医療機関 集計・分析（{meta.versionLabel}）</h2>
            <p className="text-xs text-slate-300 mt-1">
              {meta.sourceNote}（うち休止医療機関 {suspendedTotal}施設）
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenExport}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-slate-900 hover:bg-blue-50 text-xs font-extrabold shadow-sm cursor-pointer"
          >
            <FileDown className="w-4 h-4 text-indigo-600" />
            この集計をPDF / PowerPoint資料で出力
          </button>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            {
              label: '全医科医療機関',
              value: `${activeAll.length.toLocaleString()} 施設`,
              sub: `現在マップ抽出: ${filteredFacilities.length}件`,
              icon: Building2,
              tone: 'text-blue-700 bg-blue-50',
            },
            {
              label: '病院 / 診療所',
              value: `${hospCount} / ${clinicCount}`,
              sub: `うち有床診療所 ${bedClinicCount}施設`,
              icon: Stethoscope,
              tone: 'text-emerald-700 bg-emerald-50',
            },
            {
              label: '救急告示 / 災害協力',
              value: `${activeAll.filter((f) => f.tags.includes('emergency_general')).length} / ${activeAll.filter((f) => f.tags.includes('disaster_coop')).length}`,
              sub: `救命救急・災害拠点 2病院`,
              icon: Activity,
              tone: 'text-red-700 bg-red-50',
            },
            {
              label: '総病床数',
              value: `${totalBeds.toLocaleString()} 床`,
              sub: `透析実施 ${activeAll.filter((f) => f.tags.includes('dialysis')).length}施設`,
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
                <div className="text-2xl font-black text-slate-900 mt-2">{card.value}</div>
                <div className="text-[11px] text-slate-500 mt-1">{card.sub}</div>
              </div>
            );
          })}
        </div>

        {/* Ward Summary Table */}
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-slate-900">行政区別・機能別 医療機関数（区名タップでマップへ）</h3>
            <span className="text-[11px] text-slate-500">全7行政区</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <th className="py-2.5 px-4 text-left font-bold">行政区</th>
                  <th className="py-2.5 px-3 text-right font-bold">全医科計</th>
                  <th className="py-2.5 px-3 text-right font-bold">病院</th>
                  <th className="py-2.5 px-3 text-right font-bold">一般救急</th>
                  <th className="py-2.5 px-3 text-right font-bold">精神救急</th>
                  <th className="py-2.5 px-3 text-right font-bold">災害拠点</th>
                  <th className="py-2.5 px-3 text-right font-bold">災害協力</th>
                  <th className="py-2.5 px-3 text-right font-bold">透析実施</th>
                  <th className="py-2.5 px-3 text-right font-bold">有床診療所</th>
                  <th className="py-2.5 px-3 text-right font-bold">在宅支援診</th>
                  <th className="py-2.5 px-4 text-right font-bold">総病床数</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {WARD_ORDER.map((w) => {
                  const wf = activeAll.filter((f) => f.ward === w);
                  return (
                    <tr key={w} className="hover:bg-blue-50/40">
                      <td className="py-2.5 px-4">
                        <button
                          type="button"
                          onClick={() => onJumpWard(w)}
                          className="font-extrabold text-blue-700 hover:underline cursor-pointer"
                        >
                          {w}
                        </button>
                      </td>
                      <td className="py-2.5 px-3 text-right font-extrabold text-slate-900">{wf.length}</td>
                      <td className="py-2.5 px-3 text-right">{wf.filter((f) => f.type === '病院').length}</td>
                      <td className="py-2.5 px-3 text-right">{wf.filter((f) => f.tags.includes('emergency_general')).length}</td>
                      <td className="py-2.5 px-3 text-right">{wf.filter((f) => f.tags.includes('emergency_psych')).length}</td>
                      <td className="py-2.5 px-3 text-right">{wf.filter((f) => f.tags.includes('disaster_base')).length}</td>
                      <td className="py-2.5 px-3 text-right">{wf.filter((f) => f.tags.includes('disaster_coop')).length}</td>
                      <td className="py-2.5 px-3 text-right">{wf.filter((f) => f.tags.includes('dialysis')).length}</td>
                      <td className="py-2.5 px-3 text-right">{wf.filter((f) => f.type === '有床診療所').length}</td>
                      <td className="py-2.5 px-3 text-right">{wf.filter((f) => f.tags.includes('home_support_clinic')).length}</td>
                      <td className="py-2.5 px-4 text-right font-semibold">
                        {wf.reduce((s, f) => s + (f.total_beds || 0), 0).toLocaleString()}
                      </td>
                    </tr>
                  );
                })}
                <tr className="bg-blue-50/70 font-extrabold text-slate-900 border-t-2 border-blue-200">
                  <td className="py-2.5 px-4">堺市合計</td>
                  <td className="py-2.5 px-3 text-right">{activeAll.length}</td>
                  <td className="py-2.5 px-3 text-right">{hospCount}</td>
                  <td className="py-2.5 px-3 text-right">{activeAll.filter((f) => f.tags.includes('emergency_general')).length}</td>
                  <td className="py-2.5 px-3 text-right">{activeAll.filter((f) => f.tags.includes('emergency_psych')).length}</td>
                  <td className="py-2.5 px-3 text-right">{activeAll.filter((f) => f.tags.includes('disaster_base')).length}</td>
                  <td className="py-2.5 px-3 text-right">{activeAll.filter((f) => f.tags.includes('disaster_coop')).length}</td>
                  <td className="py-2.5 px-3 text-right">{activeAll.filter((f) => f.tags.includes('dialysis')).length}</td>
                  <td className="py-2.5 px-3 text-right">{bedClinicCount}</td>
                  <td className="py-2.5 px-3 text-right">{activeAll.filter((f) => f.tags.includes('home_support_clinic')).length}</td>
                  <td className="py-2.5 px-4 text-right">{totalBeds.toLocaleString()}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* Department Distribution */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">診療科別 標榜医療機関数（タップで該当診療科をマップ表示）</h3>
              <p className="text-[11px] text-slate-500 mt-0.5">複数診療科を標榜する医療機関は各診療科に重複計上</p>
            </div>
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
      </div>
    </div>
  );
}
