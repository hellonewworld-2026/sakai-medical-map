import { useEffect, useState } from 'react';
import {
  Bike,
  Car,
  ChevronDown,
  ChevronUp,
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

const MODE_DEFS: { id: RouteMode; label: string; shortLabel: string; icon: typeof Footprints }[] = [
  { id: 'walk', label: '徒歩', shortLabel: '徒歩', icon: Footprints },
  { id: 'bicycle', label: '自転車', shortLabel: '自転車', icon: Bike },
  { id: 'car', label: '自動車', shortLabel: '車', icon: Car },
  { id: 'transit', label: '公共交通', shortLabel: '電車/バス', icon: TrainFront },
];

function isMobileViewport(): boolean {
  return typeof window !== 'undefined' && window.innerWidth < 1024;
}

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
  // On mobile, default to compact summary bar when an origin is already set so the map stays fully visible
  const [settingsOpen, setSettingsOpen] = useState<boolean>(() => !isMobileViewport() || !origin);

  // When entering map-pick mode on mobile, auto-collapse settings so the user can tap anywhere on the map
  useEffect(() => {
    if (pickingOrigin && isMobileViewport()) {
      setSettingsOpen(false);
    }
  }, [pickingOrigin]);

  const handleSelectOriginAndCollapse = (nextOrigin: RouteOrigin) => {
    onSetOrigin(nextOrigin);
    if (isMobileViewport()) {
      setSettingsOpen(false);
    }
  };

  const handleSearchOrigin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchText.trim()) return;
    setSearching(true);
    try {
      const hit = await geocodeAddressGsi(searchText);
      if (hit) {
        handleSelectOriginAndCollapse({ lat: hit.lat, lng: hit.lng, label: hit.title });
      }
    } finally {
      setSearching(false);
    }
  };

  const handleUseCurrentLocation = () => {
    onUseCurrentLocation();
    if (isMobileViewport()) {
      setSettingsOpen(false);
    }
  };

  const handleTogglePick = () => {
    onTogglePickOrigin();
    if (!pickingOrigin && isMobileViewport()) {
      setSettingsOpen(false);
    }
  };

  return (
    <section
      className={`no-print fixed lg:absolute left-2 right-2 lg:left-auto lg:right-3.5 bottom-16 lg:bottom-4 lg:w-[400px] bg-white rounded-2xl border border-blue-200 shadow-2xl z-30 flex flex-col overflow-hidden transition-all ${
        settingsOpen ? 'max-h-[48dvh] lg:max-h-[76dvh]' : 'max-h-[210px] lg:max-h-[76dvh]'
      }`}
      aria-label="ルート・移動時間案内"
    >
      {/* Header */}
      <div className="px-3 py-2 lg:px-4 lg:py-2.5 bg-blue-900 text-white flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setSettingsOpen((v) => !v)}
          className="min-w-0 flex-1 text-left cursor-pointer"
          aria-expanded={settingsOpen}
        >
          <div className="text-[10px] font-bold text-blue-200 inline-flex items-center gap-1">
            <Navigation className="w-3 h-3 shrink-0" />
            <span className="truncate">
              {pickingOrigin
                ? '地図上をタップして出発地を指定'
                : 'ルート案内（交通マップ自動切替）'}
            </span>
          </div>
          <h3 className="text-xs lg:text-sm font-extrabold truncate">目的地: {destination.name}</h3>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setSettingsOpen((v) => !v)}
            className="inline-flex items-center gap-0.5 px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[10.5px] font-bold cursor-pointer"
            title={settingsOpen ? '折りたたんで地図を広く見る' : '出発地を変更'}
          >
            {settingsOpen ? (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>地図を見る</span>
              </>
            ) : (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>出発地変更</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center text-white cursor-pointer"
            aria-label="ルート案内を閉じる"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Picking Origin Banner (Compact when minimized) */}
      {pickingOrigin && !settingsOpen && (
        <div className="px-3 py-2 bg-amber-50 border-b border-amber-200 flex items-center justify-between gap-2 text-[11px] font-bold text-amber-900">
          <span className="inline-flex items-center gap-1.5">
            <Crosshair className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            地図上の任意の場所をタップして出発地を設定してください
          </span>
          <button
            type="button"
            onClick={onTogglePickOrigin}
            className="px-2 py-0.5 rounded bg-amber-200 hover:bg-amber-300 text-amber-950 text-[10px] font-bold shrink-0 cursor-pointer"
          >
            解除
          </button>
        </div>
      )}

      {/* Always-visible Compact Controls: 4 Mode Tabs + Summary */}
      <div className="px-2.5 pt-2 pb-2 lg:px-3.5 lg:pt-3 lg:pb-2 bg-white border-b border-slate-100 shrink-0 space-y-2">
        <div className="grid grid-cols-4 gap-1 bg-slate-100 p-0.5 lg:p-1 rounded-xl">
          {MODE_DEFS.map((m) => {
            const Icon = m.icon;
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onChangeMode(m.id)}
                className={`flex items-center lg:flex-col justify-center gap-1 lg:gap-0.5 py-1.5 px-1 rounded-lg text-[10.5px] lg:text-[11px] font-bold transition cursor-pointer ${
                  active ? 'bg-blue-700 text-white shadow-xs' : 'text-slate-600 hover:bg-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 lg:w-4 lg:h-4 shrink-0" />
                <span className="hidden sm:inline">{m.label}</span>
                <span className="sm:hidden">{m.shortLabel}</span>
              </button>
            );
          })}
        </div>

        {/* Compact Route Result Row (always visible even when collapsed!) */}
        {loading && (
          <div className="bg-blue-50 border border-blue-100 rounded-lg px-2.5 py-1.5 flex items-center justify-center gap-2 text-[11px] text-blue-800 font-bold">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>ルートと所要時間を計算中...</span>
          </div>
        )}

        {error && !loading && (
          <div className="bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5 text-[11px] text-red-700 font-semibold">
            {error}
          </div>
        )}

        {routeResult && !loading && (
          <div className="bg-blue-50/75 border border-blue-200 rounded-xl px-2.5 py-1.5 lg:p-2.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] font-bold text-slate-500 truncate">
                  出発: <span className="text-blue-800">{origin?.label || '未設定'}</span>
                </div>
                <div className="text-base lg:text-lg font-black text-slate-900 leading-tight">
                  {formatDurationJp(routeResult.durationSeconds)}
                  <span className="text-xs font-bold text-slate-600 ml-1.5">
                    （{formatDistanceJp(routeResult.distanceMeters)}）
                  </span>
                </div>
              </div>

              {mode === 'transit' && routeResult.transitInfo && origin ? (
                <div className="flex items-center gap-1 shrink-0">
                  <a
                    href={buildGoogleTransitUrl(origin, destination)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-0.5 py-1 px-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-[10px] font-bold no-underline"
                  >
                    <span>Google乗換</span>
                    <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                  <a
                    href={buildYahooTransitUrl(
                      routeResult.transitInfo.originStation.name,
                      routeResult.transitInfo.destStation.name
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-0.5 py-1 px-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[10px] font-bold no-underline"
                  >
                    <span>Yahoo!</span>
                    <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                </div>
              ) : (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white text-blue-800 border border-blue-200 shrink-0">
                  {mode === 'walk'
                    ? '徒歩ルート'
                    : mode === 'bicycle'
                    ? '自転車ルート'
                    : mode === 'car'
                    ? '自動車ルート'
                    : '公共交通'}
                </span>
              )}
            </div>

            {mode === 'transit' && routeResult.transitInfo && settingsOpen && (
              <div className="bg-white rounded-lg p-2 space-y-0.5 text-[10.5px] text-slate-700 border border-blue-100">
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
              </div>
            )}
          </div>
        )}
      </div>

      {/* Expandable Origin Settings Body */}
      {settingsOpen && (
        <div className="p-2.5 lg:p-3.5 overflow-y-auto space-y-2 text-xs bg-slate-50/70">
          <div className="flex items-center justify-between gap-2">
            <span className="font-extrabold text-slate-700 text-[11px]">出発地を指定</span>
            {origin && (
              <span className="text-[10px] font-bold text-blue-700 truncate max-w-[180px]">
                現在: {origin.label}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={handleUseCurrentLocation}
              className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-[11px] cursor-pointer"
            >
              <LocateFixed className="w-3.5 h-3.5" />
              現在地から
            </button>
            <button
              type="button"
              onClick={handleTogglePick}
              className={`inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg border font-bold text-[11px] cursor-pointer ${
                pickingOrigin
                  ? 'bg-amber-500 border-amber-500 text-white'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5" />
              {pickingOrigin ? '地図上をタップ中...' : '地図タップで指定'}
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
                placeholder="駅名・住所（例: 堺東駅, 中百舌鳥）"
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

          {/* Quick Sakai Hub Stations (horizontal scroll on mobile, wrap on desktop) */}
          <div>
            <div className="text-[10px] font-bold text-slate-500 mb-1">堺市主要駅・拠点からワンタップ</div>
            <div className="flex gap-1 overflow-x-auto pb-1 lg:flex-wrap lg:overflow-visible">
              {SAKAI_HUB_ORIGINS.map((st) => (
                <button
                  key={st.name}
                  type="button"
                  onClick={() => handleSelectOriginAndCollapse({ lat: st.lat, lng: st.lng, label: st.name })}
                  className={`px-2 py-1 lg:py-0.5 rounded-md text-[10.5px] font-bold border whitespace-nowrap shrink-0 cursor-pointer ${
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
      )}
    </section>
  );
}
