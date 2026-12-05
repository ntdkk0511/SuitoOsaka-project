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
  'park', '#D4F2D8',
  'grass', '#D4F2D8',
  'wood', '#D4F2D8',
  'scrub', '#D4F2D8',
  'pitch', '#D4F2D8',
  'golf', '#D4F2D8',
  'cemetery', '#D4F2D8',
  'national_park', '#D4F2D8',
  'airport', '#E6EEF9',
  'hospital', '#FCE9EC',
  'school', '#FFF6DE',
  'commercial_area', '#FFF7E6',
  'residential', '#F6F7F2',
  'facility', '#EDF0F4',
  'industrial', '#EDF0F4',
  '#F2F4F7'
];

const LANDCOVER_COLOR = [
  'match',
  ['get', 'class'],
  'wood', '#C9ECD0',
  'scrub', '#D4F2D8',
  'grass', '#D4F2D8',
  'crop', '#EFF4E6',
  'snow', '#EAF6FB',
  '#D4F2D8'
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
      const edgeColor = MAJOR_ROAD_PATTERN.test(id) ? '#EFE7CF' : '#E3E7EA';
      map.setPaintProperty(id, 'line-color', edgeColor);
      return;
    }

    if (ROAD_FILL_LAYERS.includes(id)) {
      map.setPaintProperty(id, 'line-color', '#FFFFFF');
    }
  });

  if (map.getLayer('land')) map.setPaintProperty('land', 'background-color', '#F6F7F2');
  if (map.getLayer('national-park')) map.setPaintProperty('national-park', 'fill-color', '#D4F2D8');
  if (map.getLayer('landcover')) map.setPaintProperty('landcover', 'fill-color', LANDCOVER_COLOR);
  if (map.getLayer('landuse')) {
    map.setPaintProperty('landuse', 'fill-color', LANDUSE_COLOR);
    map.setPaintProperty('landuse', 'fill-opacity', 1);
  }

  if (map.getLayer('water')) map.setPaintProperty('water', 'fill-color', '#BEE8FA');
  if (map.getLayer('waterway')) map.setPaintProperty('waterway', 'line-color', '#BEE8FA');
  if (map.getLayer('water-shadow')) map.setPaintProperty('water-shadow', 'fill-color', '#B4E3F8');
  if (map.getLayer('waterway-shadow')) map.setPaintProperty('waterway-shadow', 'line-color', '#B4E3F8');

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
