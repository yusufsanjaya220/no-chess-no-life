export const COMMANDERS = [
  {
    id: 'sora',
    name: 'Sora',
    title: 'Blank Tactician',
    img: '/assets/commanders/sora.jpg',
    ring: 'ring-rose-500 border-rose-400'
  },
  {
    id: 'shiro',
    name: 'Shiro',
    title: 'Grandmaster Prodigy',
    img: '/assets/commanders/shiro.jpg',
    ring: 'ring-cyan-400 border-cyan-300'
  },
  {
    id: 'steph',
    name: 'Steph',
    title: 'Royal Strategist',
    img: '/assets/commanders/steph.jpg',
    ring: 'ring-pink-500 border-pink-400'
  },
  {
    id: 'jibril',
    name: 'Jibril',
    title: 'Flügel Sovereign',
    img: '/assets/commanders/jibril.jpg',
    ring: 'ring-fuchsia-500 border-fuchsia-400'
  }
];

export function getCommanderById(id) {
  return COMMANDERS.find((c) => c.id === id) || COMMANDERS[0];
}

const PIECE_IMAGE_MAP = {
  k: '/assets/pieces/king.jpg',
  q: '/assets/pieces/queen.jpg',
  r: '/assets/pieces/rook.jpg',
  b: '/assets/pieces/bishop.jpg',
  n: '/assets/pieces/knight.jpg',
  p: '/assets/pieces/pawn.jpg'
};

const PIECE_PATHS = {
  k: 'M22 7V3m-2 2h4M16 14l2-5 4 2 4-2 2 5H16zm-2 3h16l-1.5 14h-13L14 17zm-2 17h20v4H12v-4z',
  q: 'M12 12l4 7 6-10 6 10 4-7-2 15H14l-2-15zm2 19h16v4H14v-4zm-2 5h20v3H12v-3z',
  r: 'M13 8h4v4h3V8h4v4h3V8h4v7l-2 2v13l2 3v4H13v-4l2-3V17l-2-2V8z',
  b: 'M22 6a2.5 2.5 0 110 5 2.5 2.5 0 010-5zm-5 15c0-5 2.5-9 5-10.5 2.5 1.5 5 5.5 5 10.5l-1.5 8h-7L17 21zm-3 11h16v4H14v-4z',
  n: 'M15 34h16v4H13l2-4zm2-2l1-9-4-2 2-6 5-6 3-2 4 3-2 4 4 4-3 6-4-1 2 9H17z',
  p: 'M22 10a4.5 4.5 0 110 9 4.5 4.5 0 010-9zm-4 11h8l2.5 10h-13L18 21zm-4 12h16v4H14v-4z'
};

/**
 * Renders crisp classic chess pieces on the 8x8 board (NGNL ivory/cyan vs obsidian/fuchsia).
 * Anime character portraits appear in the Piece HUD and Persona Cut-In Dialogue.
 */
export function getChessPieceSvg(type, color) {
  const isWhite = color === 'w';
  const fill = isWhite ? '#f8fafc' : '#090916';
  const stroke = isWhite ? '#1e1b4b' : '#e879f9';
  const accent = isWhite ? '#22d3ee' : '#c026d3';

  return `
    <svg viewBox="0 0 44 44" class="w-full h-full drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)] pointer-events-none" aria-hidden="true">
      <path d="${PIECE_PATHS[type] || PIECE_PATHS.p}" fill="${fill}" stroke="${stroke}" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="22" cy="22" r="1.5" fill="${accent}" opacity="0.75"/>
    </svg>
  `;
}

/**
 * Renders the full anime portrait for the HUD & Persona Cut-In Overlay with emotion aura.
 */
export function getPersonaPortraitSvg(pieceType, emotionState = 'NORMAL') {
  const imgSrc = PIECE_IMAGE_MAP[pieceType] || PIECE_IMAGE_MAP.p;

  let filterStyle = '';
  let overlayHtml = '';

  if (emotionState === 'CONFIDENT') {
    filterStyle = 'brightness-110 saturate-125';
    overlayHtml = '<div class="absolute inset-0 bg-gradient-to-tr from-amber-500/20 via-transparent to-cyan-400/25 pointer-events-none"></div>';
  } else if (emotionState === 'PANICKED') {
    filterStyle = 'saturate-75 hue-rotate-[190deg] brightness-95';
    overlayHtml = '<div class="absolute inset-0 bg-sky-900/35 pointer-events-none"></div><span class="absolute top-1 right-1 text-xs drop-shadow">💦</span>';
  } else if (emotionState === 'ANGRY' || emotionState === 'DEFIANT') {
    filterStyle = 'contrast-125 saturate-150 hue-rotate-[-18deg]';
    overlayHtml = '<div class="absolute inset-0 bg-gradient-to-t from-rose-600/40 via-transparent to-fuchsia-600/25 pointer-events-none"></div><span class="absolute top-1 right-1 text-xs drop-shadow">⚡</span>';
  }

  return `
    <div class="relative w-full h-full overflow-hidden bg-indigo-950">
      <img src="${imgSrc}" alt="" class="w-full h-full object-cover ${filterStyle}" draggable="false" />
      ${overlayHtml}
    </div>
  `;
}
