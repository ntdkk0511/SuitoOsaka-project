const HIDDEN_LAYER_PATTERNS = [
  /^building/,
  /-building/,
  /building-number/,
  /^block-number-label$/,
  /oneway-arrow/,
  /road-number/,
  /road-exit-shield/,
  /^admin-/,
  /^road-intersection$/,
  /^path-pedestrian-label$/,
  /^golf-hole-(line|label)$/,
  /^crosswalks$/,
  /^level-crossing$/,
  /^turning-feature/,
  /^water-depth$/
];

const ROAD_CASE_PATTERN = /^(road|bridge|tunnel)-.*-case$/;
const MAJOR_ROAD_PATTERN = /(motorway|trunk|primary)/;

const ROAD_FILL_LAYERS = [
  'tunnel-minor',
  'tunnel-minor-link',
  'tunnel-major-link',
  'tunnel-street',
  'tunnel-street-low',
  'tunnel-secondary-tertiary',
  'tunnel-primary',
  'tunnel-motorway-trunk',
  'road-minor',
  'road-minor-link',
  'road-major-link',
  'road-street',
  'road-street-low',
  'road-secondary-tertiary',
  'road-primary',
  'road-motorway-trunk',
  'road-construction',
  'bridge-minor',
  'bridge-minor-link',
  'bridge-major-link',
  'bridge-street',
  'bridge-street-low',
  'bridge-secondary-tertiary',
  'bridge-primary',
  'bridge-motorway-trunk',
  'bridge-major-link-2',
  'bridge-motorway-trunk-2'
];

const PARK_CLASSES = ['park', 'garden', 'playground', 'golf', 'cemetery', 'national_park', 'nature_reserve'];
const PARK_TYPES = ['park', 'garden', 'playground', 'golf', 'golf_course', 'cemetery'];

const LANDUSE_COLOR = [
  'match',
  ['get', 'class'],
  'park', '#7AD674',
  'grass', '#7AD674',
  'wood', '#7AD674',
  'scrub', '#7AD674',
  'pitch', '#7AD674',
  'golf', '#7AD674',
  'cemetery', '#8FD98B',
  'national_park', '#7AD674',
  'airport', '#DCE9F5',
  'hospital', '#F7D6DC',
  'school', '#F7E9BE',
  'commercial_area', '#F4E4C1',
  'residential', '#ECE6D4',
  'facility', '#E3E7DF',
  'industrial', '#E3E7DF',
  '#E6EED6'
];

const LANDCOVER_COLOR = [
  'match',
  ['get', 'class'],
  'wood', '#6ECB68',
  'scrub', '#7AD674',
  'grass', '#7AD674',
  'crop', '#CFE4A8',
  'snow', '#EAF6FB',
  '#7AD674'
];

const shouldHideLayer = (id) => HIDDEN_LAYER_PATTERNS.some(pattern => pattern.test(id));

export function applyCozyMapStyle(map) {
  if (!map || !map.getStyle) return;
  const layers = map.getStyle()?.layers || [];

  layers.forEach(layer => {
    const id = layer.id;

    if (shouldHideLayer(id)) {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none');
      return;
    }

    if (ROAD_CASE_PATTERN.test(id)) {
      const edgeColor = MAJOR_ROAD_PATTERN.test(id) ? '#FCD34D' : '#C9BFA8';
      map.setPaintProperty(id, 'line-color', edgeColor);
      return;
    }

    if (ROAD_FILL_LAYERS.includes(id)) {
      map.setPaintProperty(id, 'line-color', '#FFFFFF');
    }
  });

  if (map.getLayer('background')) map.setPaintProperty('background', 'background-color', '#ECE6D4');
  if (map.getLayer('land')) map.setPaintProperty('land', 'background-color', '#E6EED6');
  if (map.getLayer('national-park')) map.setPaintProperty('national-park', 'fill-color', '#7AD674');
  if (map.getLayer('landcover')) map.setPaintProperty('landcover', 'fill-color', LANDCOVER_COLOR);
  if (map.getLayer('landuse')) {
    map.setPaintProperty('landuse', 'fill-color', LANDUSE_COLOR);
    map.setPaintProperty('landuse', 'fill-opacity', 1);
  }

  if (map.getLayer('water')) map.setPaintProperty('water', 'fill-color', '#3EC1F3');
  if (map.getLayer('waterway')) map.setPaintProperty('waterway', 'line-color', '#3EC1F3');
  if (map.getLayer('water-shadow')) map.setPaintProperty('water-shadow', 'fill-color', '#2FB4E6');
  if (map.getLayer('waterway-shadow')) map.setPaintProperty('waterway-shadow', 'line-color', '#2FB4E6');

  // 地名・駅名などのラベルを濃いネイビー＋白フチで読みやすくする
  layers.forEach(layer => {
    if (layer.type !== 'symbol') return;
    if (!layer.layout || !layer.layout['text-field']) return;
    if (!map.getLayer(layer.id)) return;
    map.setPaintProperty(layer.id, 'text-color', '#1E3A5F');
    map.setPaintProperty(layer.id, 'text-halo-color', '#FFFFFF');
    map.setPaintProperty(layer.id, 'text-halo-width', 1.3);
    map.setPaintProperty(layer.id, 'text-halo-blur', 0.15);
  });

  if (map.getLayer('poi-label')) {
    map.setFilter('poi-label', [
      'any',
      ['match', ['get', 'class'], PARK_CLASSES, true, false],
      ['match', ['get', 'type'], PARK_TYPES, true, false]
    ]);
  }

  if (map.getLayer('transit-label')) {
    map.setFilter('transit-label', [
      'all',
      ['<=', ['get', 'filterrank'], 4],
      ['match', ['get', 'mode'], ['rail', 'metro_rail', 'light_rail', 'ferry'], true, false],
      ['!=', ['get', 'stop_type'], 'entrance']
    ]);
  }

  if (map.getLayer('road-label')) {
    map.setFilter('road-label', [
      'all',
      ['has', 'name'],
      ['any',
        ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary'], true, false],
        ['==', ['get', 'structure'], 'bridge']
      ]
    ]);
  }

  if (map.getLayer('waterway-label')) {
    map.setFilter('waterway-label', [
      'all',
      ['match', ['get', 'class'], ['canal', 'river', 'disputed_canal', 'disputed_river'], true, false],
      ['==', ['geometry-type'], 'LineString']
    ]);
  }
}
