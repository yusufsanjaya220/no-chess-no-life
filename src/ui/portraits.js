const PIECE_PATHS = {
  k: 'M22 7V3m-2 2h4M16 14l2-5 4 2 4-2 2 5H16zm-2 3h16l-1.5 14h-13L14 17zm-2 17h20v4H12v-4z',
  q: 'M12 12l4 7 6-10 6 10 4-7-2 15H14l-2-15zm2 19h16v4H14v-4zm-2 5h20v3H12v-3z',
  r: 'M13 8h4v4h3V8h4v4h3V8h4v7l-2 2v13l2 3v4H13v-4l2-3V17l-2-2V8z',
  b: 'M22 6a2.5 2.5 0 110 5 2.5 2.5 0 010-5zm-5 15c0-5 2.5-9 5-10.5 2.5 1.5 5 5.5 5 10.5l-1.5 8h-7L17 21zm-3 11h16v4H14v-4z',
  n: 'M15 34h16v4H13l2-4zm2-2l1-9-4-2 2-6 5-6 3-2 4 3-2 4 4 4-3 6-4-1 2 9H17z',
  p: 'M22 10a4.5 4.5 0 110 9 4.5 4.5 0 010-9zm-4 11h8l2.5 10h-13L18 21zm-4 12h16v4H14v-4z'
};

export function getChessPieceSvg(type, color) {
  const isWhite = color === 'w';
  const fill = isWhite ? '#f8fafc' : '#0f172a';
  const stroke = isWhite ? '#0f172a' : '#f43f5e';
  const accent = isWhite ? '#cbd5e1' : '#334155';

  return `
    <svg viewBox="0 0 44 44" class="w-full h-full drop-shadow-[0_2px_3px_rgba(0,0,0,0.55)]" aria-hidden="true">
      <path d="${PIECE_PATHS[type] || PIECE_PATHS.p}" fill="${fill}" stroke="${stroke}" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="22" cy="22" r="1.4" fill="${accent}" opacity="0.65"/>
    </svg>
  `;
}

const EMOTION_THEMES = {
  NORMAL: {
    bg: '#111827',
    slash: '#e11d48',
    eyeColor: '#f8fafc',
    aura: 'none'
  },
  CONFIDENT: {
    bg: '#422006',
    slash: '#facc15',
    eyeColor: '#fde047',
    aura: '#f59e0b'
  },
  PANICKED: {
    bg: '#0c1e38',
    slash: '#38bdf8',
    eyeColor: '#bae6fd',
    aura: '#0ea5e9'
  },
  ANGRY: {
    bg: '#450a0a',
    slash: '#ef4444',
    eyeColor: '#fca5a5',
    aura: '#dc2626'
  },
  DEFIANT: {
    bg: '#2e0219',
    slash: '#ff0055',
    eyeColor: '#ff2a6d',
    aura: '#e11d48'
  }
};

/**
 * Generates a high-contrast Persona-style character portrait SVG with 5 facial expressions & aura.
 */
