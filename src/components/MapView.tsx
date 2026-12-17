import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Layers, LocateFixed, Search } from 'lucide-react';
import type { BasemapId, Facility, FilterState } from '../types/medical';
import {
  computeTier,
  DEPT_GROUP_MAP,
  getCategoryDef,
  TIER_LEGEND,
  TIER_STYLE_MAP,
  WARD_COLORS,
  WARD_LABEL_POS,
  WARD_ORDER,
} from '../constants/categories';
import type { WardsGeoJson } from '../utils/mapRenderer';

interface MapViewProps {
  facilities: Facility[];
  wardsGeo: WardsGeoJson | null;
  filter: FilterState;
  wardCounts: Record<string, number>;
  selectedCode: string | null;
  zoomTrigger: { ward: string; seq: number };
  flyTarget: { lat: number; lng: number; seq: number } | null;
  onSelectWard: (ward: string) => void;
  onSelectFacility: (code: string) => void;
  onOpenMobileFilter: () => void;
  onToast: (msg: string) => void;
}

const BASEMAP_ORDER: { id: BasemapId; name: string; url?: string; attribution?: string }[] = [
  {
    id: 'gsi_pale',
    name: '淡色地図',
    url: 'https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png',
    attribution: '&copy; 国土地理院（淡色地図）',
  },
  {
    id: 'gsi_std',
    name: '標準地図',
    url: 'https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png',
    attribution: '&copy; 国土地理院（標準地図）',
  },
  {
    id: 'esri_street',
    name: 'Esri地図',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri',
  },
  {
    id: 'blank',
    name: '白地図',
  },
];

