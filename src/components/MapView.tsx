import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  Crosshair,
  Layers,
  Loader2,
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
  CommunityCareFacility,
  CommunityLayerId,
  Facility,
  FilterState,
  HazardLayerId,
  LegendTierKey,
  RouteMode,
  SchoolDistrictMeta,
  StatusFilter,
} from '../types/medical';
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
import { formatDistanceJp } from '../utils/filters';
import { HAZARD_LAYERS, type SchoolDistrictGeoJson, type WardsGeoJson } from '../utils/mapRenderer';
import { fetchValhallaIsochrone, type RouteResult } from '../utils/routing';
import type { RouteOrigin } from './RoutePanel';
import {
  MultiCategoryButton,
  MultiDepartmentButton,
  MultiSchoolDistrictButton,
} from './MultiFilterPopover';

interface MapViewProps {
  facilities: Facility[];
  allFacilities: Facility[];
  schoolDistricts?: SchoolDistrictMeta;
  elementaryGeo?: SchoolDistrictGeoJson | null;
  juniorHighGeo?: SchoolDistrictGeoJson | null;
  communityCare: CommunityCareFacility[];
  wardsGeo: WardsGeoJson | null;
  filter: FilterState;
  wardCounts: Record<string, number>;
  selectedCode: string | null;
  zoomTrigger: { ward: string; seq: number };
  flyTarget: { lat: number; lng: number; seq: number } | null;
  hazards: HazardLayerId[];
  hazardOpacity: number;
  hazardHighContrast: boolean;
  wardColorFill: boolean;
  communityLayers: CommunityLayerId[];
  sidebarCollapsed: boolean;
  routeOrigin: RouteOrigin | null;
  routeDest: Facility | null;
  routeMode: RouteMode;
  routeResult: RouteResult | null;
  pickingRouteOrigin: boolean;
  onPickRouteOrigin: (lat: number, lng: number) => void;
  onToggleHazard: (id: HazardLayerId) => void;
  onChangeHazardOpacity: (v: number) => void;
  onToggleHazardContrast: () => void;
  onToggleWardColorFill: () => void;
  onToggleCommunityLayer: (id: CommunityLayerId) => void;
  onToggleSidebar: () => void;
  onSelectWard: (ward: string) => void;
  onSelectFacility: (code: string) => void;
  onChangeFilter: (patch: Partial<FilterState>) => void;
  onResetFilters: () => void;
  onOpenMobileFilter: () => void;
  onToast: (msg: string) => void;
}

const BASEMAP_ORDER: { id: BasemapId; name: string; url?: string; attribution?: string; maxZoom?: number }[] = [
  {
    id: 'gsi_pale',
    name: '淡色地図',
    url: 'https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png',
    attribution: '&copy; 国土地理院（淡色地図）',
    maxZoom: 18,
  },
  {
    id: 'gsi_std',
    name: '標準地図',
    url: 'https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png',
    attribution: '&copy; 国土地理院（標準地図）',
    maxZoom: 18,
  },
  {
    id: 'osm_std',
    name: '交通・道路地図',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19,
  },
  {
    id: 'opnv_transit',
    name: '公共交通路線',
    url: 'https://tileserver.memomaps.de/tilegen/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap &amp; ÖPNVKarte',
    maxZoom: 18,
  },
  {
    id: 'blank',
    name: '白地図',
  },
];

const RADIUS_PRESETS = [500, 1000, 2000, 3000, 5000] as const;

const COMMUNITY_STYLE: Record<CommunityLayerId, { label: string; color: string }> = {
  pharmacy: { label: '調剤薬局', color: '#16a34a' },
  visiting_nurse: { label: '訪問看護', color: '#db2777' },
  dental: { label: '歯科診療所', color: '#ca8a04' },
};

const DEPTH_LEGEND_ITEMS = [
  { label: '0.5m未満', color: '#f7f5a9' },
  { label: '0.5〜3m', color: '#ffd8c0' },
  { label: '3〜5m', color: '#ffb7b7' },
  { label: '5〜10m', color: '#ff9191' },
  { label: '10m以上', color: '#dc7adc' },
];

