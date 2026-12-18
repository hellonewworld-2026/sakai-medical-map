import type { RouteMode } from '../types/medical';
import { haversineMeters } from './filters';

export interface SakaiStation {
  name: string;
  line: string;
  ward: string;
  lat: number;
  lng: number;
  isHub?: boolean;
}

// 堺市内 主要鉄道駅・交通拠点（南海本線・南海高野線・JR阪和線・大阪メトロ御堂筋線・泉北高速鉄道・阪堺線）
export const SAKAI_STATIONS: SakaiStation[] = [
  { name: '堺東駅', line: '南海高野線', ward: '堺区', lat: 34.5747, lng: 135.4836, isHub: true },
  { name: '堺駅', line: '南海本線', ward: '堺区', lat: 34.5819, lng: 135.4694, isHub: true },
  { name: '三国ヶ丘駅', line: 'JR阪和線・南海高野線', ward: '堺区', lat: 34.5648, lng: 135.4946, isHub: true },
  { name: '堺市駅', line: 'JR阪和線', ward: '堺区', lat: 34.5762, lng: 135.4981 },
  { name: '中百舌鳥駅', line: '御堂筋線・南海高野線・泉北高速', ward: '北区', lat: 34.5562, lng: 135.5063, isHub: true },
  { name: '北花田駅', line: '大阪メトロ御堂筋線', ward: '北区', lat: 34.5831, lng: 135.5159, isHub: true },
  { name: '新金岡駅', line: '大阪メトロ御堂筋線', ward: '北区', lat: 34.5681, lng: 135.5142 },
  { name: '鳳駅', line: 'JR阪和線', ward: '西区', lat: 34.5326, lng: 135.4589, isHub: true },
  { name: '津久野駅', line: 'JR阪和線', ward: '西区', lat: 34.5453, lng: 135.4682 },
  { name: '上野芝駅', line: 'JR阪和線', ward: '西区', lat: 34.5512, lng: 135.4795 },
  { name: '浜寺公園駅', line: '南海本線', ward: '西区', lat: 34.5446, lng: 135.4426 },
  { name: '石津川駅', line: '南海本線', ward: '西区', lat: 34.5621, lng: 135.4547 },
  { name: '深井駅', line: '泉北高速鉄道', ward: '中区', lat: 34.5305, lng: 135.4912, isHub: true },
  { name: '北野田駅', line: '南海高野線', ward: '東区', lat: 34.5313, lng: 135.5349, isHub: true },
  { name: '初芝駅', line: '南海高野線', ward: '東区', lat: 34.5403, lng: 135.5245 },
  { name: '白鷺駅', line: '南海高野線', ward: '東区', lat: 34.5477, lng: 135.5157 },
  { name: '泉ケ丘駅', line: '泉北高速鉄道', ward: '南区', lat: 34.4875, lng: 135.5122, isHub: true },
  { name: '栂・美木多駅', line: '泉北高速鉄道', ward: '南区', lat: 34.4777, lng: 135.4935, isHub: true },
  { name: '光明池駅', line: '泉北高速鉄道', ward: '南区', lat: 34.4737, lng: 135.4757, isHub: true },
  { name: '美原区役所', line: '南海バス拠点', ward: '美原区', lat: 34.5468, lng: 135.5653, isHub: true },
  { name: '大小路駅', line: '阪堺電気軌道', ward: '堺区', lat: 34.5764, lng: 135.4743 },
  { name: '宿院駅', line: '阪堺電気軌道', ward: '堺区', lat: 34.5724, lng: 135.4706 },
  { name: '御陵前駅', line: '阪堺電気軌道', ward: '堺区', lat: 34.5652, lng: 135.4648 },
];

export const SAKAI_HUB_ORIGINS = SAKAI_STATIONS.filter((s) => s.isHub);

