// Visual themes. All free. Each has its own colours (style.css), font,
// background, music style (sfx.js) and a little flavour text.
export const THEMES = [
  {
    id: 'noir', icon: '🕵️', name: 'Noir', sub: 'Rainy city, jazz & case files',
    swatch: ['#0e131f', '#d9a84e', '#eadbb6', '#d64541'], color: '#0e131f',
    file: 'CASE', secret: 'TOP SECRET', intro: 'A new case lands on your desk…', closed: 'CASE CLOSED',
  },
  {
    id: 'neon', icon: '🌃', name: 'Neon City', sub: 'Cyberpunk & synthwave',
    swatch: ['#08060f', '#00d9f5', '#ff2d8a', '#b26bff'], color: '#08060f',
    file: 'MISSION', secret: 'ENCRYPTED', intro: 'Incoming transmission…', closed: 'MISSION COMPLETE',
  },
  {
    id: 'haunted', icon: '🏚️', name: 'Haunted Manor', sub: 'Fog, candles & a music box',
    swatch: ['#0b0d0a', '#f08a24', '#d9d3bd', '#8fd16a'], color: '#0b0d0a',
    file: 'NIGHT', secret: 'CURSED', intro: 'The clock strikes midnight…', closed: 'SPIRIT BANISHED',
  },
  {
    id: 'pirate', icon: '🏴‍☠️', name: 'Pirate Cove', sub: 'Treasure maps & sea shanties',
    swatch: ['#071a24', '#e8b04a', '#ecd7a4', '#c8322b'], color: '#071a24',
    file: 'VOYAGE', secret: 'SEALED', intro: 'A message in a bottle washes ashore…', closed: 'TREASURE SAFE',
  },
];
export const THEME_MAP = Object.fromEntries(THEMES.map((t) => [t.id, t]));