export function MapView({
  facilities,
  allFacilities,
  schoolDistricts,
  elementaryGeo,
  juniorHighGeo,
  communityCare,
  wardsGeo,
  filter,
  wardCounts,
  selectedCode,
  zoomTrigger,
  flyTarget,
  hazards,
  hazardOpacity,
  hazardHighContrast,
  wardColorFill,
  communityLayers,
  sidebarCollapsed,
  routeOrigin,
  routeDest,
  routeMode,
  routeResult,
  pickingRouteOrigin,
  onPickRouteOrigin,
  onToggleHazard,
  onChangeHazardOpacity,
  onToggleHazardContrast,
  onToggleWardColorFill,
  onToggleCommunityLayer,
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
  const schoolDistrictLayerRef = useRef<L.LayerGroup | null>(null);
  const lastSchoolBoundsKeyRef = useRef<string>('');
  const communityLayerRef = useRef<L.LayerGroup | null>(null);
  const isochroneLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const radiusLayerRef = useRef<L.LayerGroup | null>(null);
  const userMarkerRef = useRef<L.CircleMarker | null>(null);
  const canvasRendererRef = useRef<L.Canvas | null>(null);
  const sakaiBoundsRef = useRef<L.LatLngBounds | null>(null);
  const savedBasemapIdxRef = useRef<number | null>(null);

  const [basemapIdx, setBasemapIdx] = useState(0);
  const [radiusPickMode, setRadiusPickMode] = useState(false);
  const [isoPickMode, setIsoPickMode] = useState(false);
  const [isoMode, setIsoMode] = useState<'auto' | 'pedestrian' | 'bicycle'>('auto');
  const [isoLoading, setIsoLoading] = useState(false);
  const [isoActiveInfo, setIsoActiveInfo] = useState<{ lat: number; lng: number; mode: string } | null>(null);
  const [viewportLock, setViewportLock] = useState(false);
  const [layerMenuOpen, setLayerMenuOpen] = useState(false);
  const [mobileLegendOpen, setMobileLegendOpen] = useState(false);
  const [schoolBoundaryOverlayMode, setSchoolBoundaryOverlayMode] = useState<'none' | 'elementary' | 'junior_high'>(
    'none'
  );

  const onSelectWardRef = useRef(onSelectWard);
  const onSelectFacilityRef = useRef(onSelectFacility);
  const onChangeFilterRef = useRef(onChangeFilter);
  const onPickRouteOriginRef = useRef(onPickRouteOrigin);
  const selectedWardRef = useRef(filter.selectedWard);
  const radiusPickModeRef = useRef(radiusPickMode);
  const isoPickModeRef = useRef(isoPickMode);
  const isoModeRef = useRef(isoMode);
  const pickingRouteOriginRef = useRef(pickingRouteOrigin);
  const radiusMetersRef = useRef(filter.radiusFilter?.radiusMeters || 1000);
  const viewportLockRef = useRef(viewportLock);

  onSelectWardRef.current = onSelectWard;
  onSelectFacilityRef.current = onSelectFacility;
  onChangeFilterRef.current = onChangeFilter;
  onPickRouteOriginRef.current = onPickRouteOrigin;
  selectedWardRef.current = filter.selectedWard;
  radiusPickModeRef.current = radiusPickMode;
  isoPickModeRef.current = isoPickMode;
  isoModeRef.current = isoMode;
  pickingRouteOriginRef.current = pickingRouteOrigin;
  radiusMetersRef.current = filter.radiusFilter?.radiusMeters || 1000;
  viewportLockRef.current = viewportLock;

  useEffect(() => {
    if (!filter.boundsFilter && viewportLock) {
      setViewportLock(false);
    }
  }, [filter.boundsFilter, viewportLock]);

  useEffect(() => {
    const t = window.setTimeout(() => mapRef.current?.invalidateSize(), 120);
    return () => window.clearTimeout(t);
  }, [sidebarCollapsed]);

  // Auto-switch basemap when route mode is active, restore when route closes
  useEffect(() => {
    if (routeDest) {
      if (savedBasemapIdxRef.current === null) {
        savedBasemapIdxRef.current = basemapIdx;
      }
      const targetId: BasemapId = routeMode === 'transit' ? 'opnv_transit' : 'osm_std';
      const idx = BASEMAP_ORDER.findIndex((b) => b.id === targetId);
      if (idx >= 0 && idx !== basemapIdx) {
        setBasemapIdx(idx);
      }
    } else if (savedBasemapIdxRef.current !== null) {
      setBasemapIdx(savedBasemapIdxRef.current);
      savedBasemapIdxRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeDest, routeMode]);

  const placeRadiusAt = (lat: number, lng: number, radiusMeters?: number) => {
    const r = radiusMeters ?? radiusMetersRef.current;
    onChangeFilterRef.current({
      radiusFilter: { lat, lng, radiusMeters: r },
    });
    setRadiusPickMode(false);
  };

  const runIsochroneAt = async (lat: number, lng: number, modeOverride?: 'auto' | 'pedestrian' | 'bicycle') => {
    const layer = isochroneLayerRef.current;
    const map = mapRef.current;
    if (!layer || !map) return;
    const m = modeOverride || isoModeRef.current;
    setIsoPickMode(false);
    setIsoLoading(true);
    try {
      const fc = await fetchValhallaIsochrone({ lat, lng }, m, [5, 10, 15]);
      layer.clearLayers();
      const colors: Record<number, string> = { 5: '#16a34a', 10: '#2563eb', 15: '#7c3aed' };
      // Draw largest contour first so inner contours sit on top
      const sortedFeats = [...(fc.features || [])].sort(
        (a, b) => Number(b.properties?.contour || 0) - Number(a.properties?.contour || 0)
      );
      for (const feat of sortedFeats) {
        const mins = Number(feat.properties?.contour || 15);
        const col = colors[mins] || '#2563eb';
        L.geoJSON(feat as unknown as GeoJSON.GeoJsonObject, {
          style: {
            color: col,
            weight: 2.2,
            fillColor: col,
            fillOpacity: 0.14,
          },
          interactive: false,
        }).addTo(layer);
      }
      L.circleMarker([lat, lng], {
        radius: 7,
        fillColor: '#0f172a',
        color: '#ffffff',
        weight: 2.5,
        fillOpacity: 1,
        interactive: false,
      })
        .bindTooltip('到達圏 中心地点')
        .addTo(layer);
      setIsoActiveInfo({ lat, lng, mode: m });
      onToast(
        `到達圏（${m === 'auto' ? '車' : m === 'pedestrian' ? '徒歩' : '自転車'} 5分・10分・15分圏）を描画しました`
      );
    } catch (err) {
      onToast('到達圏の取得に失敗しました: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setIsoLoading(false);
    }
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
    schoolDistrictLayerRef.current = L.layerGroup().addTo(map);
    isochroneLayerRef.current = L.layerGroup().addTo(map);
    radiusLayerRef.current = L.layerGroup().addTo(map);
    communityLayerRef.current = L.layerGroup().addTo(map);
    routeLayerRef.current = L.layerGroup().addTo(map);
    markersLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (pickingRouteOriginRef.current) {
        onPickRouteOriginRef.current(e.latlng.lat, e.latlng.lng);
        return;
      }
      if (isoPickModeRef.current) {
        runIsochroneAt(e.latlng.lat, e.latlng.lng);
        return;
      }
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

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.style.cursor = radiusPickMode || isoPickMode || pickingRouteOrigin ? 'crosshair' : '';
  }, [radiusPickMode, isoPickMode, pickingRouteOrigin]);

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
        maxZoom: cfg.maxZoom || 18,
        crossOrigin: true,
      }).addTo(map);
      tileLayerRef.current.bringToBack();
    }
  }, [basemapIdx]);

  // Sync GSI Hazard Map Tile Layers with adjustable opacity & high-contrast mode
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    for (const def of HAZARD_LAYERS) {
      const existing = hazardLayerMapRef.current[def.id];
      const active = hazards.includes(def.id);
      if (active && !existing) {
        const layer = L.tileLayer(def.url, {
          opacity: hazardOpacity,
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
    // Update opacity & contrast CSS filter on active hazard layers
    Object.values(hazardLayerMapRef.current).forEach((layer) => {
      if (!layer) return;
      layer.setOpacity(hazardOpacity);
      const container = layer.getContainer();
      if (container) {
        container.style.filter = hazardHighContrast ? 'contrast(1.38) saturate(1.55)' : '';
      }
    });
  }, [hazards, hazardOpacity, hazardHighContrast]);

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
          if (pickingRouteOriginRef.current) {
            L.DomEvent.stopPropagation(e);
            onPickRouteOriginRef.current(e.latlng.lat, e.latlng.lng);
            return;
          }
          if (isoPickModeRef.current) {
            L.DomEvent.stopPropagation(e);
            runIsochroneAt(e.latlng.lat, e.latlng.lng);
            return;
          }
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

  // Update ward polygon styles (simple wardColorFill ON/OFF; auto-OFF when hazards active)
  useEffect(() => {
    const labelsLayer = wardLabelsLayerRef.current;
    if (!labelsLayer) return;
    const showFill = wardColorFill && hazards.length === 0;

    Object.entries(wardLayerMapRef.current).forEach(([w, layer]) => {
      const path = layer as L.Path;
      const isSel = filter.selectedWard === w;
      const isDim = filter.selectedWard !== 'all' && !isSel;
      path.setStyle({
        color: isSel ? '#0f172a' : '#1e3a8a',
        weight: isSel ? 3.2 : 2,
        fillColor: WARD_COLORS[w] || '#64748b',
        fillOpacity: !showFill ? 0 : isSel ? 0.16 : isDim ? 0.015 : 0.07,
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
  }, [filter.selectedWard, wardCounts, wardColorFill, hazards.length]);

  // Render School District Boundary Lines (auto-outlined when filtering by 校区 + optional all-district grid)
  useEffect(() => {
    const map = mapRef.current;
    const layer = schoolDistrictLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();

    const selectedList = filter.selectedSchoolDistricts || [];
    const sdType = filter.schoolDistrictType || 'elementary';
    const isJh = sdType === 'junior_high';
    const activeGeo = isJh ? juniorHighGeo : elementaryGeo;

    // 1. Optional all-district thin reference grid from Layer menu
    if (schoolBoundaryOverlayMode !== 'none') {
      const refGeo = schoolBoundaryOverlayMode === 'junior_high' ? juniorHighGeo : elementaryGeo;
      if (refGeo) {
        const refIsJh = schoolBoundaryOverlayMode === 'junior_high';
        L.geoJSON(refGeo as unknown as GeoJSON.GeoJsonObject, {
          style: (feat) => {
            const name = feat?.properties?.name || '';
            const isSelected = sdType === schoolBoundaryOverlayMode && selectedList.includes(name);
            return {
              color: refIsJh ? '#0f766e' : '#059669',
              weight: isSelected ? 0 : 1.3,
              dashArray: '4 4',
              opacity: isSelected ? 0 : 0.65,
              fillColor: refIsJh ? '#14b8a6' : '#10b981',
              fillOpacity: 0.02,
            };
          },
          onEachFeature: (feat, lyr) => {
            const name = feat.properties?.name;
            if (!name) return;
            lyr.bindTooltip(`${name}区（クリックで絞込）`, { sticky: true, direction: 'top' });
            lyr.on('click', (e: L.LeafletMouseEvent) => {
              if (pickingRouteOriginRef.current || isoPickModeRef.current || radiusPickModeRef.current) return;
              L.DomEvent.stopPropagation(e);
              const targetType = schoolBoundaryOverlayMode;
              const cur = sdType === targetType ? selectedList : [];
              const next = cur.includes(name) ? cur.filter((x) => x !== name) : [...cur, name];
              onChangeFilterRef.current({
                schoolDistrictType: targetType,
                selectedSchoolDistricts: next,
              });
            });
          },
        }).addTo(layer);
      }
    }

    // 2. Highlighted boundary outline for selected school district(s)
    if (selectedList.length > 0 && activeGeo) {
      const selectedFeats = activeGeo.features.filter((f) => selectedList.includes(f.properties.name));
      if (selectedFeats.length > 0) {
        const fc = { type: 'FeatureCollection', features: selectedFeats } as unknown as GeoJSON.GeoJsonObject;
        const strokeColor = isJh ? '#0f766e' : '#059669';
        const fillColor = isJh ? '#14b8a6' : '#10b981';

        // Outer white halo for crisp contrast over basemaps & hazard overlays
        L.geoJSON(fc, {
          interactive: false,
          style: {
            color: '#ffffff',
            weight: 7,
            opacity: 0.92,
            fillOpacity: 0,
            lineJoin: 'round',
            lineCap: 'round',
          },
        }).addTo(layer);

        // Vivid inner boundary line + subtle tint
        const highlightLayer = L.geoJSON(fc, {
          interactive: false,
          style: {
            color: strokeColor,
            weight: 3.5,
            opacity: 1,
            fillColor,
            fillOpacity: 0.12,
            lineJoin: 'round',
            lineCap: 'round',
          },
        }).addTo(layer);

        // Floating pill label for each selected school district
        selectedFeats.forEach((feat) => {
          const c = feat.properties.center;
          if (!c || c.length !== 2) return;
          const icon = L.divIcon({
            className: '',
            html: `<div class="school-district-map-label ${isJh ? 'school-district-map-label-jh' : ''}">${feat.properties.name}区</div>`,
            iconSize: [0, 0],
            iconAnchor: [0, 0],
          });
          L.marker([c[0], c[1]], { icon, interactive: false }).addTo(layer);
        });

        // Auto-zoom smoothly to the selected school district(s) when selection changes
        const boundsKey = `${sdType}:${[...selectedList].sort().join(',')}`;
        if (lastSchoolBoundsKeyRef.current !== boundsKey) {
          lastSchoolBoundsKeyRef.current = boundsKey;
          const b = highlightLayer.getBounds();
          if (b.isValid()) {
            const isMobile = typeof window !== 'undefined' && window.innerWidth < 1024;
            map.fitBounds(b, {
              paddingTopLeft: isMobile ? [24, 108] : [48, 100],
              paddingBottomRight: isMobile ? [24, 96] : [56, 56],
              maxZoom: 15,
            });
          }
        }
      }
    } else {
      lastSchoolBoundsKeyRef.current = '';
    }
  }, [
    elementaryGeo,
    juniorHighGeo,
    filter.selectedSchoolDistricts,
    filter.schoolDistrictType,
    schoolBoundaryOverlayMode,
  ]);

  // Render Community Care Overlay (Pharmacies / Visiting Nursing / Dental)
  useEffect(() => {
    const layer = communityLayerRef.current;
    const renderer = canvasRendererRef.current;
    if (!layer || !renderer) return;
    layer.clearLayers();
    if (communityLayers.length === 0) return;

    const activeSet = new Set(communityLayers);
    for (const c of communityCare) {
      if (!activeSet.has(c.kind)) continue;
      if (filter.selectedWard !== 'all' && c.ward !== filter.selectedWard) continue;
      const st = COMMUNITY_STYLE[c.kind];
      const hasHome = c.tags.includes('home_pharmacy') || c.tags.includes('home_dental');
      const m = L.circleMarker([c.lat, c.lng], {
        renderer,
        radius: hasHome ? 4.8 : 3.6,
        fillColor: st.color,
        color: hasHome ? '#0f172a' : '#ffffff',
        weight: hasHome ? 1.6 : 1,
        fillOpacity: 0.82,
      });
      m.bindTooltip(
        `<div style="font-weight:700">[${st.label}] ${c.name}</div><div style="font-size:10.5px;color:#475569">${c.address}${
          c.tel ? ` ／ ${c.tel}` : ''
        }</div>${hasHome ? '<div style="font-size:10px;color:#0f766e;font-weight:700">★ 在宅支援届出あり</div>' : ''}`,
        { direction: 'top', offset: [0, -4] }
      );
      m.addTo(layer);
    }
  }, [communityCare, communityLayers, filter.selectedWard]);

  // Render Active Route Polyline & Markers
  useEffect(() => {
    const layer = routeLayerRef.current;
    const map = mapRef.current;
    if (!layer || !map) return;
    layer.clearLayers();
    if (!routeResult || !routeOrigin || !routeDest) return;

    const isTransit = routeResult.mode === 'transit';
    const lineColor =
      routeResult.mode === 'walk'
        ? '#059669'
        : routeResult.mode === 'bicycle'
        ? '#0284c7'
        : routeResult.mode === 'car'
        ? '#1d4ed8'
        : '#7c3aed';

    const poly = L.polyline(routeResult.coords, {
      color: lineColor,
      weight: isTransit ? 4.5 : 5.5,
      opacity: 0.9,
      dashArray: isTransit ? '8 8' : undefined,
    }).addTo(layer);

    // Origin marker
    L.circleMarker([routeOrigin.lat, routeOrigin.lng], {
      radius: 8,
      fillColor: '#16a34a',
      color: '#ffffff',
      weight: 3,
      fillOpacity: 1,
    })
      .bindTooltip(`出発地: ${routeOrigin.label}`, { permanent: false, direction: 'top' })
      .addTo(layer);

    // Destination marker highlight
    L.circleMarker([routeDest.lat, routeDest.lng], {
      radius: 10,
      fillColor: '#dc2626',
      color: '#ffffff',
      weight: 3,
      fillOpacity: 1,
    })
      .bindTooltip(`目的地: ${routeDest.name}`, { permanent: false, direction: 'top' })
      .addTo(layer);

    // Transit nearest stations highlight
    if (isTransit && routeResult.transitInfo) {
      const { originStation, destStation } = routeResult.transitInfo;
      for (const st of [originStation, destStation]) {
        L.circleMarker([st.lat, st.lng], {
          radius: 7,
          fillColor: '#7c3aed',
          color: '#ffffff',
          weight: 2.5,
          fillOpacity: 1,
        })
          .bindTooltip(`最寄り駅: ${st.name}（${st.line}）`, { direction: 'top' })
          .addTo(layer);
      }
    }

    const isMobile = typeof window !== 'undefined' && window.innerWidth < 1024;
    map.fitBounds(poly.getBounds(), {
      paddingTopLeft: isMobile ? [28, 70] : [60, 60],
      paddingBottomRight: isMobile ? [28, 220] : [430, 80],
      maxZoom: 16,
    });
  }, [routeResult, routeOrigin, routeDest]);

  // Render Radius Circle overlay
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
      emergency_primary_center: 8,
    };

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
        if (pickingRouteOriginRef.current) {
          L.DomEvent.stopPropagation(e);
          onPickRouteOriginRef.current(f.lat, f.lng);
          return;
        }
        if (isoPickModeRef.current) {
          L.DomEvent.stopPropagation(e);
          runIsochroneAt(f.lat, f.lng);
          return;
        }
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

  // Strict multi-select legend toggle (案②)
  const handleLegendToggle = (key: LegendTierKey) => {
    const cur = filter.selectedTiers || [];
    const next = cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key];
    onChangeFilter({ selectedTiers: next });
  };

  const clearIsochrone = () => {
    isochroneLayerRef.current?.clearLayers();
    setIsoActiveInfo(null);
    setIsoPickMode(false);
  };

  const activeCatKeys = filter.categoryKeys.filter((k) => k && k !== 'all');
  const catLabel =
    activeCatKeys.length === 0
      ? '全医科施設'
      : activeCatKeys.length === 1
      ? getCategoryDef(activeCatKeys[0]).label
      : `${getCategoryDef(activeCatKeys[0]).label}他${activeCatKeys.length - 1}件`;
  const deptPill =
    filter.selectedDeptGroups.length > 0
      ? `・${filter.selectedDeptGroups.map((k) => DEPT_GROUP_MAP[k]?.shortLabel || k).slice(0, 2).join('/')}${
          filter.selectedDeptGroups.length > 2 ? '+' : ''
        }`
      : '';

  const hasAnyFilter =
    filter.selectedWard !== 'all' ||
    (filter.selectedSchoolDistricts && filter.selectedSchoolDistricts.length > 0) ||
    activeCatKeys.length > 0 ||
    (filter.selectedTiers && filter.selectedTiers.length > 0) ||
    filter.statusFilter !== 'all' ||
    filter.selectedDeptGroups.length > 0 ||
    (filter.hoursFilters && filter.hoursFilters.length > 0) ||
    filter.selectedStandardId !== null ||
    filter.searchQuery.trim() !== '' ||
    Boolean(filter.boundsFilter) ||
    Boolean(filter.radiusFilter);

  const selectedTiers = filter.selectedTiers || [];

  const renderLegendRows = () => (
    <div className="space-y-0.5">
      {TIER_LEGEND.map((item) => {
        const active = selectedTiers.includes(item.tier);
        const dimmed = selectedTiers.length > 0 && !active;
        return (
          <button
            key={item.tier}
            type="button"
            onClick={() => handleLegendToggle(item.tier)}
            className={`w-full flex items-center gap-2 px-1.5 py-0.5 rounded-md text-left transition cursor-pointer ${
              active
                ? 'bg-blue-600 text-white font-extrabold shadow-2xs'
                : dimmed
                ? 'text-slate-400 hover:bg-slate-100 font-medium opacity-60'
                : 'text-slate-700 hover:bg-slate-100 font-medium'
            }`}
          >
            <span
              className="w-2.5 h-2.5 rounded-full border border-white shadow-xs shrink-0"
              style={{ backgroundColor: item.fill }}
            />
            <span className="truncate">{item.label}</span>
          </button>
        );
      })}
      <button
        type="button"
        onClick={() => handleLegendToggle('suspended')}
        className={`w-full flex items-center gap-2 px-1.5 py-0.5 rounded-md text-left transition cursor-pointer border-t border-slate-100 mt-1 pt-1 ${
          selectedTiers.includes('suspended')
            ? 'bg-amber-600 text-white font-extrabold'
            : selectedTiers.length > 0
            ? 'text-slate-400 hover:bg-amber-50 font-semibold opacity-60'
            : 'text-amber-800 hover:bg-amber-50 font-semibold'
        }`}
      >
        <span
          className="w-2.5 h-2.5 rounded-full shrink-0"
          style={{ backgroundColor: '#94a3b8', outline: '2px solid #d97706' }}
        />
        <span>休止中医療機関</span>
      </button>
    </div>
  );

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
          <MultiSchoolDistrictButton
            filter={filter}
            resultCount={facilities.length}
            schoolDistricts={schoolDistricts}
            allFacilities={allFacilities}
            onChangeFilter={onChangeFilter}
            compact
          />

          <MultiDepartmentButton
            filter={filter}
            resultCount={facilities.length}
            onChangeFilter={onChangeFilter}
            compact
          />

          <MultiCategoryButton
            filter={filter}
            resultCount={facilities.length}
            onChangeFilter={onChangeFilter}
            compact
          />

          <select
            aria-label="マップ上から稼働状況で絞り込み"
            value={filter.statusFilter}
            onChange={(e) => {
              const st = e.target.value as StatusFilter;
              const patch: Partial<FilterState> = { statusFilter: st };
              if (st === 'active' && activeCatKeys.includes('suspended')) {
                patch.categoryKeys = activeCatKeys.filter((k) => k !== 'suspended');
              }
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
            <span>{viewportLock ? '表示範囲中' : '表示範囲'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (filter.radiusFilter) {
                onChangeFilter({ radiusFilter: null });
                setRadiusPickMode(false);
                onToast('半径絞り込みを解除しました');
              } else {
                setIsoPickMode(false);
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
                ? '地点タップ...'
                : '半径絞込'}
            </span>
          </button>

          {/* Isochrone (到達圏) Toggle */}
          <button
            type="button"
            onClick={() => {
              if (isoActiveInfo) {
                clearIsochrone();
                onToast('到達圏表示を解除しました');
              } else {
                setRadiusPickMode(false);
                setIsoPickMode((prev) => !prev);
              }
            }}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11.5px] font-bold border whitespace-nowrap transition cursor-pointer ${
              isoActiveInfo || isoPickMode
                ? 'bg-violet-700 border-violet-700 text-white shadow-xs'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
            title="指定地点からの5分・10分・15分到達圏（アイソクロン）を描画"
          >
            {isoLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Compass className="w-3.5 h-3.5" />}
            <span>{isoActiveInfo ? '到達圏 ×' : isoPickMode ? '中心タップ...' : '到達圏(5-15分)'}</span>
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

        {/* Route Origin Pick Banner */}
        {pickingRouteOrigin && (
          <div className="pointer-events-auto bg-amber-600 text-white px-3 py-2 rounded-xl shadow-lg flex items-center gap-2 text-xs font-bold">
            <Crosshair className="w-4 h-4 shrink-0" />
            <span>出発地にしたい場所を地図上でクリックしてください</span>
          </div>
        )}

        {/* Isochrone Mode Banner */}
        {(isoPickMode || isoActiveInfo) && (
          <div className="pointer-events-auto bg-violet-900/95 text-white px-3 py-1.5 rounded-xl shadow-lg flex flex-wrap items-center gap-2 text-[11px] font-bold">
            <Compass className="w-3.5 h-3.5 text-violet-300 shrink-0" />
            <span>
              {isoPickMode
                ? '到達圏（5・10・15分）の中心を地図上でクリック:'
                : '到達圏表示中（緑5分／青10分／紫15分）:'}
            </span>
            {(
              [
                { id: 'auto', label: '自動車' },
                { id: 'pedestrian', label: '徒歩' },
                { id: 'bicycle', label: '自転車' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setIsoMode(m.id);
                  if (isoActiveInfo) runIsochroneAt(isoActiveInfo.lat, isoActiveInfo.lng, m.id);
                }}
                className={`px-2 py-0.5 rounded-md cursor-pointer ${
                  isoMode === m.id ? 'bg-white text-violet-900 font-extrabold' : 'bg-white/15 hover:bg-white/25 text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
            <button
              type="button"
              onClick={clearIsochrone}
              className="px-2 py-0.5 rounded-md bg-white/15 hover:bg-white/25 text-white cursor-pointer"
            >
              閉じる
            </button>
          </div>
        )}

        {/* Radius Pick Banner */}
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

        {/* Active Radius Distance Pill */}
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
          title="背景地図を切替（淡色→標準→交通道路→公共交通路線→白地図）"
        >
          <Layers className="w-3.5 h-3.5 text-blue-700" />
          <span>{BASEMAP_ORDER[basemapIdx].name}</span>
        </button>

        <button
          type="button"
          onClick={() => setLayerMenuOpen((v) => !v)}
          className={`inline-flex items-center gap-1.5 border rounded-xl px-2.5 py-2 text-xs font-bold shadow-md cursor-pointer ${
            hazards.length > 0 || communityLayers.length > 0
              ? 'bg-sky-700 border-sky-700 text-white'
              : 'bg-white/95 hover:bg-slate-100 border-slate-300 text-slate-800'
          }`}
          title="ハザードマップ・地域包括ケア・行政区色分けを設定"
        >
          <ShieldAlert className="w-3.5 h-3.5" />
          <span>
            ハザード・レイヤー
            {hazards.length + communityLayers.length > 0 ? ` (${hazards.length + communityLayers.length})` : ''}
          </span>
        </button>

        {layerMenuOpen && (
          <div className="bg-white/98 backdrop-blur border border-slate-200 rounded-xl p-3 shadow-xl w-64 text-xs space-y-3 max-h-[65dvh] overflow-y-auto">
            {/* Hazard Overlay Section */}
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

              {hazards.length > 0 && (
                <div className="mt-2 pt-2 border-t border-slate-100 space-y-2">
                  <div>
                    <div className="flex items-center justify-between text-[10.5px] font-bold text-slate-600 mb-1">
                      <span>ハザードの濃さ</span>
                      <span>{Math.round(hazardOpacity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.3}
                      max={1}
                      step={0.05}
                      value={hazardOpacity}
                      onChange={(e) => onChangeHazardOpacity(Number(e.target.value))}
                      className="w-full accent-sky-700 cursor-pointer"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-[11px] font-bold text-sky-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hazardHighContrast}
                      onChange={onToggleHazardContrast}
                      className="rounded border-sky-300"
                    />
                    <span>くっきり表示（コントラスト強調）</span>
                  </label>
                </div>
              )}
            </div>

            {/* Community Care Layers */}
            <div className="pt-2 border-t border-slate-100">
              <div className="font-extrabold text-slate-900 mb-1.5">地域包括ケア 重ね合わせ</div>
              <div className="space-y-1">
                {(['pharmacy', 'visiting_nurse', 'dental'] as CommunityLayerId[]).map((id) => {
                  const checked = communityLayers.includes(id);
                  const st = COMMUNITY_STYLE[id];
                  const cnt = communityCare.filter((x) => x.kind === id).length;
                  return (
                    <label
                      key={id}
                      className="flex items-center justify-between gap-2 px-1.5 py-1 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => onToggleCommunityLayer(id)}
                          className="rounded border-slate-300"
                        />
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: st.color }} />
                        <span className="text-[11px] font-semibold text-slate-700">{st.label}</span>
                      </span>
                      <span className="text-[10px] font-bold text-slate-400">{cnt}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Simple Ward Color ON/OFF (案A) */}
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
              <span className="font-extrabold text-slate-900 text-[11px]">行政区の色分け</span>
              <button
                type="button"
                onClick={onToggleWardColorFill}
                className={`px-3 py-1 rounded-lg text-[11px] font-extrabold border cursor-pointer ${
                  wardColorFill
                    ? 'bg-blue-700 border-blue-700 text-white'
                    : 'bg-slate-100 border-slate-300 text-slate-600'
                }`}
              >
                {wardColorFill ? 'ON' : 'OFF（境界線のみ）'}
              </button>
            </div>

            {/* School District Boundary Reference Overlay */}
            <div className="pt-2 border-t border-slate-100 space-y-1.5">
              <div className="font-extrabold text-slate-900 text-[11px]">通学校区の境界線（全校区表示）</div>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: 'none', label: '選択時のみ' },
                    { id: 'elementary', label: '小学校区' },
                    { id: 'junior_high', label: '中学校区' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSchoolBoundaryOverlayMode(opt.id)}
                    className={`px-1.5 py-1 rounded-lg text-[10.5px] font-bold border cursor-pointer ${
                      schoolBoundaryOverlayMode === opt.id
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-emerald-50'
                    }`}
                  >
                    {opt.label}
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

      {/* Hazard Depth Compact Legend when Hazard ON */}
      {hazards.length > 0 && (
        <div className="absolute bottom-20 lg:bottom-7 right-2.5 lg:right-3 z-10 max-w-[calc(100%-20px)] bg-white/95 backdrop-blur border border-sky-200 rounded-xl px-2.5 py-1.5 shadow-md text-[10px]">
          <div className="font-extrabold text-sky-950 mb-1">浸水深・警戒凡例（地理院）</div>
          <div className="flex flex-wrap items-center gap-2">
            {DEPTH_LEGEND_ITEMS.map((d) => (
              <span key={d.label} className="inline-flex items-center gap-1 font-semibold text-slate-700">
                <span className="w-2.5 h-2.5 rounded-xs border border-slate-300" style={{ backgroundColor: d.color }} />
                {d.label}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Mobile Floating Filter & Collapsible Legend Controls */}
      <div className="lg:hidden absolute left-2.5 bottom-7 z-10 flex items-end gap-2 max-w-[calc(100%-20px)]">
        <button
          type="button"
          onClick={onOpenMobileFilter}
          className="flex items-center gap-2 bg-slate-900/95 text-white px-3.5 py-2.5 rounded-full text-xs font-bold shadow-lg min-w-0 cursor-pointer"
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

        <div className="relative">
          {mobileLegendOpen && (
            <div className="absolute bottom-12 right-0 bg-white/98 backdrop-blur border border-slate-200 rounded-xl p-2.5 shadow-xl w-52 text-[11px]">
              <div className="flex items-center justify-between font-extrabold text-slate-900 mb-1">
                <span>凡例（複数選択）</span>
                {selectedTiers.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onChangeFilter({ selectedTiers: [] })}
                    className="text-[10px] text-blue-700 underline cursor-pointer"
                  >
                    全表示
                  </button>
                )}
              </div>
              {renderLegendRows()}
            </div>
          )}
          <button
            type="button"
            onClick={() => setMobileLegendOpen((v) => !v)}
            className="inline-flex items-center gap-1 bg-white/95 border border-slate-300 text-slate-800 px-3 py-2.5 rounded-full text-xs font-bold shadow-lg cursor-pointer"
          >
            <span>凡例{selectedTiers.length > 0 ? `(${selectedTiers.length})` : ''}</span>
            {mobileLegendOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Desktop Clickable Multi-Select Legend (案②: strict tier filter) */}
      <div className="hidden lg:block absolute bottom-7 left-3 z-10 bg-white/95 backdrop-blur border border-slate-200 rounded-xl px-2.5 py-2 shadow-md text-[11px] min-w-[200px]">
        <div className="flex items-center justify-between gap-2 font-extrabold text-slate-900 mb-1 px-1">
          <span>凡例（クリックで複数選択）</span>
          {selectedTiers.length > 0 && (
            <button
              type="button"
              onClick={() => onChangeFilter({ selectedTiers: [] })}
              className="text-[10px] text-blue-700 hover:underline font-bold cursor-pointer"
            >
              すべて表示
            </button>
          )}
        </div>
        {renderLegendRows()}
      </div>
    </div>
  );
}
