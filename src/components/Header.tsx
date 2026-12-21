import { BarChart3, CalendarClock, Database, FileDown, List, Map as MapIcon, RotateCcw, Scale, Share2, Smartphone } from 'lucide-react';
import type { ActiveTab, DatasetMeta } from '../types/medical';
import { formatDateJp } from '../utils/filters';

interface HeaderProps {
  meta: DatasetMeta;
  totalCount: number;
  hospCount: number;
  clinicCount: number;
  suspendedCount: number;
  compareCount: number;
  activeTab: ActiveTab;
  canInstallApp?: boolean;
  exportPageCount?: number;
  onInstallApp?: () => void;
  onTabChange: (tab: ActiveTab) => void;
  onOpenExport: () => void;
  onOpenSources: () => void;
  onOpenCompare: () => void;
  onShareUrl: () => void;
  onResetView: () => void;
}

export function Header({
  meta,
  totalCount,
  hospCount,
  clinicCount,
  suspendedCount,
  compareCount,
  activeTab,
  canInstallApp,
  exportPageCount = 0,
  onInstallApp,
  onTabChange,
  onOpenExport,
  onOpenSources,
  onOpenCompare,
  onShareUrl,
  onResetView,
}: HeaderProps) {
  const updatedJp = formatDateJp(meta.updatedAt);

  return (
    <header className="no-print bg-white border-b border-slate-200 shrink-0 z-40 shadow-xs">
      <div className="h-13 lg:h-14 px-2.5 lg:px-4 flex items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div className="w-8 h-8 rounded-lg bg-blue-700 text-white flex items-center justify-center font-black text-sm shrink-0 shadow-xs">
            堺
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <h1 className="text-[13.5px] sm:text-sm lg:text-[15px] font-extrabold text-slate-900 truncate">
                堺市 全医科医療機関マップ
              </h1>
              <span className="hidden sm:inline-flex text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 bg-blue-50 text-blue-700 border-blue-200">
                {meta.versionLabel}
              </span>
              {updatedJp && (
                <span
                  className="hidden md:inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 shrink-0"
                  title={meta.updatedAtIso ? `最終データ更新日時: ${meta.updatedAtIso}` : undefined}
                >
                  <CalendarClock className="w-3 h-3 text-slate-500" />
                  最終更新: {updatedJp}
                </span>
              )}
            </div>
            <p className="hidden lg:block text-[11px] text-slate-500 truncate mt-0.5">
              全{totalCount.toLocaleString()}医科施設（病院 {hospCount}・診療所 {clinicCount}／うち休止 {suspendedCount}）｜{' '}
              {meta.sourceNote}
            </p>
          </div>
        </div>

        {/* Desktop Navigation Tabs */}
        <nav className="hidden lg:flex items-center bg-slate-100 p-1 rounded-xl shrink-0" aria-label="表示切替">
          {(
            [
              { id: 'map', label: 'マップ検索', icon: MapIcon },
              { id: 'list', label: '施設一覧', icon: List },
              { id: 'analytics', label: '集計・分析', icon: BarChart3 },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  active ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right Actions */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {canInstallApp && onInstallApp && (
            <button
              type="button"
              onClick={onInstallApp}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] lg:text-xs font-extrabold bg-emerald-600 hover:bg-emerald-700 text-white transition cursor-pointer shadow-xs whitespace-nowrap"
              title="ホーム画面に追加してアプリとして利用"
            >
              <Smartphone className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden xs:inline sm:inline">アプリ追加</span>
              <span className="sm:hidden">追加</span>
            </button>
          )}

          {compareCount > 0 && (
            <button
              type="button"
              onClick={onOpenCompare}
              className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg text-[11px] lg:text-xs font-extrabold bg-amber-500 hover:bg-amber-600 text-white transition cursor-pointer shadow-xs whitespace-nowrap"
              title="選択した医療機関を横並びで比較"
            >
              <Scale className="w-3.5 h-3.5 shrink-0" />
              <span>比較({compareCount})</span>
            </button>
          )}

          <button
            type="button"
            onClick={onShareUrl}
            className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 transition cursor-pointer"
            title="現在の絞り込み条件・ハザード表示を含む共有URLをコピー"
            aria-label="URL共有"
          >
            <Share2 className="w-3.5 h-3.5 text-blue-700" />
            <span className="hidden md:inline">URL共有</span>
          </button>

          <button
            type="button"
            onClick={onOpenExport}
            className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white transition cursor-pointer shadow-xs"
            title="PDF・PowerPoint・Excel・GeoJSON出力"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>PDF / PPTX出力</span>
            {exportPageCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-white text-indigo-700 font-extrabold text-[10px]">
                {exportPageCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenSources}
            className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-50 hover:bg-slate-200 text-slate-700 border border-slate-300 transition cursor-pointer"
            title="データ出典・GitHub自動更新状況を確認"
            aria-label="出典・更新"
          >
            <Database className="w-3.5 h-3.5 text-emerald-700" />
            <span className="hidden md:inline">出典・更新</span>
          </button>

          <button
            type="button"
            onClick={onResetView}
            className="hidden xl:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-50 hover:bg-slate-200 text-slate-700 border border-slate-300 transition cursor-pointer"
            title="堺市全域へ戻す"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>全域</span>
          </button>
        </div>
      </div>

      {/* Mobile Compact Update Date Strip */}
      <div className="sm:hidden px-3 py-1 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2 text-[10px] text-slate-600">
        <span className="inline-flex items-center gap-1 font-bold truncate">
          <CalendarClock className="w-3 h-3 text-blue-600 shrink-0" />
          <span className="truncate">{meta.versionLabel}{updatedJp ? `（更新: ${updatedJp}）` : ''}</span>
        </span>
        <span className="shrink-0 whitespace-nowrap font-semibold">
          全{totalCount}施設（休止{suspendedCount}）
        </span>
      </div>
    </header>
  );
}
