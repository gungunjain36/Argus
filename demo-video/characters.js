// Cartoon characters for the demo video, as SVG strings, shared by motion.html (story scenes) and compose.html
// (the mascot in the corner of app scenes).
//   mascot({ wave, look })  Argus, a round little detective with a hat and a magnifying glass
//   priya(mood)             a developer at her laptop; mood: 'happy' | 'shock' | 'tired' | 'relief'

const INK = '#2b2540';

function mascot({ wave = false, size = 220, id = 'm' } = {}) {
  return `<svg class="mascot" width="${size}" height="${size * 1.1}" viewBox="0 0 200 220" aria-hidden="true">
  <defs>
    <radialGradient id="${id}-body" cx="0.38" cy="0.32" r="0.8"><stop offset="0" stop-color="#8fb0ff"/><stop offset="0.6" stop-color="#5b7cfa"/><stop offset="1" stop-color="#4361ee"/></radialGradient>
    <radialGradient id="${id}-glass" cx="0.35" cy="0.35" r="0.7"><stop offset="0" stop-color="#ffffff" stop-opacity="0.95"/><stop offset="1" stop-color="#bde7ff" stop-opacity="0.55"/></radialGradient>
  </defs>
  <ellipse cx="100" cy="210" rx="58" ry="8" fill="${INK}" opacity="0.12"/>
  <g class="m-bob">
    <!-- feet -->
    <ellipse cx="74" cy="198" rx="20" ry="11" fill="#3b4fd8"/><ellipse cx="126" cy="198" rx="20" ry="11" fill="#3b4fd8"/>
    <!-- body -->
    <path d="M100 52 C 150 52, 170 95, 166 140 C 162 182, 136 200, 100 200 C 64 200, 38 182, 34 140 C 30 95, 50 52, 100 52 Z" fill="url(#${id}-body)" stroke="${INK}" stroke-width="4"/>
    <ellipse cx="100" cy="155" rx="40" ry="32" fill="#c9d6ff" opacity="0.75"/>
    <!-- cheeks -->
    <ellipse cx="62" cy="128" rx="11" ry="7" fill="#ff8fb1" opacity="0.8"/><ellipse cx="138" cy="128" rx="11" ry="7" fill="#ff8fb1" opacity="0.8"/>
    <!-- eyes -->
    <g class="m-eyes">
      <ellipse cx="78" cy="108" rx="14" ry="17" fill="#fff" stroke="${INK}" stroke-width="3.5"/><ellipse cx="122" cy="108" rx="14" ry="17" fill="#fff" stroke="${INK}" stroke-width="3.5"/>
      <circle cx="81" cy="111" r="7" fill="${INK}"/><circle cx="125" cy="111" r="7" fill="${INK}"/>
      <circle cx="84" cy="107" r="2.6" fill="#fff"/><circle cx="128" cy="107" r="2.6" fill="#fff"/>
    </g>
    <!-- smile -->
    <path d="M86 135 Q 100 149, 114 135" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>
    <!-- detective hat -->
    <path d="M44 70 Q 100 40, 156 70 Q 150 78, 100 74 Q 50 78, 44 70 Z" fill="#a0522d" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M60 66 Q 62 22, 100 20 Q 138 22, 140 66 Q 100 56, 60 66 Z" fill="#c8733e" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M62 58 Q 100 48, 138 58" fill="none" stroke="#7b3f1d" stroke-width="7"/>
    <!-- left arm -->
    <path d="M40 140 Q 20 150, 24 170" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>
    <!-- right arm holding the magnifier -->
    <g class="${wave ? 'm-wave' : 'm-hold'}">
      <path d="M160 140 Q 178 128, 182 108" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>
      <line x1="182" y1="108" x2="190" y2="88" stroke="#7b3f1d" stroke-width="7" stroke-linecap="round"/>
      <circle cx="194" cy="70" r="20" fill="url(#${id}-glass)" stroke="${INK}" stroke-width="5"/>
      <path d="M184 62 Q 188 56, 196 56" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>
    </g>
  </g>
</svg>`;
}

