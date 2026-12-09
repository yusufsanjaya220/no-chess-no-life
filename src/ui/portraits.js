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

const PIECE_GLYPH_MAP = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }
};

/**
 * Renders an anime character chess token for the 8x8 board,
 * with distinct White (ivory/cyan) vs Black (obsidian/magenta) frames and corner glyph.
 */
export function getChessPieceSvg(type, color) {
  const imgSrc = PIECE_IMAGE_MAP[type] || PIECE_IMAGE_MAP.p;
  const glyph = PIECE_GLYPH_MAP[color]?.[type] || '♙';
  const isWhite = color === 'w';

  const frameClass = isWhite
    ? 'border-2 border-cyan-200 shadow-[0_0_8px_rgba(34,211,238,0.65)] bg-indigo-950'
    : 'border-2 border-fuchsia-500 shadow-[0_0_8px_rgba(217,70,239,0.75)] bg-zinc-950';

  const tintClass = isWhite
    ? 'brightness-110 saturate-110'
    : 'brightness-75 contrast-125 hue-rotate-[325deg]';

  const badgeClass = isWhite
    ? 'bg-white text-indigo-950 border border-cyan-400'
    : 'bg-zinc-950 text-fuchsia-300 border border-fuchsia-500';

  return `
    <div class="relative w-full h-full flex items-center justify-center p-0.5 pointer-events-none">
      <div class="w-full h-full rounded-full overflow-hidden ${frameClass} relative">
        <img src="${imgSrc}" alt="" class="w-full h-full object-cover ${tintClass}" draggable="false" />
      </div>
      <span class="absolute -bottom-0.5 -right-0.5 w-4 h-4 sm:w-[18px] sm:h-[18px] rounded-full text-[10px] sm:text-[11px] leading-none font-black flex items-center justify-center shadow ${badgeClass}">
        ${glyph}
      </span>
    </div>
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
