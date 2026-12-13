const COLORS = [
  'rgba(242, 139, 130, 0.72)', 'rgba(248, 173, 120, 0.72)',
  'rgba(250, 206, 108, 0.72)', 'rgba(247, 224, 125, 0.72)',
  'rgba(164, 214, 134, 0.72)', 'rgba(136, 212, 178, 0.72)',
  'rgba(126, 204, 226, 0.72)', 'rgba(142, 184, 236, 0.72)',
  'rgba(168, 166, 234, 0.72)', 'rgba(202, 164, 228, 0.72)',
  'rgba(238, 156, 186, 0.72)', 'rgba(228, 152, 124, 0.72)'
];
const hash = value => { let h = 2166136261; for (const c of String(value)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const lngLat = p => Array.isArray(p) && Number.isFinite(+p[0]) && Number.isFinite(+p[1]) ? [+p[0], +p[1]] : null;
const xy = (p, lat0) => [p[0] * 111320 * Math.cos(lat0 * Math.PI / 180), p[1] * 110574];
const ringMeasure = (point, ring) => {
  const lat0 = point[1], p = xy(point, lat0);
  let inside = false, min = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a0 = lngLat(ring[j]), b0 = lngLat(ring[i]); if (!a0 || !b0) continue;
    const a = xy(a0, lat0), b = xy(b0, lat0), dx = b[0] - a[0], dy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((p[0]-a[0])*dx + (p[1]-a[1])*dy) / (dx*dx+dy*dy || 1)));
    min = Math.min(min, Math.hypot(p[0] - a[0] - t*dx, p[1] - a[1] - t*dy));
    if ((a0[1] > point[1]) !== (b0[1] > point[1]) && point[0] < (b0[0]-a0[0])*(point[1]-a0[1])/(b0[1]-a0[1])+a0[0]) inside = !inside;
  }
  return { inside, distance: min };
};
const polygons = geometry => geometry?.type === 'Polygon' ? [geometry.coordinates] : geometry?.type === 'MultiPolygon' ? geometry.coordinates : [];
const distanceToPolygon = (point, polygon) => {
  if (!polygon?.length) return Infinity;
  const outer = ringMeasure(point, polygon[0]);
  if (!outer.inside) return outer.distance;
  const holes = polygon.slice(1).map(ring => ringMeasure(point, ring));
  const containingHole = holes.find(hole => hole.inside);
  return containingHole ? containingHole.distance : 0;
};
const featureKey = f => f.id ?? f.properties?.id ?? f.properties?.['@id'] ?? JSON.stringify(f.geometry?.coordinates?.[0]?.[0] || f.geometry?.coordinates?.[0] || []);
const projectRing = (ctx, map, ring) => { ring.forEach((coord, i) => { const p = map.project(coord); if (i) ctx.lineTo(p.x,p.y); else ctx.moveTo(p.x,p.y); }); ctx.closePath(); };

export function drawBuildingArtLayer(canvas, map, trail, visitedSpots = [], plateauFeatures = []) {
  if (!canvas || !map?.isStyleLoaded?.()) return;
  const rect = map.getCanvas().getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 1.5);
  canvas.style.width = `${rect.width}px`; canvas.style.height = `${rect.height}px`;
  canvas.width = Math.round(rect.width*dpr); canvas.height = Math.round(rect.height*dpr);
  const ctx = canvas.getContext('2d'); if (!ctx) return;
  ctx.setTransform(dpr,0,0,dpr,0,0); ctx.clearRect(0,0,rect.width,rect.height);
  let rendered = [];
  const buildingLayers = (map.getStyle()?.layers || []).filter(layer => layer.type === 'fill' && layer['source-layer'] === 'building').map(layer => layer.id);
  try { rendered = buildingLayers.length ? map.queryRenderedFeatures({ layers: buildingLayers }) : []; } catch { rendered = []; }
  const features = [...plateauFeatures, ...rendered].filter(f => polygons(f.geometry).length);
  const gps = (Array.isArray(trail) ? trail : []).map(p => Array.isArray(p) ? lngLat(p) : lngLat([p?.lng,p?.lat])).filter(Boolean);
  const spots = visitedSpots.map(s => lngLat(s?.lngLat || s)).filter(Boolean);
  const buildings = new Map();
  for (const feature of features) {
    const key = String(featureKey(feature));
    if (!buildings.has(key)) buildings.set(key, { key, polys: [], id: feature.id });
    buildings.get(key).polys.push(...polygons(feature.geometry));
  }
  for (const building of buildings.values()) {
    const { key, polys } = building;
    const explored = polys.some(poly => gps.some(p => distanceToPolygon(p,poly) <= 14) || spots.some(p => distanceToPolygon(p,poly) <= 80));
    // Fog openings are wider than the whole-building threshold. Cover every
    // complete footprint first so an unqualified building cannot show as a
    // partial shape where a cutout crosses its walls.
    ctx.save(); ctx.fillStyle = '#FCFCFA';
    for (const poly of polys) {
      ctx.beginPath(); poly.forEach(ring => projectRing(ctx,map,ring)); ctx.fill('evenodd');
    }
    ctx.restore();
    if (!explored) continue;
    const firstRing = polys[0]?.[0] || [];
    const centroid = firstRing.reduce((sum, point) => [sum[0] + (Number(point[0]) || 0), sum[1] + (Number(point[1]) || 0)], [0, 0]);
    const centerKey = firstRing.length ? `${centroid[0] / firstRing.length},${centroid[1] / firstRing.length}` : '';
    const color = COLORS[hash(`${key}:${centerKey}`)%COLORS.length];
    for (const poly of polys) {
      ctx.save(); ctx.beginPath(); poly.forEach(ring => projectRing(ctx,map,ring)); ctx.clip('evenodd');
      const pts = poly[0].map(p => map.project(p));
      const minX=Math.min(...pts.map(p=>p.x)), maxX=Math.max(...pts.map(p=>p.x)), minY=Math.min(...pts.map(p=>p.y)), maxY=Math.max(...pts.map(p=>p.y));
      const grad=ctx.createLinearGradient(minX,minY,maxX,maxY);
      grad.addColorStop(0,color.replace(/0\.72\)$/, '0.56)'));
      grad.addColorStop(.55,color);
      grad.addColorStop(1,color.replace(/0\.72\)$/, '0.82)'));
      ctx.fillStyle=grad; ctx.fillRect(minX-3,minY-3,maxX-minX+6,maxY-minY+6);
      ctx.globalAlpha=.16; ctx.strokeStyle=color; ctx.lineWidth=2; ctx.stroke(); ctx.restore();
      ctx.save(); ctx.beginPath(); poly.forEach(ring => projectRing(ctx,map,ring)); ctx.strokeStyle='rgba(110, 102, 95, 0.75)'; ctx.lineWidth=1.0; ctx.lineJoin='round'; ctx.stroke(); ctx.restore();
    }
  }
}
