const paths = {
  pact: '<circle cx="8" cy="12" r="6.5"/><circle cx="16" cy="12" r="6.5"/><path d="M10 3h4m-4 18h4"/>',
  wonder: '<path d="m2 8 10-6 10 6H2Zm2 3h16M2 22h20M4 19h16M6 11v8m4-8v8m4-8v8m4-8v8"/>',
  sword: '<path d="m14.5 17.5 3 3m-1.5-7 4.5-4.5a2.1 2.1 0 0 0-3-3L13 10.5M7 15l-4 4m2.5-6.5L12 6m-1 13-2-2m8-8 2 2M3 21l2-2"/>',
  spark: '<path d="M12 2v4m0 12v4M2 12h4m12 0h4M5 5l2.5 2.5m9 9L19 19M5 19l2.5-2.5m9-9L19 5"/><circle cx="12" cy="12" r="2.5" fill="currentColor"/>',
  storm: '<path d="m13 2-9 12h7l-2 8 10-12h-7z" fill="currentColor"/>',
  unrest: '<path d="M12 3 2 21h20zm0 6v5m0 3.5v.5"/>',
  moon: '<path d="M20.7 14.4A9 9 0 0 1 9.6 3.3a9 9 0 1 0 11.1 11.1ZM17 2v6m-3-3h6"/>',
  arrow: '<path d="M3 12h17m-6-6 6 6-6 6"/>',
  tower: '<path d="m3 20 3-6h3l1-5h4l1 5h3l3 6H3ZM12 2v4M5 5l2 2m12-2-2 2M8 17h8"/>',
  garden: '<path d="M2 20h20M8 20v-5l-3-4h14l-3 4v5M12 11V8q-7 1-7-6 7 0 7 6 0-5 7-5-1 6-7 5"/>',
  orrery: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/><ellipse cx="12" cy="12" rx="11.5" ry="4" transform="rotate(-40 12 12)"/>',
  beacon: '<path d="m7 21 2-11h6l2 11M5 21h14M8 10h8M9 6l3-3 3 3v4H9ZM2 4l4 2m-4 4 4-2m16-4-4 2m4 4-4-2"/>',
  gem: '<path d="m12 2 8 9-8 11-8-11zM4 11h16M12 2l3 9-3 11-3-11z"/>',
  globe: '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18M5 6q7 4 14 0M5 18q7-4 14 0"/>',
  people: '<circle cx="12" cy="7" r="3"/><path d="M6 20v-2a6 6 0 0 1 12 0v2zM5 12a2.6 2.6 0 1 1 1-5m-3 13H1v-2q0-4 4-4m14-2a2.6 2.6 0 1 0-1-5m3 13h2v-2q0-4-4-4"/>',
  city: '<path d="M2 21h20M4 21V10l3 2V8l3 2V5h4v5l3-2v4l3-2v11M12 5V1l5 1-5 1M10 21v-4a2 2 0 0 1 4 0v4"/>',
  flag: '<path d="M5 22V3m0 1q4-3 8 0t8 0v10q-4 3-8 0t-8 0"/>',
  crown: '<path d="M4 17 2 6l6 5 4-8 4 8 6-5-2 11zM5 21h14"/><path d="m12 11 1.5 2-1.5 2-1.5-2z" fill="currentColor"/>',
  settings: '<path d="m10 2-.6 2.4-2 .9L5 4.1 2.5 8l2 1.9v4.2L2.5 16 5 20l2.4-1.3 2 .9L10 22h4l.6-2.4 2-.9L19 20l2.5-4-2-1.9V9.9l2-1.9L19 4.1l-2.4 1.2-2-.9L14 2z"/><circle cx="12" cy="12" r="3.5"/>',
  help: '<circle cx="12" cy="12" r="9.5"/><path d="M9 9a3 3 0 1 1 4 2.8q-1 .4-1 2.2m0 3v.1"/>',
  book: '<path d="M12 6q-4-3-10-2v15q5-1 10 2 5-3 10-2V4q-6-1-10 2v15M5 9l4 1m-4 3 4 1m10-5-4 1m4 3-4 1"/>',
  expand: '<path d="M14 4h6v6m0-6-7 7m-3 9H4v-6m0 6 7-7"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  plus: '<path d="M4 12h16M12 4v16"/>',
  minus: '<path d="M4 12h16"/>',
  home: '<circle cx="12" cy="12" r="8"/><path d="M12 1v5m0 12v5M1 12h5m12 0h5"/><circle cx="12" cy="12" r="2"/>',
  layers: '<path d="m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5"/>',
  terrain: '<path d="m1 20 9-16 5 9 3-5 5 12zM6 11l3 1 2-2 3 1m1 2-2 4"/>',
  play: '<path d="M6 3v18l15-9z" fill="currentColor"/>',
  pause: '<path d="M6 4h4v16H6zM15 4h4v16h-4z" fill="currentColor"/>',
  step: '<path d="M5 5v14l11-7z" fill="currentColor"/><path d="M19 5v14"/>',
  clock: '<path d="M5 3h14M5 21h14M7 3v4l10 10v4M17 3v4L7 17v4M9 7h6m-6 12h6l-3-3z"/>',
  trade: '<path d="M3 8h17l-5-5m6 13H4l5 5"/>',
  science: '<path d="M9 3h6m-5 0v7l-7 10h18l-7-10V3M8 14h8"/>',
  drop: '<path d="M12 2Q5 11 5 15a7 7 0 1 0 14 0q0-4-7-13Z"/>',
  leaf: '<path d="M4 18Q-1 6 21 3q-1 20-15 16M3 22l12-12"/>',
  dice: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 8h.1m7.9 0h.1M12 12h.1M8 16h.1m7.9 0h.1" stroke-width="2.8"/>',
  sun: '<circle cx="12" cy="12" r="4" fill="currentColor"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4M4 4l3 3m10 10 3 3M4 20l3-3M17 7l3-3" stroke-width="2.2"/>'
}
// Crest glyphs: China, Russia, India, Egypt, Australia, United States.
const symbols = [
  '<path d="M12 3 14 9h6l-5 3.5 2 6L12 15l-5 3.5 2-6L4 9h6z" fill="currentColor"/>',
  '<path d="M4 18 12 4l8 14H4Zm8-10v7" stroke-width="2"/><circle cx="12" cy="8" r="1.4" fill="currentColor"/>',
  '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.4" fill="currentColor"/><path d="M12 5v14M5 12h14"/>',
  '<path d="m6 19 6-15 6 15H6Zm3-4h6" stroke-width="1.8"/><path d="M9 9h6" stroke-width="1.4"/>',
  '<path d="M5 16c2-5 5-8 7-9 2 1 5 4 7 9-3 2-5 3-7 3s-4-1-7-3Z"/><path d="M8 16c1.2-2.4 2.6-3.8 4-4.4 1.4.6 2.8 2 4 4.4"/>',
  '<path d="m12 3 2.2 6.6H21l-5.4 3.9 2.1 6.5L12 16.4 6.3 20l2.1-6.5L3 9.6h6.8z" fill="currentColor"/>'
]

export function icon(name, size = 20) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`
}
export function crest(civ) {
  return `<svg class="crest" viewBox="0 0 36 42" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
    <path d="M18 1 34 6v13q-1 14-16 22Q3 33 2 19V6Z" fill="#0c1520" stroke-width="1.7"/>
    <path d="M18 4 31 8v11q0 11-13 18Q5 30 5 19V8Z" fill="currentColor" fill-opacity=".19" stroke-opacity=".54"/>
    <g transform="translate(6 7)" stroke-width="1.8">${symbols[civ.id]}</g></svg>`
}
