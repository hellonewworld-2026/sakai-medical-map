import { useEffect, useState } from 'react';
import {
  Download,
  ExternalLink,
  FileSpreadsheet,
  GitBranch,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { DatasetMeta, Facility, FacilityType } from '../types/medical';
import { computeTier, TAG_CATALOG, WARD_ORDER } from '../constants/categories';
import { classifyDeptGroups, importKinkiExcelFile } from '../utils/kinkiParser';

interface DataUpdateModalProps {
  open: boolean;
  initialTab?: 'kinki' | 'single' | 'bulk' | 'github';
  initialEditCode?: string | null;
  facilities: Facility[];
  meta: DatasetMeta;
  isCustomData: boolean;
  onClose: () => void;
  onSaveFacilities: (next: Facility[], nextMeta?: Partial<DatasetMeta>, toastMsg?: string) => void;
  onResetToOfficial: () => void;
  onDownloadCsv: (rows: Facility[]) => void;
  onToast: (msg: string) => void;
}

const GITHUB_REPO_URL = 'https://github.com/hellonewworld-2026/sakai-medical-map';

export function DataUpdateModal({
  open,
  initialTab = 'kinki',
  initialEditCode = null,
  facilities,
  meta,
  isCustomData,
  onClose,
  onSaveFacilities,
  onResetToOfficial,
  onDownloadCsv,
  onToast,
}: DataUpdateModalProps) {
  const [tab, setTab] = useState<'kinki' | 'single' | 'bulk' | 'github'>(initialTab);
  const [importingExcel, setImportingExcel] = useState(false);

  // Single edit form state
  const [editCode, setEditCode] = useState<string>('');
  const [fName, setFName] = useState('');
  const [fWard, setFWard] = useState<string>('堺区');
  const [fType, setFType] = useState<FacilityType>('病院');
  const [fBeds, setFBeds] = useState(0);
  const [fAddress, setFAddress] = useState('堺市堺区');
  const [fTel, setFTel] = useState('');
  const [fDepts, setFDepts] = useState('');
  const [fLat, setFLat] = useState(34.5733);
  const [fLng, setFLng] = useState(135.483);
  const [fTags, setFTags] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Meta state
  const [verLabel, setVerLabel] = useState(meta.versionLabel);
  const [srcNote, setSrcNote] = useState(meta.sourceNote);
  const [remoteUrl, setRemoteUrl] = useState('');
  const [syncBusy, setSyncBusy] = useState(false);

  const loadIntoForm = (code: string) => {
    setEditCode(code);
    setConfirmDelete(false);
    const f = code ? facilities.find((x) => x.code === code) : null;
    setFName(f ? f.name : '');
    setFWard(f ? f.ward : '堺区');
    setFType(f ? f.type : '病院');
    setFBeds(f ? f.total_beds || 0 : 0);
    setFAddress(f ? f.address : '堺市堺区');
    setFTel(f ? f.tel || '' : '');
    setFDepts(f ? (f.departments || []).join('、') : '');
    setFLat(f ? f.lat : 34.5733);
    setFLng(f ? f.lng : 135.483);
    setFTags(f ? [...f.tags] : []);
  };

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setVerLabel(meta.versionLabel);
    setSrcNote(meta.sourceNote);
    loadIntoForm(initialEditCode || '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialTab, initialEditCode]);

  if (!open) return null;

  const handleKinkiExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportingExcel(true);
    try {
      const res = await importKinkiExcelFile(file, facilities);
      const kindLabel = res.kind === 'sisetukijun' ? '施設基準届出名簿' : 'コード内容別医療機関一覧（全医科）';
      onSaveFacilities(
        res.facilities,
        {
          versionLabel: res.asOfLabel || meta.versionLabel,
          updatedAt: new Date().toISOString().slice(0, 10),
          sourceNote: `${file.name}（${kindLabel}）をブラウザ取込反映`,
        },
        `${kindLabel}を反映しました（更新 ${res.updatedCount}件・新規 ${res.addedCount}件）`
      );
      onClose();
    } catch (err) {
      onToast('Excel読込エラー: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setImportingExcel(false);
      e.target.value = '';
    }
  };

  const handleSaveSingle = (e: React.FormEvent) => {
    e.preventDefault();
    const depts = fDepts
      .split(/[、,・\s　]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const deptGroups = classifyDeptGroups(depts);
    const baseTags = new Set(fTags);
    if (fType === '病院') baseTags.add('hospital');
    else {
      baseTags.add('clinic');
      if (fType === '有床診療所') baseTags.add('clinic_with_beds');
    }
    if (baseTags.has('cancer_national') || baseTags.has('cancer_pref')) baseTags.add('cancer');
    if (baseTags.has('pediatric_core') || baseTags.has('pediatric_regional')) baseTags.add('pediatric');

    const labels = TAG_CATALOG.filter((c) => baseTags.has(c.tag)).map((c) => c.label);
    const existing = editCode ? facilities.find((x) => x.code === editCode) : null;

    const updated: Facility = {
      ...(existing || {
        zip: '',
        status: '現存',
        dialysis_stds: [],
        highlight_stds: [],
        start_dates: {},
      }),
      code: existing ? existing.code : `CUSTOM_${Date.now()}`,
      name: fName.trim(),
      ward: fWard,
      type: fType,
      total_beds: Number(fBeds) || 0,
      beds: Number(fBeds) > 0 ? `計${Number(fBeds)}床` : '',
      address: fAddress.trim(),
      tel: fTel.trim(),
      departments: depts,
      dept_groups: deptGroups,
      tags: Array.from(baseTags).sort(),
      labels,
      lat: Number(fLat),
      lng: Number(fLng),
      tier: 'general_clinic',
    };
    updated.tier = computeTier(updated);

    const next = existing
      ? facilities.map((x) => (x.code === existing.code ? updated : x))
      : [updated, ...facilities];

    onSaveFacilities(next, { updatedAt: new Date().toISOString().slice(0, 10) }, `「${updated.name}」を保存しました`);
    onClose();
  };

  const handleDeleteSingle = () => {
    if (!editCode) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    const target = facilities.find((x) => x.code === editCode);
    const next = facilities.filter((x) => x.code !== editCode);
    onSaveFacilities(next, { updatedAt: new Date().toISOString().slice(0, 10) }, `「${target?.name}」を削除しました`);
    onClose();
  };

  const handleExportJson = () => {
    const payload = { meta, facilities };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sakai_medical_data_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onToast('全施設JSONファイルを書き出しました');
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed.facilities) ? parsed.facilities : null;
      if (!list || !list.length) throw new Error('施設配列が見つかりません');
      onSaveFacilities(list, parsed.meta || {}, `JSONから${list.length}件を読み込みました`);
      onClose();
    } catch (err) {
      onToast('JSON読込エラー: ' + (err instanceof Error ? err.message : String(err)));
    }
    e.target.value = '';
  };

  const handleRemoteSync = async () => {
    if (!remoteUrl.trim()) return;
    setSyncBusy(true);
    try {
      const res = await fetch(remoteUrl.trim(), { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const parsed = await res.json();
      const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed.facilities) ? parsed.facilities : null;
      if (!list || !list.length) throw new Error('有効な施設JSONではありません');
      onSaveFacilities(list, parsed.meta || {}, `URLから${list.length}件を同期しました`);
      onClose();
    } catch (err) {
      onToast('URL同期エラー: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setSyncBusy(false);
    }
  };

  const sortedForSelect = [...facilities].sort(
    (a, b) => a.ward.localeCompare(b.ward, 'ja') || a.name.localeCompare(b.name, 'ja')
  );

  return (
    <div
      className="no-print fixed inset-0 bg-slate-900/55 z-[60] flex items-center justify-center p-3"
      role="dialog"
      aria-modal="true"
      aria-labelledby="updateModalTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-2xl w-full max-w-3xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div>
            <h2 id="updateModalTitle" className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <RefreshCw className="w-4 h-4 text-emerald-600" />
              公式データ更新・施設管理
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              近畿厚生局Excelの直接取込・大阪府指定の編集・GitHub Actions月次自動更新に対応
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-200/70 hover:bg-slate-300/70 flex items-center justify-center text-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-slate-200 bg-white overflow-x-auto no-scrollbar shrink-0">
          {(
            [
              { id: 'kinki', label: '近畿厚生局Excel取込' },
              { id: 'single', label: '施設・大阪府指定の編集' },
              { id: 'bulk', label: 'JSON / CSV / URL同期' },
              { id: 'github', label: 'GitHub自動更新パイプライン' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-4 py-2.5 text-xs font-bold border-b-2 whitespace-nowrap cursor-pointer transition ${
                tab === t.id
                  ? 'border-blue-700 text-blue-700 bg-blue-50/50'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs flex-1">
          {/* TAB 1: KINKI BUREAU EXCEL IMPORT */}
          {tab === 'kinki' && (
            <div className="space-y-4">
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-extrabold text-emerald-900">
                  <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
                  <span>近畿厚生局の公式Excel (.xlsx) をブラウザでそのまま取り込み</span>
                </div>
                <p className="text-slate-700 leading-relaxed">
                  近畿厚生局ホームページで毎月公開される以下の大阪府（医科）Excelファイルをアップロードすると、堺市内の全医科医療機関・診療科・病床数・施設基準（透析・在宅・回復期・地域包括ケア等）を自動判別してマップへ即座に反映します。
                </p>
                <ul className="list-disc pl-5 text-slate-600 space-y-1">
                  <li>
                    <strong>コード内容別医療機関一覧表（全体・医科）</strong>：例{' '}
                    <code className="bg-white px-1 py-0.5 rounded border">2026.12_kikanzentai_osaka_ika.xlsx</code>
                  </li>
                  <li>
                    <strong>届出受理医療機関名簿（施設基準・医科）</strong>：例{' '}
                    <code className="bg-white px-1 py-0.5 rounded border">s2026.12_sisetukijun_osaka_ika.xlsx</code>
                  </li>
                </ul>
                <div className="pt-1 flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold cursor-pointer shadow-xs">
                    {importingExcel ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                    <span>{importingExcel ? '解析中...' : '近畿厚生局 Excel (.xlsx) を選択して反映'}</span>
                    <input
                      type="file"
                      accept=".xlsx,.xls"
                      onChange={handleKinkiExcelUpload}
                      disabled={importingExcel}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
                <div className="font-extrabold text-slate-800">近畿厚生局・大阪府の公式ダウンロードページ</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <a
                    href="https://kouseikyoku.mhlw.go.jp/kinki/tyousa/shinkishitei.html"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between p-2.5 rounded-lg bg-white border border-slate-200 hover:border-blue-300 text-slate-800 font-bold no-underline"
                  >
                    <span>近畿厚生局 指定一覧（全体・医科）</span>
                    <ExternalLink className="w-3.5 h-3.5 text-blue-600" />
                  </a>
                  <a
                    href="https://kouseikyoku.mhlw.go.jp/kinki/gyomu/gyomu/hoken_kikan/shitei_jokyo_00004.html"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between p-2.5 rounded-lg bg-white border border-slate-200 hover:border-blue-300 text-slate-800 font-bold no-underline"
                  >
                    <span>近畿厚生局 施設基準届出名簿</span>
                    <ExternalLink className="w-3.5 h-3.5 text-blue-600" />
                  </a>
                  <a
                    href="https://www.pref.osaka.lg.jp/o100020/iryo/keikaku/r8sakaishi-kyogikai.html"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between p-2.5 rounded-lg bg-white border border-slate-200 hover:border-blue-300 text-slate-800 font-bold no-underline"
                  >
                    <span>大阪府 堺市保健医療協議会（救急告示）</span>
                    <ExternalLink className="w-3.5 h-3.5 text-blue-600" />
                  </a>
                  <a
                    href="https://www.pref.osaka.lg.jp/o100020/iryo/byouin/chiikiiryousienn.html"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between p-2.5 rounded-lg bg-white border border-slate-200 hover:border-blue-300 text-slate-800 font-bold no-underline"
                  >
                    <span>大阪府 地域医療支援病院一覧</span>
                    <ExternalLink className="w-3.5 h-3.5 text-blue-600" />
                  </a>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: SINGLE FACILITY & OSAKA DESIGNATION EDITOR */}
          {tab === 'single' && (
            <form onSubmit={handleSaveSingle} className="space-y-3.5">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="font-bold text-slate-700">編集する施設を選択</label>
                  <button
                    type="button"
                    onClick={() => loadIntoForm('')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-700 text-white font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    新規施設を登録
                  </button>
                </div>
                <select
                  value={editCode}
                  onChange={(e) => loadIntoForm(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold"
                >
                  <option value="">-- 新規施設として登録 --</option>
                  {sortedForSelect.map((f) => (
                    <option key={f.code} value={f.code}>
                      [{f.ward}] {f.name}（{f.type}）
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-600 mb-1">医療機関名 *</label>
                  <input
                    required
                    value={fName}
                    onChange={(e) => setFName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">行政区 *</label>
                  <select
                    value={fWard}
                    onChange={(e) => setFWard(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                  >
                    {WARD_ORDER.map((w) => (
                      <option key={w} value={w}>
                        {w}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">施設区分 *</label>
                  <select
                    value={fType}
                    onChange={(e) => setFType(e.target.value as FacilityType)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="病院">病院</option>
                    <option value="有床診療所">有床診療所</option>
                    <option value="診療所">診療所</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">総病床数</label>
                  <input
                    type="number"
                    min={0}
                    value={fBeds}
                    onChange={(e) => setFBeds(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">所在地 *</label>
                  <input
                    required
                    value={fAddress}
                    onChange={(e) => setFAddress(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">電話番号</label>
                  <input
                    value={fTel}
                    onChange={(e) => setFTel(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-600 mb-1">標榜診療科（読点「、」区切り）</label>
                  <input
                    value={fDepts}
                    onChange={(e) => setFDepts(e.target.value)}
                    placeholder="例：内科、消化器内科、循環器内科、小児科"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">緯度 (lat) *</label>
                  <input
                    type="number"
                    step="0.000001"
                    required
                    value={fLat}
                    onChange={(e) => setFLat(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">経度 (lng) *</label>
                  <input
                    type="number"
                    step="0.000001"
                    required
                    value={fLng}
                    onChange={(e) => setFLng(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
              </div>

              <div>
                <div className="font-bold text-slate-600 mb-1.5">大阪府指定区分・施設機能タグ（複数選択可）</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 bg-slate-50 border border-slate-200 rounded-xl p-3 max-h-48 overflow-y-auto">
                  {TAG_CATALOG.map((item) => {
                    const checked = fTags.includes(item.tag);
                    return (
                      <label key={item.tag} className="flex items-center gap-1.5 text-[11px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setFTags((prev) =>
                              prev.includes(item.tag) ? prev.filter((t) => t !== item.tag) : [...prev, item.tag]
                            )
                          }
                        />
                        <span>{item.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                {editCode ? (
                  <button
                    type="button"
                    onClick={handleDeleteSingle}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {confirmDelete ? '本当に削除する（再タップ）' : 'この施設を削除'}
                  </button>
                ) : (
                  <div />
                )}
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-extrabold cursor-pointer"
                >
                  保存してマップへ反映
                </button>
              </div>
            </form>
          )}

          {/* TAB 3: BULK JSON/CSV & URL SYNC */}
          {tab === 'bulk' && (
            <div className="space-y-4">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
                <div className="font-extrabold text-slate-800">基準日・出典メモの設定</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    value={verLabel}
                    onChange={(e) => setVerLabel(e.target.value)}
                    placeholder="基準日ラベル（例: 令和9年4月1日現在）"
                    className="px-3 py-2 rounded-lg border border-slate-300 bg-white"
                  />
                  <input
                    value={srcNote}
                    onChange={(e) => setSrcNote(e.target.value)}
                    placeholder="出典・更新メモ"
                    className="px-3 py-2 rounded-lg border border-slate-300 bg-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onSaveFacilities(
                      facilities,
                      { versionLabel: verLabel, sourceNote: srcNote },
                      '基準日・出典メモを更新しました'
                    )
                  }
                  className="px-3.5 py-1.5 rounded-lg bg-blue-700 text-white font-bold cursor-pointer"
                >
                  基準日を保存
                </button>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
                <div className="font-extrabold text-slate-800">JSON / CSV 一括書き出し・読み込み</div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleExportJson}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 font-bold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    JSONを書き出す
                  </button>
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-bold cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    JSONを読み込む
                    <input type="file" accept=".json,application/json" onChange={handleImportJson} className="hidden" />
                  </label>
                  <button
                    type="button"
                    onClick={() => onDownloadCsv(facilities)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 font-bold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    全施設CSV（Excel用）
                  </button>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
                <div className="font-extrabold text-slate-800">外部JSON URLから同期</div>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={remoteUrl}
                    onChange={(e) => setRemoteUrl(e.target.value)}
                    placeholder="https://.../sakai_facilities.json"
                    className="flex-1 px-3 py-2 rounded-lg border border-slate-300 bg-white"
                  />
                  <button
                    type="button"
                    disabled={syncBusy}
                    onClick={handleRemoteSync}
                    className="px-3.5 py-2 rounded-lg bg-slate-900 text-white font-bold cursor-pointer disabled:opacity-50"
                  >
                    {syncBusy ? '同期中...' : '今すぐ同期'}
                  </button>
                </div>
              </div>

              {isCustomData && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-center justify-between gap-3">
                  <div className="text-amber-900">
                    現在ブラウザ内に一時更新データを保存中です。GitHub上の最新公式データへ戻すこともできます。
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onResetToOfficial();
                      onClose();
                    }}
                    className="px-3 py-2 rounded-lg bg-red-600 text-white font-bold shrink-0 cursor-pointer"
                  >
                    公式データに戻す
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: GITHUB ACTIONS PIPELINE */}
          {tab === 'github' && (
            <div className="space-y-4">
              <div className="bg-slate-900 text-white rounded-xl p-4 space-y-2">
                <div className="flex items-center gap-2 text-sm font-extrabold">
                  <GitBranch className="w-4 h-4 text-blue-400" />
                  <span>GitHub Actions による完全自動データ更新</span>
                </div>
                <p className="text-slate-300 leading-relaxed">
                  このアプリは単一HTMLではなくGitHubリポジトリ上でデータとプログラムを分離管理しています。毎月5日に
                  <strong>近畿厚生局（全医科指定一覧・施設基準）</strong>および
                  <strong>厚生労働省 医療情報ネット（ナビイ）</strong>
                  の最新データを自動取得し、国土地理院APIでジオコーディングして自動公開します。
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <a
                    href={`${GITHUB_REPO_URL}/actions/workflows/update-data.yml`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold no-underline"
                  >
                    GitHub Actions で今すぐ最新化を実行
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <a
                    href={`${GITHUB_REPO_URL}/blob/main/config/osaka_designations.yaml`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold no-underline"
                  >
                    大阪府指定マスタ (YAML) を編集
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
                <div className="font-extrabold text-slate-800">更新パイプラインの構成</div>
                <ol className="list-decimal pl-5 space-y-1.5 text-slate-700">
                  <li>
                    <code className="bg-white px-1 py-0.5 rounded border">pipeline/update_data.py</code>
                    ：近畿厚生局・医療情報ネット・大阪府YAMLを自動突合し、<code className="bg-white px-1 rounded">public/data/sakai_facilities.json</code> を再生成
                  </li>
                  <li>
                    <code className="bg-white px-1 py-0.5 rounded border">config/osaka_designations.yaml</code>
                    ：救急告示・災害拠点・地域医療支援病院・がん拠点・紹介受診重点等の大阪府指定区分を管理（GitHub画面上から直接編集可能）
                  </li>
                  <li>
                    <code className="bg-white px-1 py-0.5 rounded border">pipeline/check_osaka_sources.py</code>
                    ：大阪府公式ページ・PDFの更新ハッシュを監視し、変更があれば通知
                  </li>
                </ol>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
