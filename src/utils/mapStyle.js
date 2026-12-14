const HIDDEN_LAYER_PATTERNS = [
  /building-number/, /^block-number-label$/, /oneway-arrow/,
  /road-number/, /road-exit-shield/, /^admin-/, /^road-intersection$/, /^path-pedestrian-label$/,
  /^golf-hole-(line|label)$/, /^crosswalks$/, /^level-crossing$/, /^turning-feature/, /^water-depth$/,
  /^road-label-small$/, /^poi-label-small$/, /^road-(minor|minor-link|street)-.*-case$/
];
const ROAD_CASE_PATTERN = /^(road|bridge|tunnel)-.*-case$/;
const ROAD_LINE_PATTERN = /^(road|bridge|tunnel)-.*$/;
const ROAD_FILL_LAYERS = [
  'tunnel-minor','tunnel-minor-link','tunnel-major-link','tunnel-street','tunnel-street-low',
  'tunnel-secondary-tertiary','tunnel-primary','tunnel-motorway-trunk','road-minor','road-minor-link',
  'road-major-link','road-street','road-street-low','road-secondary-tertiary','road-primary',
  'road-motorway-trunk','road-construction','bridge-minor','bridge-minor-link','bridge-major-link',
  'bridge-street','bridge-street-low','bridge-primary','bridge-motorway-trunk','bridge-major-link-2','bridge-motorway-trunk-2'
];
const PARK_CLASSES = ['park','garden','playground','golf','cemetery','national_park','nature_reserve'];
const PARK_TYPES = ['park','garden','playground','golf','golf_course','cemetery'];
const BUILDING_COLORS = [
  '#F28B82','#F8AD78','#FACE6C','#F7E07D','#A4D686','#88D4B2',
  '#7ECCE2','#8EB8EC','#A8A6EA','#CAA4E4','#EE9CBA','#E4987C'
];
const BUILDING_COLOR_INDEX = ['%', ['coalesce', ['id'], ['round', ['*', ['coalesce', ['get', 'height'], 10], 13]], 0], 12];
const BUILDING_COLOR_EXPRESSION = ['match', BUILDING_COLOR_INDEX, ...BUILDING_COLORS.flatMap((color, index) => [index, color]), BUILDING_COLORS[0]];
const LANDMARK_BUILDING_FILTER = ['any',
  ['>=', ['coalesce', ['to-number', ['get', 'height']], 0], 12],
  ['in', ['get', 'type'], ['literal', ['commercial', 'public', 'school', 'university', 'hospital', 'train_station', 'industrial', 'office', 'civic', 'apartments']]]
];
const withLandmarkBuildingFilter = filter => filter
  ? ['all', filter, LANDMARK_BUILDING_FILTER]
  : LANDMARK_BUILDING_FILTER;
const hidden = id => HIDDEN_LAYER_PATTERNS.some(pattern => pattern.test(id));

