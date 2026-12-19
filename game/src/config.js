// Lantern Skies configuration. Marketed numbers are exact and asserted below.
export const COURSE_COUNT = 6;
export const AIRCRAFT_COUNT = 4;
export const RINGS_PER_COURSE = 6;
export const RING_TOTAL = COURSE_COUNT * RINGS_PER_COURSE; // 36
export const WEATHER_MODES = ['Clear', 'Windy', 'Storm'];

if (COURSE_COUNT !== 6) throw new Error('course count mismatch');
if (AIRCRAFT_COUNT !== 4) throw new Error('aircraft count mismatch');
if (RING_TOTAL !== 36) throw new Error('ring total mismatch');

export const WEATHER = {
  Clear: { wind: 0, gust: 0, visibility: 1, turbulence: 0 },
  Windy: { wind: 0.35, gust: 0.55, visibility: 0.92, turbulence: 0.4 },
  Storm: { wind: 0.7, gust: 1.0, visibility: 0.62, turbulence: 0.9 },
};

export const AIRCRAFT = [
  { id: 'sparrow', name: 'Sparrow Trainer', speed: 0.55, handling: 0.75, armor: 0.6, stall: 0.28, boost: 0.45, color: '#f6c36b', accent: '#fff0d0' },
  { id: 'kestrel', name: 'Kestrel Racer', speed: 0.85, handling: 0.9, armor: 0.35, stall: 0.34, boost: 0.7, color: '#ff5f6d', accent: '#ffd0d6' },
  { id: 'heron', name: 'Heron Seaplane', speed: 0.62, handling: 0.6, armor: 0.7, stall: 0.26, boost: 0.4, color: '#6fd3ff', accent: '#d8f4ff' },
  { id: 'albatross', name: 'Albatross Heavy', speed: 0.45, handling: 0.45, armor: 0.95, stall: 0.24, boost: 0.3, color: '#b8c7d9', accent: '#eef4fa' },
];

if (AIRCRAFT.length !== AIRCRAFT_COUNT) throw new Error('aircraft list mismatch');

export const COURSES = [
  {
    id: 'dawn-coast', name: 'Dawn Coast', subtitle: 'First light over the shallows',
    palette: { skyTop: '#1a2a5c', skyBot: '#f0a06a', sun: '#ffd38a', water: '#2a6f9e', ground: '#6fa36b', accent: '#ffd38a' },
    weather: 'Clear', terrain: 'coast', runway: true,
    rings: [
      [ -40, 0, 120 ], [ -10, 8, 260 ], [ 35, 14, 420 ], [ 70, 10, 560 ], [ 95, 6, 700 ], [ 110, 2, 820 ]
    ],
  },
  {
    id: 'dusk-lantern', name: 'Dusk Lantern Bay', subtitle: 'Lanterns over dark water',
    palette: { skyTop: '#140a2e', skyBot: '#ff6b3d', sun: '#ff9a5a', water: '#0f2a4a', ground: '#3a2a4e', accent: '#ffcc66' },
    weather: 'Windy', terrain: 'bay', runway: true,
    rings: [
      [ -60, 10, 140 ], [ -20, 18, 300 ], [ 25, 24, 470 ], [ 70, 16, 620 ], [ 105, 8, 760 ], [ 125, 3, 900 ]
    ],
  },
  {
    id: 'mountain-pass', name: 'Mountain Pass', subtitle: 'Thin air between peaks',
    palette: { skyTop: '#0b1d3a', skyBot: '#8fb3d9', sun: '#e8f0ff', water: '#2f5f8a', ground: '#6b7f6a', accent: '#e8f0ff' },
    weather: 'Windy', terrain: 'mountains', runway: false,
    rings: [
      [ -50, 20, 150 ], [ -10, 34, 320 ], [ 30, 46, 500 ], [ 75, 38, 660 ], [ 100, 28, 800 ], [ 120, 18, 940 ]
    ],
  },
  {
    id: 'storm-isles', name: 'Storm Isles', subtitle: 'Gusts between green islands',
    palette: { skyTop: '#1b2433', skyBot: '#5a6f8a', sun: '#cfd8e6', water: '#1f3b5c', ground: '#4f7a5a', accent: '#ffe08a' },
    weather: 'Storm', terrain: 'isles', runway: false,
    rings: [
      [ -70, 12, 130 ], [ -25, 20, 290 ], [ 20, 26, 450 ], [ 65, 22, 610 ], [ 95, 14, 760 ], [ 115, 8, 890 ]
    ],
  },
  {
    id: 'night-runway', name: 'Night Runway', subtitle: 'Lights in the dark',
    palette: { skyTop: '#02040f', skyBot: '#0a1a3a', sun: '#bfe0ff', water: '#0a1628', ground: '#1a2a1e', accent: '#7fd3ff' },
    weather: 'Clear', terrain: 'runway', runway: true,
    rings: [
      [ -30, 6, 120 ], [ 5, 10, 260 ], [ 40, 12, 410 ], [ 70, 9, 560 ], [ 95, 5, 700 ], [ 115, 2, 830 ]
    ],
  },
  {
    id: 'festival-finale', name: 'Festival Finale', subtitle: 'Lanterns and confetti',
    palette: { skyTop: '#2a1040', skyBot: '#ff7a3d', sun: '#ffd27a', water: '#2a1a4a', ground: '#4a2a5a', accent: '#ff9ad5' },
    weather: 'Windy', terrain: 'festival', runway: true,
    rings: [
      [ -55, 12, 150 ], [ -15, 20, 310 ], [ 30, 28, 480 ], [ 75, 20, 640 ], [ 105, 12, 780 ], [ 130, 5, 920 ]
    ],
  },
];

if (COURSES.length !== COURSE_COUNT) throw new Error('course list mismatch');
for (const c of COURSES) {
  if (!Array.isArray(c.rings) || c.rings.length !== RINGS_PER_COURSE) throw new Error('ring count mismatch ' + c.id);
}
const totalRings = COURSES.reduce((n, c) => n + c.rings.length, 0);
if (totalRings !== RING_TOTAL) throw new Error('ring total mismatch: ' + totalRings);

export function courseById(id) { return COURSES.find(c => c.id === id) || COURSES[0]; }
export function aircraftById(id) { return AIRCRAFT.find(a => a.id === id) || AIRCRAFT[0]; }