export function MapView({
  facilities,
  wardsGeo,
  filter,
  wardCounts,
  selectedCode,
  zoomTrigger,
  flyTarget,
  onSelectWard,
  onSelectFacility,
  onOpenMobileFilter,
  onToast,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const wardGeoLayerRef = useRef<L.GeoJSON | null>(null);
  const wardLayerMapRef = useRef<Record<string, L.Layer>>({});
  const wardLabelsLayerRef = useRef<L.LayerGroup | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const userMarkerRef = useRef<L.CircleMarker | null>(null);
  const canvasRendererRef = useRef<L.Canvas | null>(null);
  const sakaiBoundsRef = useRef<L.LatLngBounds | null>(null);

  const [basemapIdx, setBasemapIdx] = useState(0);
  const onSelectWardRef = useRef(onSelectWard);
  const onSelectFacilityRef = useRef(onSelectFacility);
  const selectedWardRef = useRef(filter.selectedWard);
  onSelectWardRef.current = onSelectWard;
  onSelectFacilityRef.current = onSelectFacility;
  selectedWardRef.current = filter.selectedWard;

  // Initialize Leaflet Map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const canvasRenderer = L.canvas({ padding: 0.5, tolerance: 8 });
    canvasRendererRef.current = canvasRenderer;

    const map = L.map(containerRef.current, {
      center: [34.535, 135.495],
      zoom: 12,
      zoomControl: true,
      preferCanvas: true,
      renderer: canvasRenderer,
    });

    L.control.scale({ imperial: false, position: 'bottomright' }).addTo(map);
    wardLabelsLayerRef.current = L.layerGroup().addTo(map);
    markersLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const handleResize = () => map.invalidateSize();
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Update Basemap
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }
    const cfg = BASEMAP_ORDER[basemapIdx];
    if (cfg.url) {
      tileLayerRef.current = L.tileLayer(cfg.url, {
        attribution: cfg.attribution || '',
        maxZoom: 18,
        crossOrigin: true,
      }).addTo(map);
    }
  }, [basemapIdx]);

  // Load Ward GeoJSON layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !wardsGeo) return;
    if (wardGeoLayerRef.current) {
      map.removeLayer(wardGeoLayerRef.current);
    }
    const layerMap: Record<string, L.Layer> = {};
    const geoLayer = L.geoJSON(wardsGeo as unknown as GeoJSON.GeoJsonObject, {
      style: (feat) => {
        const w = feat?.properties?.ward || '';
        return {
          color: '#1e3a8a',
          weight: 2,
          fillColor: WARD_COLORS[w] || '#64748b',
          fillOpacity: 0.06,
        };
      },
      onEachFeature: (feat, layer) => {
        const w = feat.properties?.ward;
        if (!w) return;
        layerMap[w] = layer;
        layer.on('click', () => {
          onSelectWardRef.current(selectedWardRef.current === w ? 'all' : w);
        });
      },
    }).addTo(map);

    wardLayerMapRef.current = layerMap;
    wardGeoLayerRef.current = geoLayer;
    const bounds = geoLayer.getBounds();
    sakaiBoundsRef.current = bounds;
    map.fitBounds(bounds, { padding: [24, 24] });
  }, [wardsGeo]);

  // Update ward polygon styles & ward count labels
  useEffect(() => {
    const labelsLayer = wardLabelsLayerRef.current;
    if (!labelsLayer) return;

    Object.entries(wardLayerMapRef.current).forEach(([w, layer]) => {
      const path = layer as L.Path;
      const isSel = filter.selectedWard === w;
      const isDim = filter.selectedWard !== 'all' && !isSel;
      path.setStyle({
        color: isSel ? '#0f172a' : '#1e3a8a',
        weight: isSel ? 3.2 : 2,
        fillOpacity: isSel ? 0.14 : isDim ? 0.015 : 0.06,
        opacity: isDim ? 0.4 : 0.88,
      });
    });

    labelsLayer.clearLayers();
    WARD_ORDER.forEach((w) => {
      const pos = WARD_LABEL_POS[w];
      if (!pos) return;
      const icon = L.divIcon({
        className: '',
        html: `<div class="ward-map-label">${w} (${wardCounts[w] ?? 0})</div>`,
        iconSize: [78, 22],
        iconAnchor: [39, 11],
      });
      L.marker(pos, { icon, interactive: false }).addTo(labelsLayer);
    });
  }, [filter.selectedWard, wardCounts]);

  // Zoom to ward when requested
  useEffect(() => {
    const map = mapRef.current;
    if (!map || zoomTrigger.seq === 0) return;
    if (zoomTrigger.ward === 'all') {
      if (sakaiBoundsRef.current) {
        map.fitBounds(sakaiBoundsRef.current, { padding: [24, 24] });
      }
    } else {
      const layer = wardLayerMapRef.current[zoomTrigger.ward] as L.FeatureGroup | undefined;
      if (layer && typeof layer.getBounds === 'function') {
        map.fitBounds(layer.getBounds(), { padding: [32, 32], maxZoom: 15 });
      }
    }
  }, [zoomTrigger]);

  // Fly to selected facility
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyTarget) return;
    map.flyTo([flyTarget.lat, flyTarget.lng], Math.max(map.getZoom(), 15), { duration: 0.45 });
  }, [flyTarget]);

  // Render facility markers on fast Canvas renderer
  useEffect(() => {
    const layer = markersLayerRef.current;
    const renderer = canvasRendererRef.current;
    if (!layer || !renderer) return;

    layer.clearLayers();
    const isMobile = window.innerWidth < 1024;
    const tierOrder: Record<string, number> = {
      general_clinic: 1,
      major_clinic: 2,
      dialysis_clinic: 3,
      other_hospital: 4,
      emergency_psych: 5,
      emergency_general: 6,
      disaster_tertiary: 7,
    };

    const sorted = [...facilities].sort(
      (a, b) => (tierOrder[computeTier(a)] || 0) - (tierOrder[computeTier(b)] || 0)
    );

    sorted.forEach((f) => {
      if (typeof f.lat !== 'number' || typeof f.lng !== 'number') return;
      const tier = computeTier(f);
      const st = TIER_STYLE_MAP[tier];
      const isSel = selectedCode === f.code;
      const isSusp = f.status === '休止';
      const r = (isMobile ? st.radius + 1.5 : st.radius) + (isSel ? 3 : 0);

      const m = L.circleMarker([f.lat, f.lng], {
        renderer,
        radius: isSusp ? Math.max(r, 5.5) : r,
        fillColor: isSusp ? '#94a3b8' : st.fill,
        color: isSel ? '#0f172a' : isSusp ? '#d97706' : '#ffffff',
        weight: isSel ? 3 : isSusp ? 2.4 : tier === 'general_clinic' ? 1.2 : 1.8,
        fillOpacity: isSusp ? 0.78 : 0.92,
      });

      const deptPreview = (f.departments || []).slice(0, 3).join('・');
      m.bindTooltip(
        `<div style="font-weight:700">${isSusp ? '<span style="color:#b45309">【休止】</span>' : ''}${f.name}（${f.ward}）</div>${
          deptPreview ? `<div style="font-size:11px;color:#475569">${deptPreview}</div>` : ''
        }`,
        { direction: 'top', offset: [0, -6] }
      );
      m.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        onSelectFacilityRef.current(f.code);
      });
      m.addTo(layer);
    });
  }, [facilities, selectedCode]);

  const handleLocate = () => {
    const map = mapRef.current;
    if (!map) return;
    if (!navigator.geolocation) {
      onToast('このブラウザでは現在地取得に対応していません');
      return;
    }
    onToast('現在地を取得中...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        if (userMarkerRef.current) map.removeLayer(userMarkerRef.current);
        userMarkerRef.current = L.circleMarker([latitude, longitude], {
          radius: 8,
          fillColor: '#2563eb',
          color: '#ffffff',
          weight: 3,
          fillOpacity: 1,
        })
          .bindTooltip('現在地')
          .addTo(map);
        map.flyTo([latitude, longitude], 14, { duration: 0.6 });
        onToast('現在地を表示しました');
      },
      () => onToast('現在地を取得できませんでした'),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const catLabel = getCategoryDef(filter.categoryKey).label;
  const deptPill =
    filter.selectedDeptGroups.length > 0
      ? `・${filter.selectedDeptGroups.map((k) => DEPT_GROUP_MAP[k]?.shortLabel || k).slice(0, 2).join('/')}${
          filter.selectedDeptGroups.length > 2 ? '+' : ''
        }`
      : '';

  return (
    <div className="relative flex-1 min-w-0 h-full">
      <div ref={containerRef} className="w-full h-full z-0" />

      {/* Top Ward Quick-Zoom Bar */}
      <div className="absolute top-2.5 left-12 right-2.5 z-10 pointer-events-none flex items-center">
        <div className="pointer-events-auto bg-white/95 backdrop-blur border border-slate-200 rounded-xl p-1 shadow-md flex items-center gap-1 overflow-x-auto no-scrollbar max-w-full">
          {(['all', ...WARD_ORDER] as const).map((w) => {
            const active = filter.selectedWard === w;
            return (
              <button
                key={w}
                type="button"
                onClick={() => onSelectWard(w)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                  active ? 'bg-slate-900 text-white shadow-xs' : 'bg-slate-50 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {w === 'all' ? '堺市全体' : w}
              </button>
            );
          })}
        </div>
      </div>

      {/* Right Floating Map Tools */}
      <div className="absolute top-16 right-2.5 z-10 flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => setBasemapIdx((prev) => (prev + 1) % BASEMAP_ORDER.length)}
          className="inline-flex items-center gap-1.5 bg-white/95 hover:bg-slate-100 border border-slate-300 text-slate-800 rounded-xl px-2.5 py-2 text-xs font-bold shadow-md cursor-pointer"
          title="背景地図を切替"
        >
          <Layers className="w-3.5 h-3.5 text-blue-700" />
          <span>{BASEMAP_ORDER[basemapIdx].name}</span>
        </button>
        <button
          type="button"
          onClick={handleLocate}
          className="inline-flex items-center gap-1.5 bg-white/95 hover:bg-slate-100 border border-slate-300 text-slate-800 rounded-xl px-2.5 py-2 text-xs font-bold shadow-md cursor-pointer"
          title="現在地を表示"
        >
          <LocateFixed className="w-3.5 h-3.5 text-blue-700" />
          <span>現在地</span>
        </button>
      </div>

      {/* Mobile Floating Filter Trigger Pill */}
      <button
        type="button"
        onClick={onOpenMobileFilter}
        className="lg:hidden absolute left-2.5 bottom-3 z-10 flex items-center gap-2 bg-slate-900/95 text-white px-3.5 py-2.5 rounded-full text-xs font-bold shadow-lg max-w-[calc(100%-20px)] cursor-pointer"
      >
        <Search className="w-3.5 h-3.5 shrink-0 text-blue-300" />
        <span className="truncate">
          {filter.selectedWard === 'all' ? '' : `${filter.selectedWard}・`}
          {catLabel}
          {deptPill}
        </span>
        <span className="bg-blue-600 text-white px-2 py-0.5 rounded-full text-[11px] shrink-0">
          {facilities.length}件
        </span>
      </button>

      {/* Desktop Legend */}
      <div className="hidden lg:block absolute bottom-7 left-3 z-10 bg-white/95 backdrop-blur border border-slate-200 rounded-xl px-3 py-2.5 shadow-md text-[11px]">
        <div className="font-extrabold text-slate-900 mb-1.5">凡例（マーカータップで詳細）</div>
        <div className="space-y-1">
          {TIER_LEGEND.map((item) => (
            <div key={item.tier} className="flex items-center gap-2 text-slate-700 font-medium">
              <span
                className="w-2.5 h-2.5 rounded-full border border-white shadow-xs shrink-0"
                style={{ backgroundColor: item.fill }}
              />
              <span>{item.label}</span>
            </div>
          ))}
          <div className="flex items-center gap-2 text-amber-800 font-semibold pt-0.5 border-t border-slate-100">
            <span className="w-2.5 h-2.5 rounded-full bg-slate-400 border-2 border-amber-600 shrink-0" />
            <span>休止中医療機関</span>
          </div>
        </div>
      </div>
    </div>
  );
}