export function findNearestStation(lat: number, lng: number): { station: SakaiStation; distanceMeters: number } {
  let best = SAKAI_STATIONS[0];
  let bestDist = Infinity;
  for (const st of SAKAI_STATIONS) {
    const d = haversineMeters(lat, lng, st.lat, st.lng);
    if (d < bestDist) {
      bestDist = d;
      best = st;
    }
  }
  return { station: best, distanceMeters: bestDist };
}

export interface RouteResult {
  mode: RouteMode;
  distanceMeters: number;
  durationSeconds: number;
  coords: [number, number][]; // [lat, lng][]
  source: 'valhalla' | 'osrm' | 'transit_estimate';
  transitInfo?: {
    originStation: SakaiStation;
    originWalkMeters: number;
    originWalkMin: number;
    destStation: SakaiStation;
    destWalkMeters: number;
    destWalkMin: number;
    rideEstMin: number;
  };
}

/** Decode Google/Valhalla encoded polyline (precision 6 for Valhalla, 5 for OSRM) */
function decodePolyline(str: string, precision = 6): [number, number][] {
  let index = 0;
  let lat = 0;
  let lng = 0;
  const coordinates: [number, number][] = [];
  const factor = Math.pow(10, precision);

  while (index < str.length) {
    let shift = 0;
    let result = 0;
    let b: number;
    do {
      b = str.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlat = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lat += dlat;

    shift = 0;
    result = 0;
    do {
      b = str.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlng = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lng += dlng;

    coordinates.push([lat / factor, lng / factor]);
  }
  return coordinates;
}

export async function computeRoute(
  origin: { lat: number; lng: number },
  dest: { lat: number; lng: number },
  mode: RouteMode
): Promise<RouteResult> {
  if (mode === 'transit') {
    const origSt = findNearestStation(origin.lat, origin.lng);
    const destSt = findNearestStation(dest.lat, dest.lng);
    const directDist = haversineMeters(origin.lat, origin.lng, dest.lat, dest.lng);
    const origWalkDist = Math.round(origSt.distanceMeters * 1.25);
    const destWalkDist = Math.round(destSt.distanceMeters * 1.25);
    const origWalkMin = Math.max(1, Math.round(origWalkDist / 80));
    const destWalkMin = Math.max(1, Math.round(destWalkDist / 80));
    const railDist = haversineMeters(
      origSt.station.lat,
      origSt.station.lng,
      destSt.station.lat,
      destSt.station.lng
    );
    const sameStation = origSt.station.name === destSt.station.name;
    const rideEstMin = sameStation ? 0 : Math.max(3, Math.round((railDist / 1000 / 28) * 60) + 4);
    const totalMin = sameStation
      ? Math.max(2, Math.round((directDist * 1.25) / 80))
      : origWalkMin + rideEstMin + destWalkMin;

    const coords: [number, number][] = sameStation
      ? [
          [origin.lat, origin.lng],
          [dest.lat, dest.lng],
        ]
      : [
          [origin.lat, origin.lng],
          [origSt.station.lat, origSt.station.lng],
          [destSt.station.lat, destSt.station.lng],
          [dest.lat, dest.lng],
        ];

    return {
      mode: 'transit',
      distanceMeters: Math.round(sameStation ? directDist * 1.25 : origWalkDist + railDist + destWalkDist),
      durationSeconds: totalMin * 60,
      coords,
      source: 'transit_estimate',
      transitInfo: {
        originStation: origSt.station,
        originWalkMeters: origWalkDist,
        originWalkMin: origWalkMin,
        destStation: destSt.station,
        destWalkMeters: destWalkDist,
        destWalkMin,
        rideEstMin,
      },
    };
  }

  const costing = mode === 'walk' ? 'pedestrian' : mode === 'bicycle' ? 'bicycle' : 'auto';
  try {
    const resp = await fetch('https://valhalla1.openstreetmap.de/route', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        locations: [
          { lat: origin.lat, lon: origin.lng },
          { lat: dest.lat, lon: dest.lng },
        ],
        costing,
        directions_options: { units: 'kilometers' },
      }),
    });
    if (resp.ok) {
      const json = await resp.json();
      const leg = json?.trip?.legs?.[0];
      const summary = json?.trip?.summary;
      if (leg?.shape && summary) {
        return {
          mode,
          distanceMeters: Math.round((summary.length || 0) * 1000),
          durationSeconds: Math.round(summary.time || 0),
          coords: decodePolyline(leg.shape, 6),
          source: 'valhalla',
        };
      }
    }
  } catch {
    // Fall through to OSRM
  }

  // OSRM fallback
  const profile = mode === 'walk' ? 'foot' : mode === 'bicycle' ? 'bike' : 'driving';
  const osrmUrl = `https://router.project-osrm.org/route/v1/${profile}/${origin.lng},${origin.lat};${dest.lng},${dest.lat}?overview=full&geometries=polyline`;
  const r2 = await fetch(osrmUrl);
  if (!r2.ok) throw new Error('ルート検索APIに接続できませんでした');
  const d2 = await r2.json();
  const route = d2?.routes?.[0];
  if (!route) throw new Error('経路が見つかりませんでした');
  return {
    mode,
    distanceMeters: Math.round(route.distance || 0),
    durationSeconds: Math.round(route.duration || 0),
    coords: decodePolyline(route.geometry, 5),
    source: 'osrm',
  };
}

