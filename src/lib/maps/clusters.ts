/** Repris du site (wisal-front/src/lib/maps/clusters.ts) : seul le tracé de zone est utile à l'admin. */
/** Polygone circulaire (GeoJSON) pour la zone approximative sur la carte hébergée. */
export function circlePolygon(center: { lat: number; lng: number }, radiusM: number, steps = 64): [number, number][] {
  const R = 6_371_008.8;
  const lat1 = (center.lat * Math.PI) / 180;
  const lng1 = (center.lng * Math.PI) / 180;
  const d = radiusM / R;
  const ring: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const brg = (i / steps) * 2 * Math.PI;
    const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(brg));
    const lng2 = lng1 + Math.atan2(Math.sin(brg) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
    ring.push([(lng2 * 180) / Math.PI, (lat2 * 180) / Math.PI]);
  }
  return ring;
}
