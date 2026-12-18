import { useState } from 'react';
import {
  Bike,
  Car,
  Crosshair,
  ExternalLink,
  Footprints,
  Loader2,
  LocateFixed,
  Navigation,
  Search,
  TrainFront,
  X,
} from 'lucide-react';
import type { Facility, RouteMode } from '../types/medical';
import { formatDistanceJp } from '../utils/filters';
import {
  buildGoogleTransitUrl,
  buildYahooTransitUrl,
  formatDurationJp,
  geocodeAddressGsi,
  SAKAI_HUB_ORIGINS,
  type RouteResult,
} from '../utils/routing';

export interface RouteOrigin {
  lat: number;
  lng: number;
  label: string;
}

interface RoutePanelProps {
  destination: Facility;
  origin: RouteOrigin | null;
  mode: RouteMode;
  routeResult: RouteResult | null;
  loading: boolean;
  error: string | null;
  pickingOrigin: boolean;
  onChangeMode: (mode: RouteMode) => void;
  onSetOrigin: (origin: RouteOrigin) => void;
  onTogglePickOrigin: () => void;
  onUseCurrentLocation: () => void;
  onClose: () => void;
}

const MODE_DEFS: { id: RouteMode; label: string; icon: typeof Footprints }[] = [
  { id: 'walk', label: '徒歩', icon: Footprints },
  { id: 'bicycle', label: '自転車', icon: Bike },
  { id: 'car', label: '自動車', icon: Car },
  { id: 'transit', label: '公共交通', icon: TrainFront },
];