export async function fetchValhallaIsochrone(
  center: { lat: number; lng: number },
  mode: 'auto' | 'pedestrian' | 'bicycle',
  minutes: number[]
): Promise<GeoJSON.FeatureCollection> {
  const resp = await fetch('https://valhalla1.openstreetmap.de/isochrone', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      locations: [{ lat: center.lat, lon: center.lng }],
      costing: mode,
      contours: minutes.map((m) => ({ time: m })),
      polygons: true,
    }),
  });
  if (!resp.ok) throw new Error('到達圏（アイソクロン）計算APIエラー');
  return (await resp.json()) as GeoJSON.FeatureCollection;
}

export async function geocodeAddressGsi(query: string): Promise<{ lat: number; lng: number; title: string } | null> {
  const q = query.trim();
  if (!q) return null;
  // First check Sakai stations
  const hit = SAKAI_STATIONS.find((s) => s.name.includes(q) || q.includes(s.name.replace(/駅$/, '')));
  if (hit) return { lat: hit.lat, lng: hit.lng, title: `${hit.name}（${hit.line}）` };

  const searchQ = q.includes('堺') || q.includes('大阪') ? q : `堺市${q}`;
  const resp = await fetch(`https://msearch.gsi.go.jp/address-search/AddressSearch?q=${encodeURIComponent(searchQ)}`);
  if (!resp.ok) return null;
  const arr = await resp.json();
  if (!Array.isArray(arr) || arr.length === 0) return null;
  const best = arr.find((x: { properties?: { title?: string } }) => String(x?.properties?.title || '').includes('堺市')) || arr[0];
  const coords = best?.geometry?.coordinates;
  if (!coords || coords.length < 2) return null;
  return {
    lat: coords[1],
    lng: coords[0],
    title: best?.properties?.title || q,
  };
}

export function buildGoogleTransitUrl(
  origin: { lat: number; lng: number },
  dest: { lat: number; lng: number }
): string {
  return `https://www.google.com/maps/dir/?api=1&origin=${origin.lat},${origin.lng}&destination=${dest.lat},${dest.lng}&travelmode=transit`;
}

export function buildYahooTransitUrl(originLabel: string, destLabel: string): string {
  return `https://transit.yahoo.co.jp/search/result?from=${encodeURIComponent(originLabel)}&to=${encodeURIComponent(destLabel)}`;
}

export function formatDurationJp(seconds: number): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) return `約${mins}分`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `約${h}時間${m}分` : `約${h}時間`;
}
