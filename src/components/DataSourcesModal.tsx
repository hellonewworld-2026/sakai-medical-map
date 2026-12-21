import { CalendarClock, CheckCircle2, Database, ExternalLink, GitBranch, ShieldCheck, X } from 'lucide-react';
import type { DatasetMeta } from '../types/medical';
import { formatDateJp } from '../utils/filters';

interface DataSourcesModalProps {
  open: boolean;
  meta: DatasetMeta;
  onClose: () => void;
}

const GITHUB_REPO_URL = 'https://github.com/hellonewworld-2026/sakai-medical-map';

export function DataSourcesModal({ open, meta, onClose }: DataSourcesModalProps) {
  if (!open) return null;
  const updatedJp = formatDateJp(meta.updatedAt) || meta.updatedAt;

  return (
    <div
      className="no-print fixed inset-0 bg-slate-900/55 z-[60] flex items-center justify-center p-3"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dataSourcesModalTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div>
            <h2 id="dataSourcesModalTitle" className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Database className="w-5 h-5 text-blue-700 shrink-0" />
              データ出典・自動更新状況
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              公開データはすべて公式オープンデータから GitHub Actions で自動更新されます
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-200/70 hover:bg-slate-300/70 flex items-center justify-center text-slate-600 cursor-pointer"
            aria-label="閉じる"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {/* Auto-update status */}
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 space-y-1.5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="font-extrabold text-emerald-950 inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                自動更新パイプライン稼働中（毎月1日 自動実行）
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white text-emerald-800 border border-emerald-200 font-bold text-[11px]">
                <CalendarClock className="w-3 h-3" />
                最終更新: {updatedJp}
              </span>
            </div>
            <p className="text-emerald-900/90 leading-relaxed">
              基準時点: <strong>{meta.versionLabel}</strong> ／ 閲覧者は操作不要で常に最新の公式データを参照できます。
              データの手動更新・再実行は管理者（リポジトリ作成者）の GitHub アカウントからのみ実行可能です。
            </p>
          </div>

          {/* Admin GitHub Actions Link */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="font-extrabold text-slate-900 inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-blue-700" />
                管理者向け：GitHub Actions データ更新ワークフロー
              </div>
              <p className="text-[11px] text-slate-500">
                作成者の GitHub ログイン状態でのみ手動更新（Run workflow）が実行できます。
              </p>
            </div>
            <a
              href={`${GITHUB_REPO_URL}/actions/workflows/update-data.yml`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold no-underline"
            >
              <GitBranch className="w-3.5 h-3.5" />
              GitHub Actionsを開く
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          {/* Integrated Official Databases */}
          <div>
            <h3 className="font-extrabold text-slate-900 mb-2">統合している公式データベース一覧</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {[
                { label: '近畿厚生局：コード内容別医療機関一覧（医科・歯科・薬局）', url: meta.sources?.kinkiListPage },
                { label: '近畿厚生局：届出受理医療機関名簿（全675施設基準）', url: meta.sources?.kinkiStdPage },
                { label: '厚労省：医療情報ネット（ナビイ）診療時間・詳細', url: meta.sources?.mhlwNaviPage },
                { label: '厚労省：病床機能報告・外来機能報告オープンデータ', url: meta.sources?.mhlwVisionPage },
                { label: '厚労省：DPC退院患者調査（施設別MDC実績）', url: meta.sources?.mhlwDpcPage },
                { label: '厚労省：介護サービス情報公表（訪問看護ステーション）', url: meta.sources?.mhlwKaigoPage },
                { label: '堺市：区域別年齢別人口統計表（公式XLS）', url: meta.sources?.sakaiPopPage },
                {
                  label: `堺市教育委員会：市立小・中学校の通学区域（${meta.schoolDistricts?.asOf || '最新'}更新）／境界線：国土数値情報A27・A32（統合補正済）`,
                  url: meta.sources?.sakaiSchoolDistrictPage || meta.schoolDistricts?.indexUrl,
                },
                { label: '社人研：日本の地域別将来推計人口（2040/2050推計）', url: meta.sources?.ipssFuturePopPage },
              ]
                .filter((x) => x.url)
                .map((item) => (
                  <a
                    key={item.label}
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 hover:bg-blue-50 border border-slate-200 text-slate-800 no-underline"
                  >
                    <span className="font-semibold leading-snug">{item.label}</span>
                    <ExternalLink className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  </a>
                ))}
            </div>
          </div>

          {/* Osaka Prefecture Designations */}
          {meta.sources?.osakaSources && (
            <div>
              <h3 className="font-extrabold text-slate-900 mb-2">大阪府 医療計画・救急・災害指定資料（変更自動検知対象）</h3>
              <div className="space-y-1.5">
                {Object.entries(meta.sources.osakaSources).map(([key, src]) => (
                  <a
                    key={key}
                    href={src.urls[0]}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 hover:bg-blue-50 border border-slate-200 text-slate-800 no-underline"
                  >
                    <span className="font-semibold truncate">{src.title}</span>
                    <span className="text-[10.5px] text-slate-500 shrink-0 inline-flex items-center gap-1">
                      {src.as_of}
                      <ExternalLink className="w-3 h-3 text-blue-600" />
                    </span>
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
