import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Crosshair,
  Layers,
  LocateFixed,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Scan,
  Search,
  ShieldAlert,
  Target,
  X,
} from 'lucide-react';
import type {
  BasemapId,
  ChoroplethMode,
  Facility,
  FacilityTier,
  FilterState,
  HazardLayerId,
  StatusFilter,
} from '../types/medical';
import {
  ALL_CATEGORIES,
  CATEGORY_GROUPS,
  computeTier,
  DEPT_GROUP_MAP,
  DEPT_GROUPS,
  getCategoryDef,
  TIER_LEGEND,
  TIER_STYLE_MAP,
  WARD_COLORS,
  WARD_LABEL_POS,
  WARD_ORDER,
} from '../constants/categories';
import { formatDistanceJp } from '../utils/filters';
import { choroplethColor, HAZARD_LAYERS, type WardsGeoJson } from '../utils/mapRenderer';

interface MapViewProps {
  facilities: Facility[];
  wardsGeo: WardsGeoJson | null;
  filter: FilterState;
  wardCounts: Record<string, number>;
  selectedCode: string | null;
  zoomTrigger: { ward: string; seq: number };
  flyTarget: { lat: number; lng: number; seq: number } | null;
  hazards: HazardLayerId[];
  choroplethMode: ChoroplethMode;
  wardChoroplethValues: Record<string, number>;
  sidebarCollapsed: boolean;
  onToggleHazard: (id: HazardLayerId) => void;
  onChangeChoroplethMode: (mode: ChoroplethMode) => void;
  onToggleSidebar: () => void;
  onSelectWard: (ward: string) => void;
  onSelectFacility: (code: string) => void;
  onChangeFilter: (patch: Partial<FilterState>) => void;
  onResetFilters: () => void;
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

const RADIUS_PRESETS = [500, 1000, 2000, 3000, 5000] as const;

const TIER_TO_CAT: Record<FacilityTier, string> = {
  disaster_tertiary: 'disaster_base',
  emergency_general: 'emergency_general',
  emergency_psych: 'emergency_all',
  other_hospital: 'hospital',
  dialysis_clinic: 'dialysis',
  major_clinic: 'major_clinic',
  general_clinic: 'clinic_all',
};

export function MapView({
  facilities,
  wardsGeo,
  filter,
  wardCounts,
  selectedCode,
  zoomTrigger,
  flyTarget,
  hazards,
  choroplethMode,
  wardChoroplethValues,
  sidebarCollapsed,
  onToggleHazard,
  onChangeChoroplethMode,
  onToggleSidebar,
  onSelectWard,
  onSelectFacility,
  onChangeFilter,
  onResetFilters,
  onOpenMobileFilter,
  onToast,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const hazardLayerMapRef = useRef<Partial<Record<HazardLayerId, L.TileLayer>>>({});
  const wardGeoLayerRef = useRef<L.GeoJSON | null>(null);
  const wardLayerMapRef = useRef<Record<string, L.Layer>>({});
  const wardLabelsLayerRef = useRef<L.LayerGroup | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const radiusLayerRef = useRef<L.LayerGroup | null>(null);
  const userMarkerRef = useRef<L.CircleMarker | null>(null);
  const canvasRendererRef = useRef<L.Canvas | null>(null);
  const sakaiBoundsRef = useRef<L.LatLngBounds | null>(null);

  const [basemapIdx, setBasemapIdx] = useState(0);
  const [radiusPickMode, setRadiusPickMode] = useState(false);
  const [viewportLock, setViewportLock] = useState(false);
  const [layerMenuOpen, setLayerMenuOpen] = useState(false);

  const onSelectWardRef = useRef(onSelectWard);
  const onSelectFacilityRef = useRef(onSelectFacility);
  const onChangeFilterRef = useRef(onChangeFilter);
  const selectedWardRef = useRef(filter.selectedWard);
  const radiusPickModeRef = useRef(radiusPickMode);
  const radiusMetersRef = useRef(filter.radiusFilter?.radiusMeters || 1000);
  const viewportLockRef = useRef(viewportLock);

  onSelectWardRef.current = onSelectWard;
  onSelectFacilityRef.current = onSelectFacility;
  onChangeFilterRef.current = onChangeFilter;
  selectedWardRef.current = filter.selectedWard;
  radiusPickModeRef.current = radiusPickMode;
  radiusMetersRef.current = filter.radiusFilter?.radiusMeters || 1000;
  viewportLockRef.current = viewportLock;

  // Sync local viewportLock off if boundsFilter is cleared externally (e.g., reset button)
  useEffect(() => {
    if (!filter.boundsFilter && viewportLock) {
      setViewportLock(false);
    }
  }, [filter.boundsFilter, viewportLock]);

  // Invalidate map size when sidebar collapses/expands
  useEffect(() => {
    const t = window.setTimeout(() => mapRef.current?.invalidateSize(), 120);
    return () => window.clearTimeout(t);
  }, [sidebarCollapsed]);

  const placeRadiusAt = (lat: number, lng: number, radiusMeters?: number) => {
    const r = radiusMeters ?? radiusMetersRef.current;
    onChangeFilterRef.current({
      radiusFilter: { lat, lng, radiusMeters: r },
    });
    setRadiusPickMode(false);
  };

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
    radiusLayerRef.current = L.layerGroup().addTo(map);
    markersLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (radiusPickModeRef.current) {
        placeRadiusAt(e.latlng.lat, e.latlng.lng);
      }
    });