export function RoutePanel({
  destination,
  origin,
  mode,
  routeResult,
  loading,
  error,
  pickingOrigin,
  onChangeMode,
  onSetOrigin,
  onTogglePickOrigin,
  onUseCurrentLocation,
  onClose,
}: RoutePanelProps) {
  const [searchText, setSearchText] = useState('');
  const [searching, setSearching] = useState(false);

  const handleSearchOrigin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchText.trim()) return;
    setSearching(true);
    try {
      const hit = await geocodeAddressGsi(searchText);
      if (hit) {
        onSetOrigin({ lat: hit.lat, lng: hit.lng, label: hit.title });
      }
    } finally {
      setSearching(false);
    }
  };

  return (
    <section
      className="no-print fixed lg:absolute left-2 right-2 lg:left-auto lg:right-3.5 bottom-16 lg:bottom-4 lg:w-[400px] max-h-[70dvh] bg-white rounded-2xl border border-blue-200 shadow-2xl z-30 flex flex-col overflow-hidden"
      aria-label="ルート・移動時間案内"
    >
      {/* Header */}
      <div className="px-4 py-3 bg-blue-900 text-white flex items-start justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="text-[10.5px] font-bold text-blue-200 inline-flex items-center gap-1">
            <Navigation className="w-3.5 h-3.5" />
            ルート・移動時間案内（交通マップ自動切替）
          </div>
          <h3 className="text-sm font-extrabold truncate mt-0.5">目的地: {destination.name}</h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-7 h-7 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center text-white shrink-0 cursor-pointer"
          aria-label="ルート案内を閉じる"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Body */}
      <div className="p-3.5 overflow-y-auto space-y-3 text-xs">
        {/* 4 Transport Mode Tabs */}
        <div className="grid grid-cols-4 gap-1 bg-slate-100 p-1 rounded-xl">
          {MODE_DEFS.map((m) => {
            const Icon = m.icon;
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onChangeMode(m.id)}
                className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  active ? 'bg-blue-700 text-white shadow-xs' : 'text-slate-600 hover:bg-white'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>

        {/* Origin Picker */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-extrabold text-slate-700 text-[11px]">出発地を指定</span>
            {origin && (
              <span className="text-[10.5px] font-bold text-blue-700 truncate max-w-[200px]">
                現在: {origin.label}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onUseCurrentLocation}
              className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-[11px] cursor-pointer"
            >
              <LocateFixed className="w-3.5 h-3.5" />
              現在地から
            </button>
            <button
              type="button"
              onClick={onTogglePickOrigin}
              className={`inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg border font-bold text-[11px] cursor-pointer ${
                pickingOrigin
                  ? 'bg-amber-500 border-amber-500 text-white'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5" />
              {pickingOrigin ? '地図上をタップ中...' : '地図クリックで指定'}
            </button>
          </div>

          {/* Address / Station Search */}
          <form onSubmit={handleSearchOrigin} className="flex gap-1">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="駅名・住所を入力（例: 堺東駅, 中百舌鳥）"
                className="w-full pl-8 pr-2 py-1.5 text-[11px] bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-bold text-[11px] cursor-pointer disabled:opacity-50"
            >
              {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : '設定'}
            </button>
          </form>

          {/* Quick Sakai Hub Stations */}
          <div>
            <div className="text-[10px] font-bold text-slate-500 mb-1">堺市主要駅・拠点からワンタップ</div>
            <div className="flex flex-wrap gap-1">
              {SAKAI_HUB_ORIGINS.map((st) => (
                <button
                  key={st.name}
                  type="button"
                  onClick={() => onSetOrigin({ lat: st.lat, lng: st.lng, label: st.name })}
                  className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold border cursor-pointer ${
                    origin?.label === st.name
                      ? 'bg-blue-700 border-blue-700 text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-blue-50'
                  }`}
                >
                  {st.name}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Route Result Card */}
        {loading && (
          <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 flex items-center justify-center gap-2 text-blue-800 font-bold">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>ルートと所要時間を計算中...</span>
          </div>
        )}

        {error && !loading && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-red-700 font-semibold">{error}</div>
        )}

        {routeResult && !loading && (
          <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-3 space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <div className="text-[10.5px] font-bold text-blue-700">
                  {mode === 'transit' ? '公共交通（概算・最寄り駅経由）' : '実道ルート計算結果'}
                </div>
                <div className="text-xl font-black text-slate-900 mt-0.5">
                  {formatDurationJp(routeResult.durationSeconds)}
                  <span className="text-sm font-bold text-slate-600 ml-2">
                    （{formatDistanceJp(routeResult.distanceMeters)}）
                  </span>
                </div>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white text-blue-800 border border-blue-200">
                {mode === 'walk'
                  ? '徒歩'
                  : mode === 'bicycle'
                  ? '自転車'
                  : mode === 'car'
                  ? '自動車'
                  : '公共交通'}
              </span>
            </div>

            {mode === 'transit' && routeResult.transitInfo && origin && (
              <div className="space-y-2 pt-1.5 border-t border-blue-200/70 text-[11px]">
                <div className="bg-white rounded-lg p-2 space-y-1 text-slate-700">
                  <div>
                    <span className="font-bold text-slate-500">出発最寄り駅: </span>
                    <strong>{routeResult.transitInfo.originStation.name}</strong>（
                    {routeResult.transitInfo.originStation.line}・徒歩約{routeResult.transitInfo.originWalkMin}分）
                  </div>
                  <div>
                    <span className="font-bold text-slate-500">病院最寄り駅: </span>
                    <strong>{routeResult.transitInfo.destStation.name}</strong>（
                    {routeResult.transitInfo.destStation.line}・徒歩約{routeResult.transitInfo.destWalkMin}分）
                  </div>
                  <div className="text-[10px] text-slate-500">
                    ※地図は南海・JR・御堂筋線・バス路線が見える公共交通マップへ自動切替中です。正確な時刻表・乗換案内は以下から開けます。
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <a
                    href={buildGoogleTransitUrl(origin, destination)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1 py-2 px-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-bold no-underline"
                  >
                    <span>Google乗換案内</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <a
                    href={buildYahooTransitUrl(
                      routeResult.transitInfo.originStation.name,
                      routeResult.transitInfo.destStation.name
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1 py-2 px-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold no-underline"
                  >
                    <span>Yahoo!乗換案内</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
