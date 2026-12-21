// Player ink colours for Draw mode (shared by the phone and the server).
export const INK = [
  '#e63946', '#1d6fd6', '#2a9d58', '#f4a100', '#8e44ad', '#ff5fa8', '#00a3a3', '#8b5a2b', '#3b3b3b', '#ff7a00',
  '#6a994e', '#4361ee', '#c9184a', '#06b6d4', '#a16207', '#7c3aed', '#16a34a', '#db2777', '#0f766e', '#b45309',
];
export function inkFor(i) { return INK[Math.max(0, i) % INK.length]; }