export function getPersonaPortraitSvg(pieceType, emotionState = 'NORMAL') {
  const theme = EMOTION_THEMES[emotionState] || EMOTION_THEMES.NORMAL;

  let brows = '<path d="M27 37 L38 38 M50 38 L61 37" stroke="#09090b" stroke-width="3" stroke-linecap="round"/>';
  let eyes = `
    <ellipse cx="33" cy="43" rx="4" ry="3.2" fill="#09090b"/>
    <circle cx="34" cy="42.5" r="1.3" fill="${theme.eyeColor}"/>
    <ellipse cx="55" cy="43" rx="4" ry="3.2" fill="#09090b"/>
    <circle cx="56" cy="42.5" r="1.3" fill="${theme.eyeColor}"/>
  `;
  let mouth = '<path d="M38 58 Q44 60 50 58" fill="none" stroke="#09090b" stroke-width="2.6" stroke-linecap="round"/>';
  let fx = '';

  if (emotionState === 'CONFIDENT') {
    brows = '<path d="M26 36 L38 39 M50 39 L62 35" stroke="#09090b" stroke-width="3.2" stroke-linecap="round"/>';
    mouth = '<path d="M37 58 Q45 63 54 55" fill="none" stroke="#09090b" stroke-width="2.8" stroke-linecap="round"/>';
    fx = '<path d="M68 18 L72 24 L78 24 L73 28 L75 34 L70 30 L65 34 L67 28 L62 24 L68 24 Z" fill="#facc15"/>';
  } else if (emotionState === 'PANICKED') {
    brows = '<path d="M26 40 L37 35 M51 35 L62 40" stroke="#09090b" stroke-width="2.8" stroke-linecap="round"/>';
    eyes = `
      <circle cx="33" cy="44" r="5" fill="#ffffff" stroke="#09090b" stroke-width="2"/>
      <circle cx="33" cy="44" r="1.6" fill="#09090b"/>
      <circle cx="55" cy="44" r="5" fill="#ffffff" stroke="#09090b" stroke-width="2"/>
      <circle cx="55" cy="44" r="1.6" fill="#09090b"/>
    `;
    mouth = '<ellipse cx="44" cy="59" rx="4.5" ry="3.5" fill="#09090b"/>';
    fx = '<path d="M67 28 C71 34 71 39 67 41 C63 39 63 34 67 28 Z" fill="#38bdf8" stroke="#09090b" stroke-width="1.4"/>';
  } else if (emotionState === 'ANGRY' || emotionState === 'DEFIANT') {
    brows = '<path d="M26 35 L39 41 M49 41 L62 35" stroke="#09090b" stroke-width="3.6" stroke-linecap="round"/>';
    eyes = `
      <polygon points="28,41 38,43 36,46 29,45" fill="${theme.eyeColor}" stroke="#09090b" stroke-width="1.6"/>
      <polygon points="60,41 50,43 52,46 59,45" fill="${theme.eyeColor}" stroke="#09090b" stroke-width="1.6"/>
    `;
    mouth = emotionState === 'DEFIANT'
      ? '<path d="M35 58 L41 55 L47 59 L54 55" fill="none" stroke="#09090b" stroke-width="2.8" stroke-linecap="round"/>'
      : '<path d="M36 60 Q44 54 52 60" fill="none" stroke="#09090b" stroke-width="3" stroke-linecap="round"/>';
    fx = '<path d="M12 18 L24 26 L16 30 Z M76 16 L66 24 L73 29 Z" fill="#ff0055" opacity="0.9"/>';
  }

  // Crown/helmet silhouette based on pieceType
  const crownMap = {
    k: '<polygon points="24,25 31,10 38,19 44,8 50,19 57,10 64,25" fill="#facc15" stroke="#09090b" stroke-width="2.5"/>',
    q: '<polygon points="25,25 29,12 37,20 44,9 51,20 59,12 63,25" fill="#f43f5e" stroke="#09090b" stroke-width="2.5"/>',
    r: '<path d="M26 25 V14 H33 V19 H39 V14 H49 V19 H55 V14 H62 V25 Z" fill="#94a3b8" stroke="#09090b" stroke-width="2.5"/>',
    b: '<path d="M32 25 C34 12 44 8 44 8 C44 8 54 12 56 25 Z" fill="#a855f7" stroke="#09090b" stroke-width="2.5"/>',
    n: '<path d="M26 26 L34 11 L46 15 L58 10 L62 26 Z" fill="#38bdf8" stroke="#09090b" stroke-width="2.5"/>',
    p: '<path d="M29 25 C31 15 57 15 59 25 Z" fill="#e2e8f0" stroke="#09090b" stroke-width="2.5"/>'
  };

  return `
    <svg viewBox="0 0 88 88" class="w-full h-full" aria-hidden="true">
      <rect width="88" height="88" fill="${theme.bg}"/>
      <polygon points="0,88 32,0 52,0 18,88" fill="${theme.slash}" opacity="0.28"/>
      <polygon points="56,88 88,16 88,42 68,88" fill="${theme.slash}" opacity="0.45"/>
      <!-- Shoulders / Collar -->
      <path d="M16 88 L26 67 L44 74 L62 67 L72 88 Z" fill="#09090b" stroke="#ffffff" stroke-width="1.8"/>
      <path d="M36 70 L44 82 L52 70" fill="none" stroke="${theme.slash}" stroke-width="2.5"/>
      <!-- Face -->
      <path d="M26 26 H62 V49 C62 61 52 68 44 68 C36 68 26 61 26 49 Z" fill="#f8fafc" stroke="#09090b" stroke-width="2.8"/>
      ${crownMap[pieceType] || crownMap.p}
      ${brows}
      ${eyes}
      ${mouth}
      ${fx}
    </svg>
  `;
}
