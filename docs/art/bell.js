// The bell, drawn once for the icon and every picture. Its box is 200 x 200, it hangs from (100, 26).
// tilt and tongue: degrees; awake: 0 (asleep) to 1; big: only large eyes, for the smallest icons.
function bell({ tilt = 0, tongue = 0, awake = 1, big = false } = {}) {
  const eye = (x) =>
    awake > 0.15
      ? `<ellipse cx="${x}" cy="104" rx="${big ? 11 : 8}" ry="${(big ? 16 : 10.5) * awake}" fill="#4a2a05"/>${big ? '' : `<circle cx="${x + 3}" cy="${104 - 4 * awake}" r="${2.8 * awake}" fill="#fff"/>`}`
      : `<path d="M${x - 10} 104q10 8 20 0" fill="none" stroke="#4a2a05" stroke-width="5" stroke-linecap="round"/>`;
  const mouth =
    awake > 0.5
      ? '<path d="M88 119q12 20 24 0z" fill="#4a2a05" stroke="#4a2a05" stroke-width="4" stroke-linejoin="round"/>'
      : '<path d="M95 122q5 4 10 0" fill="none" stroke="#4a2a05" stroke-width="4.5" stroke-linecap="round"/>';
  return `<g transform="rotate(${tilt} 100 26)">
    <circle cx="100" cy="27" r="12" fill="none" stroke="#d98a00" stroke-width="9"/>
    <g transform="rotate(${tongue} 100 40)"><circle cx="100" cy="169" r="16" fill="#d98a00"/><circle cx="95" cy="173" r="5" fill="#ffd970"/></g>
    <path d="M100 34c-37 0-53 28-54 62-1 25-7 37-18 48-7 7-3 17 8 17h128c11 0 15-10 8-17-11-11-17-23-18-48-1-34-17-62-54-62z" fill="#ffc22e"/>
    <path d="M100 34c-5 0-9 .5-13 1.5 27 6 38 30 39 61 1 25 7 37 18 48 7 7 3 17-8 17h28c11 0 15-10 8-17-11-11-17-23-18-48-1-34-17-62-54-62z" fill="#f5a800"/>
    <path d="M66 70c4-11 10-17 18-20" fill="none" stroke="#fff0b8" stroke-width="8" stroke-linecap="round"/>
    ${eye(78)}${eye(122)}${big ? '' : `${mouth}<ellipse cx="62" cy="119" rx="8" ry="5" fill="#ff8a5c" opacity=".75"/><ellipse cx="138" cy="119" rx="8" ry="5" fill="#ff8a5c" opacity=".75"/>`}
  </g>`;
}
