import { BarChart3, FileDown, List, Map as MapIcon, RefreshCw, RotateCcw } from 'lucide-react';
import type { ActiveTab, DatasetMeta } from '../types/medical';

interface HeaderProps {
  meta: DatasetMeta;
  isCustomData: boolean;
  totalCount: number;
  hospCount: number;
  clinicCount: number;
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  onOpenExport: () => void;
  onOpenUpdate: () => void;
  onResetView: () => void;
}

export function Header({
  meta,
  isCustomData,
  totalCount,
  hospCount,
  clinicCount,
  activeTab,
  onTabChange,
  onOpenExport,
  onOpenUpdate,
  onResetView,
}: HeaderProps) {
  return (
    <header className="no-print h-14 bg-white border-b border-slate-200 px-3 lg:px-4 flex items-center justify-between gap-2 shrink-0 z-40 shadow-xs">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-8 h-8 rounded-lg bg-blue-700 text-white flex items-center justify-center font-black text-sm shrink-0 shadow-xs">
          堺
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-sm lg:text-[15px] font-extrabold text-slate-900 truncate">
              堺市 全医科医療機関マップ
            </h1>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                isCustomData
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-blue-50 text-blue-700 border-blue-200'
              }`}
            >
              {meta.versionLabel}
              {isCustomData ? ' (更新済)' : ''}
            </span>
          </div>
          <p className="hidden lg:block text-[11px] text-slate-500 truncate mt-0.5">
            全{totalCount.toLocaleString()}医科施設（病院 {hospCount}・診療所 {clinicCount}）｜ {meta.sourceNote}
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
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onOpenExport}
          className="inline-flex items-center gap-1.5 px-2.5 lg:px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white transition cursor-pointer shadow-xs"
          title="PDF・PowerPoint資料出力"
        >
          <FileDown className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">PDF / PPTX出力</span>
          <span className="sm:hidden">出力</span>
        </button>

        <button
          type="button"
          onClick={onOpenUpdate}
          className="inline-flex items-center gap-1.5 px-2.5 lg:px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white transition cursor-pointer shadow-xs"
          title="近畿厚生局・大阪府データの更新"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">データ更新</span>
        </button>

        <button
          type="button"
          onClick={onResetView}
          className="hidden lg:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-50 hover:bg-slate-200 text-slate-700 border border-slate-300 transition cursor-pointer"
          title="堺市全域へ戻す"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>全域</span>
        </button>
      </div>
    </header>
  );
}