function priya(mood = 'happy', size = 380) {
  const mouths = {
    happy: '<path d="M84 128 Q 100 142, 116 128" fill="none" stroke="#2b2540" stroke-width="4" stroke-linecap="round"/>',
    relief: '<path d="M82 126 Q 100 146, 118 126 Z" fill="#fff" stroke="#2b2540" stroke-width="3.5" stroke-linejoin="round"/>',
    shock: '<ellipse cx="100" cy="134" rx="9" ry="12" fill="#2b2540"/>',
    tired: '<path d="M86 134 Q 100 126, 114 134" fill="none" stroke="#2b2540" stroke-width="4" stroke-linecap="round"/>',
  };
  const brows = {
    happy: '<path d="M70 88 Q 80 82, 90 87 M110 87 Q 120 82, 130 88" fill="none" stroke="#3b2a2a" stroke-width="4" stroke-linecap="round"/>',
    relief: '<path d="M70 86 Q 80 80, 90 85 M110 85 Q 120 80, 130 86" fill="none" stroke="#3b2a2a" stroke-width="4" stroke-linecap="round"/>',
    shock: '<path d="M70 80 Q 80 72, 90 80 M110 80 Q 120 72, 130 80" fill="none" stroke="#3b2a2a" stroke-width="4" stroke-linecap="round"/>',
    tired: '<path d="M70 92 Q 80 88, 90 90 M110 90 Q 120 88, 130 92" fill="none" stroke="#3b2a2a" stroke-width="4" stroke-linecap="round"/>',
  };
  const eyes = mood === 'tired'
    ? '<path d="M74 104 Q 80 108, 86 104 M114 104 Q 120 108, 126 104" fill="none" stroke="#2b2540" stroke-width="4" stroke-linecap="round"/>'
    : `<g class="p-eyes"><circle cx="80" cy="104" r="${mood === 'shock' ? 7 : 5.5}" fill="#2b2540"/><circle cx="120" cy="104" r="${mood === 'shock' ? 7 : 5.5}" fill="#2b2540"/></g>`;
  return `<svg class="priya" width="${size}" height="${size * 1.05}" viewBox="0 0 200 210" aria-hidden="true">
  <ellipse cx="100" cy="204" rx="80" ry="6" fill="#2b2540" opacity="0.1"/>
  <g class="p-bob">
    <!-- hair bun and back hair -->
    <circle cx="100" cy="34" r="18" fill="#3b2a2a"/>
    <path d="M52 100 Q 48 40, 100 42 Q 152 40, 148 100 Q 150 130, 138 150 L 62 150 Q 50 130, 52 100 Z" fill="#3b2a2a"/>
    <!-- sweater -->
    <path d="M40 210 Q 40 160, 100 156 Q 160 160, 160 210 Z" fill="#ff8fa3" stroke="#2b2540" stroke-width="4"/>
    <circle cx="72" cy="186" r="6" fill="#2b2540"/><circle cx="96" cy="196" r="5" fill="#2b2540"/><circle cx="128" cy="182" r="6" fill="#2b2540"/><circle cx="142" cy="200" r="4" fill="#2b2540"/>
    <!-- neck and face -->
    <rect x="88" y="138" width="24" height="22" rx="8" fill="#e8b48f"/>
    <ellipse cx="100" cy="108" rx="44" ry="48" fill="#f5c9a4" stroke="#2b2540" stroke-width="4"/>
    <path d="M58 92 Q 70 58, 104 60 Q 132 60, 144 86 Q 120 74, 96 80 Q 74 84, 58 92 Z" fill="#3b2a2a"/>
    <ellipse cx="70" cy="122" rx="9" ry="6" fill="#ff9eb0" opacity="0.7"/><ellipse cx="130" cy="122" rx="9" ry="6" fill="#ff9eb0" opacity="0.7"/>
    ${brows[mood]}${eyes}${mouths[mood]}
    ${mood === 'shock' ? '<path class="p-sweat" d="M150 76 Q 158 90, 150 96 Q 142 90, 150 76 Z" fill="#7cc8ff" stroke="#2b2540" stroke-width="2.5"/>' : ''}
  </g>
  <!-- laptop -->
  <path d="M20 210 L 32 168 L 168 168 L 180 210 Z" fill="#c9d1e4" stroke="#2b2540" stroke-width="4" stroke-linejoin="round"/>
  <circle cx="100" cy="190" r="6" fill="#fff"/>
</svg>`;
}

if (typeof module !== 'undefined') module.exports = { mascot, priya };