export function applyCozyMapStyle(map) {
  if (!map?.getStyle) return;
  // Streets may ship buildings as 3D extrusion layers. Replace those layers
  // with flat fills before styling so the map never mixes ground and 3D faces.
  let layers = map.getStyle()?.layers || [];
  layers.filter(layer => layer.type === 'fill-extrusion' && /building/.test(layer.id)).forEach(layer => {
    const currentLayers = map.getStyle()?.layers || [];
    const index = currentLayers.findIndex(candidate => candidate.id === layer.id);
    const beforeId = currentLayers[index + 1]?.id;
    const fill = {
      id: layer.id,
      type: 'fill',
      source: layer.source,
      ...(layer['source-layer'] ? { 'source-layer': layer['source-layer'] } : {}),
      ...(layer.filter ? { filter: layer.filter } : {}),
      ...(layer.minzoom !== undefined ? { minzoom: layer.minzoom } : {}),
      ...(layer.maxzoom !== undefined ? { maxzoom: layer.maxzoom } : {}),
      ...(layer.layout ? { layout: layer.layout } : {}),
      paint: { 'fill-color': layer.paint?.['fill-extrusion-color'] || '#E8B79D' }
    };
    map.removeLayer(layer.id);
    if (beforeId && map.getLayer(beforeId)) map.addLayer(fill, beforeId);
    else map.addLayer(fill);
  });
  layers = map.getStyle()?.layers || [];
  layers.forEach(layer => {
    const id = layer.id;
    if (layer.type === 'symbol') { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none'); return; }
    if (hidden(id)) { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none'); return; }
    if (layer.type === 'line' && ROAD_LINE_PATTERN.test(id)) {
      map.setLayoutProperty(id, 'line-cap', 'butt');
      map.setLayoutProperty(id, 'line-join', 'miter');
      map.setPaintProperty(id, 'line-color', 'rgba(247, 240, 226, 0.98)');
      map.setPaintProperty(id, 'line-width', ['interpolate', ['linear'], ['zoom'], 10, 0.6, 16, 0.9]);
    }
    if (ROAD_CASE_PATTERN.test(id)) {
      map.setPaintProperty(id, 'line-color', 'rgba(128, 120, 110, 0.45)');
      map.setPaintProperty(id, 'line-width', ['interpolate', ['linear'], ['zoom'], 10, 0.6, 16, 0.9]);
      return;
    }
    if (ROAD_FILL_LAYERS.includes(id)) {
      map.setPaintProperty(id, 'line-color', 'rgba(247, 240, 226, 0.98)');
      map.setPaintProperty(id, 'line-width', ['interpolate', ['linear'], ['zoom'], 10, 0.6, 16, 0.9]);
    }
    if (layer.type === 'line' && /boundary|admin/.test(id)) map.setPaintProperty(id, 'line-color', '#B9BDBD');
    if (/building/.test(id) && ['fill', 'fill-extrusion', 'line'].includes(layer.type)) {
      map.setFilter(id, withLandmarkBuildingFilter(layer.filter));
    }
    if (layer.type === 'fill' && /building/.test(id)) {
      map.setLayerZoomRange(id, 10, 24);
      map.setPaintProperty(id, 'fill-color', BUILDING_COLOR_EXPRESSION);
      map.setPaintProperty(id, 'fill-opacity', 0.55);
      map.setPaintProperty(id, 'fill-antialias', true);
      map.setPaintProperty(id, 'fill-outline-color', 'rgba(82, 92, 102, 0.38)');
      const shadowId = `${id}-soft-shadow`;
      if (map.getLayer(shadowId)) map.setLayoutProperty(shadowId, 'visibility', 'none');
      const outlineId = `${id}-pencil-outline`;
      if (!map.getLayer(outlineId) && layer.source) {
        const layerIndex = layers.findIndex(candidate => candidate.id === id);
        const nextLayerId = layers[layerIndex + 1]?.id;
        const outline = { id: outlineId, type: 'line', source: layer.source, ...(layer['source-layer'] ? { 'source-layer': layer['source-layer'] } : {}), filter: withLandmarkBuildingFilter(layer.filter), minzoom: 10, maxzoom: 24, paint: { 'line-color': 'rgba(82, 92, 102, 0.38)', 'line-width': 0.8 } };
        if (nextLayerId) map.addLayer(outline, nextLayerId);
        else map.addLayer(outline);
      }
      if (map.getLayer(outlineId)) {
        map.setLayerZoomRange(outlineId, 10, 24);
        map.setFilter(outlineId, withLandmarkBuildingFilter(layer.filter));
        map.setPaintProperty(outlineId, 'line-color', 'rgba(82, 92, 102, 0.38)');
        map.setPaintProperty(outlineId, 'line-width', 0.8);
      }
    }
  });
  if (map.getLayer('background')) map.setPaintProperty('background', 'background-color', '#EDE0C4');
  if (map.getLayer('land')) map.setPaintProperty('land', 'background-color', '#EDE0C4');
  layers.filter(layer => ROAD_FILL_LAYERS.includes(layer.id)).forEach(layer => {
    if (map.getLayer(layer.id)) map.setPaintProperty(layer.id, 'line-color', ROAD_CASE_PATTERN.test(layer.id) ? 'rgba(128, 120, 110, 0.45)' : 'rgba(247, 240, 226, 0.98)');
  });
  if (map.getLayer('landcover')) {
    map.setLayerZoomRange('landcover', 10, 24);
    map.setPaintProperty('landcover', 'fill-color', '#D2E6BC');
    map.setPaintProperty('landcover', 'fill-opacity', 0.92);
    map.setPaintProperty('landcover', 'fill-antialias', true);
  }
  if (map.getLayer('landuse')) {
    map.setLayerZoomRange('landuse', 10, 24);
    map.setPaintProperty('landuse', 'fill-color', ['match', ['coalesce', ['get', 'class'], ['get', 'type']], ['park', 'grass', 'wood', 'scrub', 'pitch', 'garden', 'cemetery', 'school', 'college', 'university', 'recreation_ground'], '#D2E6BC', '#EDE0C4']);
    map.setPaintProperty('landuse', 'fill-opacity', 0.92);
    map.setPaintProperty('landuse', 'fill-antialias', true);
  }
  if (map.getLayer('water')) {
    map.setLayerZoomRange('water', 10, 24);
    map.setPaintProperty('water', 'fill-color', '#FCFAF5');
    map.setPaintProperty('water', 'fill-opacity', 1);
    map.setPaintProperty('water', 'fill-outline-color', 'rgba(85, 93, 96, 0.42)');
    map.setPaintProperty('water', 'fill-antialias', true);
  }
  for (const id of ['waterway','waterway-shadow']) if (map.getLayer(id)) map.setPaintProperty(id, 'line-color', '#66747B');
  for (const id of ['water-shadow']) if (map.getLayer(id)) map.setPaintProperty(id, 'fill-color', '#F3F7EE');

  layers.forEach(layer => {
    if (layer.type === 'symbol' && map.getLayer(layer.id)) map.setLayoutProperty(layer.id, 'visibility', 'none');
  });
  if (map.getLayer('poi-label')) map.setFilter('poi-label', ['any', ['match',['get','class'],PARK_CLASSES,true,false], ['match',['get','type'],PARK_TYPES,true,false]]);
  if (map.getLayer('transit-label')) map.setFilter('transit-label', ['all',['<=',['get','filterrank'],4],['match',['get','mode'],['rail','metro_rail','light_rail','ferry'],true,false],['!=',['get','stop_type'],'entrance']]);
  if (map.getLayer('road-label')) map.setFilter('road-label', ['all',['has','name'],['any',['match',['get','class'],['motorway','trunk','primary','secondary'],true,false],['==',['get','structure'],'bridge']]]);
  if (map.getLayer('waterway-label')) map.setFilter('waterway-label', ['all',['match',['get','class'],['canal','river','disputed_canal','disputed_river'],true,false],['==',['geometry-type'],'LineString']]);
}