    map.on('moveend', () => {
      if (viewportLockRef.current) {
        const b = map.getBounds();
        onChangeFilterRef.current({
          boundsFilter: {
            south: b.getSouth(),
            west: b.getWest(),
            north: b.getNorth(),
            east: b.getEast(),
          },
        });
      }
    });

    const handleResize = () => map.invalidateSize();
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update cursor style when picking radius center
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.style.cursor = radiusPickMode ? 'crosshair' : '';
  }, [radiusPickMode]);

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
      tileLayerRef.current.bringToBack();
    }
  }, [basemapIdx]);

  // Sync GSI Hazard Map Tile Layers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    for (const def of HAZARD_LAYERS) {
      const existing = hazardLayerMapRef.current[def.id];
      const active = hazards.includes(def.id);
      if (active && !existing) {
        const layer = L.tileLayer(def.url, {
          opacity: 0.58,
          maxNativeZoom: def.maxNativeZoom,
          maxZoom: 18,
          crossOrigin: true,
          attribution: '&copy; ハザードマップポータルサイト（国土地理院）',
        }).addTo(map);
        hazardLayerMapRef.current[def.id] = layer;
      } else if (!active && existing) {
        map.removeLayer(existing);
        delete hazardLayerMapRef.current[def.id];
      }
    }
  }, [hazards]);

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
        layer.on('click', (e: L.LeafletMouseEvent) => {
          if (radiusPickModeRef.current) {
            L.DomEvent.stopPropagation(e);
            placeRadiusAt(e.latlng.lat, e.latlng.lng);
            return;
          }
          onSelectWardRef.current(selectedWardRef.current === w ? 'all' : w);
        });
      },
    }).addTo(map);

    wardLayerMapRef.current = layerMap;
    wardGeoLayerRef.current = geoLayer;
    const bounds = geoLayer.getBounds();
    sakaiBoundsRef.current = bounds;
    map.fitBounds(bounds, { padding: [24, 24] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wardsGeo]);

  // Update ward polygon styles (incl. Choropleth mode) & ward count labels
  useEffect(() => {
    const labelsLayer = wardLabelsLayerRef.current;
    if (!labelsLayer) return;

    const useChoro = choroplethMode !== 'none';
    const maxChoro = useChoro ? Math.max(1, ...Object.values(wardChoroplethValues)) : 1;

    Object.entries(wardLayerMapRef.current).forEach(([w, layer]) => {
      const path = layer as L.Path;
      const isSel = filter.selectedWard === w;
      const isDim = filter.selectedWard !== 'all' && !isSel;
      const fillColor = useChoro
        ? choroplethColor(wardChoroplethValues[w] || 0, maxChoro)
        : WARD_COLORS[w] || '#64748b';
      path.setStyle({
        color: isSel ? '#0f172a' : '#1e3a8a',
        weight: isSel ? 3.2 : 2,
        fillColor,
        fillOpacity: useChoro ? (isDim ? 0.08 : 0.34) : isSel ? 0.14 : isDim ? 0.015 : 0.06,
        opacity: isDim ? 0.4 : 0.88,
      });
    });

    labelsLayer.clearLayers();
    WARD_ORDER.forEach((w) => {
      const pos = WARD_LABEL_POS[w];
      if (!pos) return;
      const labelText =
        choroplethMode === 'per100k'
          ? `${w} (${(wardChoroplethValues[w] ?? 0).toFixed(1)}/10万)`
          : `${w} (${wardCounts[w] ?? 0})`;
      const icon = L.divIcon({
        className: '',
        html: `<div class="ward-map-label">${labelText}</div>`,
        iconSize: [choroplethMode === 'per100k' ? 116 : 78, 22],
        iconAnchor: [choroplethMode === 'per100k' ? 58 : 39, 11],
      });
      L.marker(pos, { icon, interactive: false }).addTo(labelsLayer);
    });
  }, [filter.selectedWard, wardCounts, choroplethMode, wardChoroplethValues]);

  // Render Radius Circle overlay on Leaflet map
  useEffect(() => {
    const layer = radiusLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    const rf = filter.radiusFilter;
    if (!rf) return;

    L.circle([rf.lat, rf.lng], {
      radius: rf.radiusMeters,
      color: '#2563eb',
      weight: 2.5,
      dashArray: '6 5',
      fillColor: '#3b82f6',
      fillOpacity: 0.12,
      interactive: false,
    }).addTo(layer);

    L.circleMarker([rf.lat, rf.lng], {
      radius: 6,
      fillColor: '#1d4ed8',
      color: '#ffffff',
      weight: 2.5,
      fillOpacity: 1,
      interactive: false,
    }).addTo(layer);
  }, [filter.radiusFilter]);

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

  // Render facility markers on fast Canvas renderer with same-building overlap grouping
  useEffect(() => {
    const map = mapRef.current;
    const layer = markersLayerRef.current;
    const renderer = canvasRendererRef.current;
    if (!map || !layer || !renderer) return;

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

    // Group overlapping facilities at exact same building/coordinate (~1m precision)
    const groups = new Map<string, Facility[]>();
    for (const f of facilities) {
      if (typeof f.lat !== 'number' || typeof f.lng !== 'number') continue;
      const key = `${f.lat.toFixed(5)},${f.lng.toFixed(5)}`;
      const arr = groups.get(key);
      if (arr) arr.push(f);
      else groups.set(key, [f]);
    }

    const groupedEntries = Array.from(groups.values()).map((items) => {
      items.sort((a, b) => (tierOrder[computeTier(b)] || 0) - (tierOrder[computeTier(a)] || 0));
      return { primary: items[0], items };
    });

    groupedEntries.sort(
      (a, b) => (tierOrder[computeTier(a.primary)] || 0) - (tierOrder[computeTier(b.primary)] || 0)
    );

    groupedEntries.forEach(({ primary, items }) => {
      const f = primary;
      const isCluster = items.length > 1;
      const tier = computeTier(f);
      const st = TIER_STYLE_MAP[tier];
      const isSel = items.some((x) => x.code === selectedCode);
      const isSusp = !isCluster && f.status === '休止';
      const r = (isMobile ? st.radius + 1.5 : st.radius) + (isSel ? 3 : 0) + (isCluster ? 1.6 : 0);

      const m = L.circleMarker([f.lat, f.lng], {
        renderer,
        radius: isSusp ? Math.max(r, 5.5) : r,
        fillColor: isSusp ? '#94a3b8' : st.fill,
        color: isSel ? '#0f172a' : isCluster ? '#1e293b' : isSusp ? '#d97706' : '#ffffff',
        weight: isSel ? 3 : isCluster ? 2.4 : isSusp ? 2.4 : tier === 'general_clinic' ? 1.2 : 1.8,
        fillOpacity: isSusp ? 0.78 : 0.92,
      });

      if (isCluster) {
        const previewNames = items
          .slice(0, 3)
          .map((x) => `・${x.status === '休止' ? '【休止】' : ''}${x.name}`)
          .join('<br/>');
        m.bindTooltip(
          `<div style="font-weight:800;color:#1d4ed8">同一建物・住所に ${items.length}施設（クリックで選択）</div><div style="font-size:11px;color:#334155;margin-top:2px">${previewNames}${
            items.length > 3 ? `<br/>他 ${items.length - 3}施設` : ''
          }</div>`,
          { direction: 'top', offset: [0, -6] }
        );
      } else {
        const deptPreview = (f.departments || []).slice(0, 3).join('・');
        m.bindTooltip(
          `<div style="font-weight:700">${isSusp ? '<span style="color:#b45309">【休止】</span>' : ''}${f.name}（${f.ward}）</div>${
            deptPreview ? `<div style="font-size:11px;color:#475569">${deptPreview}</div>` : ''
          }`,
          { direction: 'top', offset: [0, -6] }
        );
      }

      m.on('click', (e) => {
        if (radiusPickModeRef.current) {
          L.DomEvent.stopPropagation(e);
          placeRadiusAt(f.lat, f.lng);
          return;
        }
        L.DomEvent.stopPropagation(e);
        if (!isCluster) {
          onSelectFacilityRef.current(f.code);
          return;
        }

        // Open interactive same-building picker popup
        const container = document.createElement('div');
        container.style.minWidth = '240px';
        container.style.maxWidth = '300px';
        container.innerHTML = `<div style="font-weight:800;font-size:12px;color:#0f172a;margin-bottom:6px;padding-bottom:4px;border-bottom:1px solid #e2e8f0">同一建物・住所の医療機関（${items.length}件）</div>`;
        const listEl = document.createElement('div');
        listEl.style.maxHeight = '220px';
        listEl.style.overflowY = 'auto';
        listEl.style.display = 'flex';
        listEl.style.flexDirection = 'column';
        listEl.style.gap = '4px';

        items.forEach((item) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.style.textAlign = 'left';
          btn.style.padding = '6px 8px';
          btn.style.borderRadius = '8px';
          btn.style.border = '1px solid #e2e8f0';
          btn.style.background = item.code === selectedCode ? '#eff6ff' : '#f8fafc';
          btn.style.cursor = 'pointer';
          const depts = (item.departments || []).slice(0, 3).join('・');
          btn.innerHTML = `<div style="font-weight:700;font-size:12px;color:#0f172a">${
            item.status === '休止' ? '<span style="color:#b45309">【休止】</span>' : ''
          }${item.name}</div><div style="font-size:10.5px;color:#64748b">${item.type}${
            depts ? ` ／ ${depts}` : ''
          }</div>`;
          btn.addEventListener('click', () => {
            onSelectFacilityRef.current(item.code);
            map.closePopup();
          });
          listEl.appendChild(btn);
        });

        container.appendChild(listEl);
        L.popup({ maxWidth: 320, offset: [0, -6] })
          .setLatLng([f.lat, f.lng])
          .setContent(container)
          .openOn(map);
      });

      m.addTo(layer);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facilities, selectedCode]);

  const handleToggleViewportFilter = () => {
    const map = mapRef.current;
    if (!map) return;
    if (viewportLock) {
      setViewportLock(false);
      onChangeFilter({ boundsFilter: null });
      onToast('表示範囲の絞り込みを解除しました');
    } else {
      const b = map.getBounds();
      setViewportLock(true);
      onChangeFilter({
        boundsFilter: {
          south: b.getSouth(),
          west: b.getWest(),
          north: b.getNorth(),
          east: b.getEast(),
        },
      });
      onToast('現在の地図表示範囲内のみに絞り込みました');
    }
  };

  const handleLocate = (alsoSetRadius = false) => {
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
        if (alsoSetRadius) {
          placeRadiusAt(latitude, longitude, radiusMetersRef.current);
          onToast(`現在地から半径${formatDistanceJp(radiusMetersRef.current)}以内で絞り込みました`);
        } else {
          onToast('現在地を表示しました');
        }
      },
      () => onToast('現在地を取得できませんでした'),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleLegendClick = (catKey: string, isSuspendedLegend = false) => {
    if (isSuspendedLegend) {
      if (filter.statusFilter === 'suspended') {
        onChangeFilter({ statusFilter: 'all', categoryKey: filter.categoryKey === 'suspended' ? 'all' : filter.categoryKey });
      } else {
        onChangeFilter({ statusFilter: 'suspended', categoryKey: 'all' });
      }
      return;
    }
    if (filter.categoryKey === catKey) {
      onChangeFilter({ categoryKey: 'all' });
    } else {
      onChangeFilter({ categoryKey: catKey });
    }
  };

  const catLabel = getCategoryDef(filter.categoryKey).label;
  const deptPill =
    filter.selectedDeptGroups.length > 0
      ? `・${filter.selectedDeptGroups.map((k) => DEPT_GROUP_MAP[k]?.shortLabel || k).slice(0, 2).join('/')}${
          filter.selectedDeptGroups.length > 2 ? '+' : ''
        }`
      : '';

  const hasAnyFilter =
    filter.selectedWard !== 'all' ||
    filter.categoryKey !== 'all' ||
    filter.statusFilter !== 'all' ||
    filter.selectedDeptGroups.length > 0 ||
    (filter.hoursFilters && filter.hoursFilters.length > 0) ||
    filter.selectedStandardId !== null ||
    filter.searchQuery.trim() !== '' ||
    Boolean(filter.boundsFilter) ||
    Boolean(filter.radiusFilter);

  return (
    <div className="relative flex-1 min-w-0 h-full">
      <div ref={containerRef} className="w-full h-full z-0" />

      {/* Top Overlay: Row 1 (Sidebar toggle + Ward Zoom) + Row 2 (On-Map Quick Filter Bar) */}
      <div className="absolute top-2.5 left-12 right-2.5 z-10 pointer-events-none flex flex-col gap-1.5 items-start">
        {/* Row 1: Ward Quick-Zoom Strip */}
        <div className="pointer-events-auto bg-white/95 backdrop-blur border border-slate-200 rounded-xl p-1 shadow-md flex items-center gap-1 overflow-x-auto no-scrollbar max-w-full">
          <button
            type="button"
            onClick={onToggleSidebar}
            className="hidden lg:inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 whitespace-nowrap cursor-pointer"
            title={sidebarCollapsed ? '検索パネルを表示' : '検索パネルを隠して地図を広く表示'}
          >
            {sidebarCollapsed ? <PanelLeftOpen className="w-3.5 h-3.5" /> : <PanelLeftClose className="w-3.5 h-3.5" />}
            <span>{sidebarCollapsed ? '検索パネル' : '全画面'}</span>
          </button>
          <span className="hidden lg:inline-block h-4 w-px bg-slate-200 shrink-0" />
          {(['all', ...WARD_ORDER] as const).map((w) => {
            const active = filter.selectedWard === w;
            return (
              <button
                key={w}
                type="button"
                onClick={() => onSelectWard(w)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                  active ? 'bg-slate-900 text-white shadow-xs' : 'bg-slate-50 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {w === 'all' ? '堺市全体' : w}
              </button>
            );
          })}
          <span className="px-2 py-0.5 ml-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-extrabold whitespace-nowrap">
            {facilities.length}件
          </span>
        </div>

        {/* Row 2: Direct On-Map Filter Controls */}
        <div className="pointer-events-auto bg-white/95 backdrop-blur border border-slate-200 rounded-xl px-1.5 py-1 shadow-md flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full">
          {/* Quick Department Selector */}
          <select
            aria-label="マップ上から診療科で絞り込み"
            value={filter.selectedDeptGroups[0] || ''}
            onChange={(e) => onChangeFilter({ selectedDeptGroups: e.target.value ? [e.target.value] : [] })}
            className={`px-2 py-1 rounded-lg text-[11.5px] font-bold border cursor-pointer max-w-[140px] ${
              filter.selectedDeptGroups.length > 0
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <option value="" className="text-slate-800 bg-white">
              診療科: すべて
            </option>
            {DEPT_GROUPS.map((g) => (
              <option key={g.key} value={g.key} className="text-slate-800 bg-white">
                {g.shortLabel}
              </option>
            ))}
          </select>

          {/* Quick Category / Function Selector */}
          <select
            aria-label="マップ上から区分・機能で絞り込み"
            value={filter.categoryKey}
            onChange={(e) => {
              const key = e.target.value;
              const patch: Partial<FilterState> = { categoryKey: key };
              if (key === 'suspended') patch.statusFilter = 'suspended';
              else if (filter.categoryKey === 'suspended' && filter.statusFilter === 'suspended') {
                patch.statusFilter = 'all';
              }
              onChangeFilter(patch);
            }}
            className={`px-2 py-1 rounded-lg text-[11.5px] font-bold border cursor-pointer max-w-[155px] ${
              filter.categoryKey !== 'all'
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            {CATEGORY_GROUPS.map((grp) => (
              <optgroup key={grp.key} label={grp.title} className="text-slate-800 bg-white">
                {ALL_CATEGORIES.filter((c) => c.group === grp.key).map((c) => (
                  <option key={c.key} value={c.key} className="text-slate-800 bg-white">
                    {c.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>

          {/* Quick Status Selector */}
          <select
            aria-label="マップ上から稼働状況で絞り込み"
            value={filter.statusFilter}
            onChange={(e) => {
              const st = e.target.value as StatusFilter;
              const patch: Partial<FilterState> = { statusFilter: st };
              if (st === 'active' && filter.categoryKey === 'suspended') patch.categoryKey = 'all';
              onChangeFilter(patch);
            }}
            className={`px-2 py-1 rounded-lg text-[11.5px] font-bold border cursor-pointer ${
              filter.statusFilter === 'suspended'
                ? 'bg-amber-600 text-white border-amber-600'
                : filter.statusFilter === 'active'
                ? 'bg-slate-800 text-white border-slate-800'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <option value="all" className="text-slate-800 bg-white">
              状況: すべて
            </option>
            <option value="active" className="text-slate-800 bg-white">
              現存のみ
            </option>
            <option value="suspended" className="text-slate-800 bg-white">
              休止のみ
            </option>
          </select>

          <span className="h-4 w-px bg-slate-200 shrink-0" />

          {/* Viewport Bounds Filter Toggle */}
          <button
            type="button"
            onClick={handleToggleViewportFilter}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11.5px] font-bold border whitespace-nowrap transition cursor-pointer ${
              viewportLock
                ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
            title="現在の地図の表示範囲内にある医療機関だけに絞り込み"
          >
            <Scan className="w-3.5 h-3.5" />
            <span>{viewportLock ? '表示範囲に絞込中' : '表示範囲のみ'}</span>
          </button>

          {/* Radius Circle Filter Toggle */}
          <button
            type="button"
            onClick={() => {
              if (filter.radiusFilter) {
                onChangeFilter({ radiusFilter: null });
                setRadiusPickMode(false);
                onToast('半径絞り込みを解除しました');
              } else {
                setRadiusPickMode((prev) => !prev);
              }
            }}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11.5px] font-bold border whitespace-nowrap transition cursor-pointer ${
              filter.radiusFilter || radiusPickMode
                ? 'bg-blue-700 border-blue-700 text-white shadow-xs'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
            title="地図上の指定地点から一定距離（半径）以内の医療機関だけに絞り込み"
          >
            <Target className="w-3.5 h-3.5" />
            <span>
              {filter.radiusFilter
                ? `半径${formatDistanceJp(filter.radiusFilter.radiusMeters)} ×`
                : radiusPickMode
                ? '地図上をタップ...'
                : '半径で絞込'}
            </span>
          </button>

          {hasAnyFilter && (
            <button
              type="button"
              onClick={() => {
                setRadiusPickMode(false);
                setViewportLock(false);
                onResetFilters();
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 whitespace-nowrap cursor-pointer"
              title="すべての絞り込みを解除"
            >
              <RotateCcw className="w-3 h-3" />
              <span>解除</span>
            </button>
          )}
        </div>

        {/* Radius Pick Instruction Banner */}
        {radiusPickMode && (
          <div className="pointer-events-auto bg-blue-900/95 text-white px-3 py-2 rounded-xl shadow-lg flex flex-wrap items-center gap-2 text-xs font-bold">
            <Crosshair className="w-4 h-4 text-blue-300 shrink-0" />
            <span>地図上の中心にしたい地点をクリックしてください</span>
            <button
              type="button"
              onClick={() => handleLocate(true)}
              className="px-2 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold cursor-pointer"
            >
              現在地を中心にする
            </button>
            <button
              type="button"
              onClick={() => setRadiusPickMode(false)}
              className="px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[11px] cursor-pointer"
            >
              キャンセル
            </button>
          </div>
        )}

        {/* Active Radius Distance Selector Pill */}
        {filter.radiusFilter && !radiusPickMode && (
          <div className="pointer-events-auto bg-white/95 backdrop-blur border border-blue-200 rounded-xl px-2.5 py-1.5 shadow-md flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="font-extrabold text-blue-900 inline-flex items-center gap-1">
              <Target className="w-3.5 h-3.5 text-blue-600" />
              半径指定:
            </span>
            {RADIUS_PRESETS.map((r) => {
              const active = filter.radiusFilter?.radiusMeters === r;
              return (
                <button
                  key={r}
                  type="button"
                  onClick={() =>
                    onChangeFilter({
                      radiusFilter: { ...filter.radiusFilter!, radiusMeters: r },
                    })
                  }
                  className={`px-2 py-0.5 rounded-md font-bold border cursor-pointer ${
                    active
                      ? 'bg-blue-700 border-blue-700 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-blue-50'
                  }`}
                >
                  {formatDistanceJp(r)}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setRadiusPickMode(true)}
              className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
            >
              中心を変更
            </button>
            <button
              type="button"
              onClick={() => onChangeFilter({ radiusFilter: null })}
              className="p-0.5 rounded-md text-slate-400 hover:text-red-600 cursor-pointer"
              aria-label="半径絞り込みを解除"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Right Floating Map Tools */}
      <div className="absolute top-28 right-2.5 z-10 flex flex-col items-end gap-1.5">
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
          onClick={() => setLayerMenuOpen((v) => !v)}
          className={`inline-flex items-center gap-1.5 border rounded-xl px-2.5 py-2 text-xs font-bold shadow-md cursor-pointer ${
            hazards.length > 0 || choroplethMode !== 'none'
              ? 'bg-sky-700 border-sky-700 text-white'
              : 'bg-white/95 hover:bg-slate-100 border-slate-300 text-slate-800'
          }`}
          title="ハザードマップ・区色分け表示を設定"
        >
          <ShieldAlert className="w-3.5 h-3.5" />
          <span>
            ハザード・色分け
            {hazards.length > 0 ? ` (${hazards.length})` : ''}
          </span>
        </button>

        {layerMenuOpen && (
          <div className="bg-white/98 backdrop-blur border border-slate-200 rounded-xl p-3 shadow-xl w-56 text-xs space-y-2.5">
            <div>
              <div className="font-extrabold text-slate-900 mb-1.5 flex items-center justify-between">
                <span>ハザードマップ（地理院）</span>
                {hazards.length > 0 && (
                  <button
                    type="button"
                    onClick={() => hazards.forEach((h) => onToggleHazard(h))}
                    className="text-[10px] text-slate-500 hover:text-red-600 font-bold cursor-pointer"
                  >
                    解除
                  </button>
                )}
              </div>
              <div className="space-y-1">
                {HAZARD_LAYERS.map((h) => {
                  const checked = hazards.includes(h.id);
                  return (
                    <label
                      key={h.id}
                      className="flex items-center gap-2 px-1.5 py-1 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleHazard(h.id)}
                        className="rounded border-slate-300"
                      />
                      <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: h.color }} />
                      <span className="text-[11px] font-semibold text-slate-700">{h.shortLabel}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100">
              <div className="font-extrabold text-slate-900 mb-1.5">行政区 階級区分（色分け）</div>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: 'none', label: 'なし' },
                    { id: 'count', label: '件数' },
                    { id: 'per100k', label: '10万対' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChangeChoroplethMode(m.id)}
                    className={`py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                      choroplethMode === m.id
                        ? 'bg-blue-700 border-blue-700 text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => handleLocate(false)}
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

      {/* Desktop Clickable Legend (Tap any tier to filter directly from the map!) */}
      <div className="hidden lg:block absolute bottom-7 left-3 z-10 bg-white/95 backdrop-blur border border-slate-200 rounded-xl px-2.5 py-2 shadow-md text-[11px]">
        <div className="font-extrabold text-slate-900 mb-1 px-1">凡例（タップで絞り込み）</div>
        <div className="space-y-0.5">
          {TIER_LEGEND.map((item) => {
            const targetCat = TIER_TO_CAT[item.tier];
            const active = filter.categoryKey === targetCat;
            return (
              <button
                key={item.tier}
                type="button"
                onClick={() => handleLegendClick(targetCat, false)}
                className={`w-full flex items-center gap-2 px-1.5 py-0.5 rounded-md text-left transition cursor-pointer ${
                  active ? 'bg-blue-100 text-blue-900 font-extrabold' : 'text-slate-700 hover:bg-slate-100 font-medium'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full border border-white shadow-xs shrink-0"
                  style={{ backgroundColor: item.fill }}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => handleLegendClick('suspended', true)}
            className={`w-full flex items-center gap-2 px-1.5 py-0.5 rounded-md text-left transition cursor-pointer border-t border-slate-100 mt-0.5 pt-1 ${
              filter.statusFilter === 'suspended'
                ? 'bg-amber-100 text-amber-900 font-extrabold'
                : 'text-amber-800 hover:bg-amber-50 font-semibold'
            }`}
          >
            <span className="w-2.5 h-2.5 rounded-full bg-slate-400 border-2 border-amber-600 shrink-0" />
            <span>休止中医療機関</span>
          </button>
        </div>
      </div>
    </div>
  );
}
