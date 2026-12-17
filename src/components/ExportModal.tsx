import { useEffect, useState } from 'react';
import { FileDown, FileText, Image as ImageIcon, Loader2, Presentation, X } from 'lucide-react';
import type { DatasetMeta, Facility, FilterState } from '../types/medical';
import { describeFilterSummary } from '../utils/filters';
import { generatePowerPointDeck, type ExportOptions } from '../utils/exportPptx';
import { generatePdfReport } from '../utils/exportPdf';
import { renderMapSnapshotDataUrl, type WardsGeoJson } from '../utils/mapRenderer';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  filteredFacilities: Facility[];
  allFacilities: Facility[];
  wardsGeo: WardsGeoJson | null;
  meta: DatasetMeta;
  filter: FilterState;
  onToast: (msg: string) => void;
}

export function ExportModal({
  open,
  onClose,
  filteredFacilities,
  allFacilities,
  wardsGeo,
  meta,
  filter,
  onToast,
}: ExportModalProps) {
  const [title, setTitle] = useState('堺市 医療機関マップ資料');
  const [subtitle, setSubtitle] = useState('');
  const [author, setAuthor] = useState('');
  const [basemap, setBasemap] = useState<'gsi_pale' | 'gsi_std' | 'blank'>('gsi_pale');
  const [showHospitalLabels, setShowHospitalLabels] = useState(true);
  const [includeCover, setIncludeCover] = useState(true);
  const [includeMap, setIncludeMap] = useState(true);
  const [includeWardSummary, setIncludeWardSummary] = useState(true);
  const [includeDeptBreakdown, setIncludeDeptBreakdown] = useState(true);
  const [includeFacilityList, setIncludeFacilityList] = useState(true);
  const [maxListRows, setMaxListRows] = useState(60);
  const [busyMode, setBusyMode] = useState<null | 'pptx' | 'pdf' | 'png'>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const filterSummary = describeFilterSummary(filter);

  useEffect(() => {
    if (!open || !wardsGeo) return;
    setSubtitle(filterSummary);
    let cancelled = false;
    setPreviewLoading(true);
    renderMapSnapshotDataUrl(filteredFacilities, wardsGeo, {
      width: 960,
      height: 610,
      selectedWard: filter.selectedWard,
      basemap,
      showHospitalLabels,
      showWardLabels: true,
    })
      .then((url) => {
        if (!cancelled) setPreviewUrl(url);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, basemap, showHospitalLabels, filteredFacilities, wardsGeo, filter.selectedWard, filterSummary]);

  if (!open) return null;

  const buildOptions = (): ExportOptions => ({
    title: title.trim() || '堺市 医療機関マップ資料',
    subtitle: subtitle.trim() || filterSummary,
    author: author.trim(),
    basemap,
    showHospitalLabels,
    includeCover,
    includeMap,
    includeWardSummary,
    includeDeptBreakdown,
    includeFacilityList,
    maxListRows,
  });

  const handleExportPptx = async () => {
    if (!wardsGeo) return;
    setBusyMode('pptx');
    try {
      await generatePowerPointDeck(filteredFacilities, allFacilities, wardsGeo, meta, filter, buildOptions());
      onToast('PowerPoint (.pptx) 資料をダウンロードしました');
    } catch (e) {
      onToast('PowerPoint生成エラー: ' + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusyMode(null);
    }
  };

  const handleExportPdf = async () => {
    if (!wardsGeo) return;
    setBusyMode('pdf');
    try {
      await generatePdfReport(filteredFacilities, allFacilities, wardsGeo, meta, filter, buildOptions());
      onToast('PDF資料をダウンロードしました');
    } catch (e) {
      onToast('PDF生成エラー: ' + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusyMode(null);
    }
  };

  const handleExportPng = async () => {
    if (!wardsGeo) return;
    setBusyMode('png');
    try {
      const dataUrl = await renderMapSnapshotDataUrl(filteredFacilities, wardsGeo, {
        width: 2000,
        height: 1280,
        selectedWard: filter.selectedWard,
        basemap,
        showHospitalLabels,
        showWardLabels: true,
      });
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `sakai_medical_map_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      onToast('高解像度マップ画像 (.png) をダウンロードしました');
    } catch (e) {
      onToast('画像生成エラー: ' + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusyMode(null);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 bg-slate-900/55 z-[60] flex items-center justify-center p-3"
      role="dialog"
      aria-modal="true"
      aria-labelledby="exportModalTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busyMode) onClose();
      }}
    >
      <div className="bg-white rounded-2xl w-full max-w-4xl max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div>
            <h2 id="exportModalTitle" className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <FileDown className="w-5 h-5 text-indigo-600" />
              PDF・PowerPoint資料出力
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              現在の絞り込み結果（<strong>{filteredFacilities.length.toLocaleString()}施設</strong>）をそのまま会議・報告書用資料に出力
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={!!busyMode}
            className="w-8 h-8 rounded-lg bg-slate-200/70 hover:bg-slate-300/70 flex items-center justify-center text-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
          {/* Left: Live Map Preview */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-slate-800">出力マップ プレビュー</span>
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'gsi_pale', label: '淡色地図' },
                    { id: 'gsi_std', label: '標準地図' },
                    { id: 'blank', label: '白地図' },
                  ] as const
                ).map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setBasemap(b.id)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                      basemap === b.id
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative aspect-[16/10] bg-slate-100 rounded-xl border border-slate-200 overflow-hidden flex items-center justify-center">
              {previewUrl ? (
                <img src={previewUrl} alt="出力マッププレビュー" className="w-full h-full object-contain" />
              ) : (
                <div className="text-slate-400">マップを描画中...</div>
              )}
              {previewLoading && (
                <div className="absolute inset-0 bg-white/60 flex items-center justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
                </div>
              )}
            </div>

            <label className="inline-flex items-center gap-2 text-slate-700 font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={showHospitalLabels}
                onChange={(e) => setShowHospitalLabels(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>主要病院の名称ラベルを地図上に表示する（重複回避配置）</span>
            </label>
          </div>

          {/* Right: Options */}
          <div className="lg:col-span-5 space-y-3.5">
            <div className="space-y-2">
              <div>
                <label className="block font-bold text-slate-600 mb-1">資料タイトル</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:border-indigo-600"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">サブタイトル / 抽出条件</label>
                <input
                  type="text"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:border-indigo-600"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">作成部署・担当者名（任意）</label>
                <input
                  type="text"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="例：堺市 健康医療推進課"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:border-indigo-600"
                />
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5">
              <div className="font-extrabold text-slate-800 mb-1">含めるスライド・ページ構成</div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={includeCover} onChange={(e) => setIncludeCover(e.target.checked)} />
                <span>表紙スライド（PowerPoint・KPIカード付）</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={includeMap} onChange={(e) => setIncludeMap(e.target.checked)} />
                <span>医療機関分布マップ＋抽出サマリー</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeWardSummary}
                  onChange={(e) => setIncludeWardSummary(e.target.checked)}
                />
                <span>行政区別 集計テーブル＆棒グラフ</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeDeptBreakdown}
                  onChange={(e) => setIncludeDeptBreakdown(e.target.checked)}
                />
                <span>診療科別 標榜医療機関数グラフ</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeFacilityList}
                  onChange={(e) => setIncludeFacilityList(e.target.checked)}
                />
                <span>対象医療機関一覧表</span>
              </label>

              {includeFacilityList && (
                <div className="pt-1.5 pl-5 flex items-center gap-2">
                  <span className="text-slate-600 font-semibold">一覧の掲載件数上限:</span>
                  <select
                    value={maxListRows}
                    onChange={(e) => setMaxListRows(Number(e.target.value))}
                    className="px-2 py-1 rounded-lg border border-slate-300 bg-white font-bold"
                  >
                    <option value={45}>上位 45件（病院・主要中心）</option>
                    <option value={60}>上位 60件</option>
                    <option value={150}>上位 150件</option>
                    <option value={0}>全 {filteredFacilities.length}件すべて</option>
                  </select>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer Buttons */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={!!busyMode}
            onClick={handleExportPng}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {busyMode === 'png' ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImageIcon className="w-4 h-4" />}
            地図画像のみ (.png)
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!!busyMode}
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold shadow-xs cursor-pointer disabled:opacity-50"
            >
              {busyMode === 'pdf' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
              PDF資料を出力 (.pdf)
            </button>
            <button
              type="button"
              disabled={!!busyMode}
              onClick={handleExportPptx}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-extrabold shadow-xs cursor-pointer disabled:opacity-50"
            >
              {busyMode === 'pptx' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Presentation className="w-4 h-4" />
              )}
              PowerPoint資料を出力 (.pptx)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
