export function clampStat(value) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function getMoraleStatus(morale) {
  if (morale > 75) return 'Inspired';
  if (morale >= 30) return 'Stable';
  return 'Hesitant';
}

export function getLoyaltyStatus(loyalty) {
  if (loyalty >= 75) return 'Devoted';
  if (loyalty >= 30) return 'Obedient';
  return 'Rebellious';
}

const PIECE_TEMPLATES = {
  k: {
    title: 'King',
    archetypes: ['Sovereign Tactician'],
    names: ['Raja Aurelius'],
    baseMorale: 72,
    baseLoyalty: 95
  },
  q: {
    title: 'Queen',
    archetypes: ['Crimson Empress', 'Shadow Strategist'],
    names: ['Ratu Valeria'],
    baseMorale: 75,
    baseLoyalty: 68
  },
  r: {
    title: 'Rook',
    archetypes: ['Iron Bastion', 'Stoic Sentinel'],
    names: ['Bastion Kael', 'Benteng Doran'],
    baseMorale: 66,
    baseLoyalty: 72
  },
  b: {
    title: 'Bishop',
    archetypes: ['Oracle Zealot', 'Whispering Inquisitor'],
    names: ['Uskup Lyra', 'Orakel Vane'],
    baseMorale: 62,
    baseLoyalty: 64
  },
  n: {
    title: 'Knight',
    archetypes: ['Chivalrous Vanguard', 'Reckless Duelist'],
    names: ['Sir Gareth', 'Ksatria Nox'],
    baseMorale: 68,
    baseLoyalty: 66
  },
  p: {
    title: 'Pawn',
    archetypes: ['Nervous Conscript', 'Stubborn Vanguard', 'Frontline Survivor'],
    names: [
      'Pion Leo',
      'Pion Mira',
      'Pion Ren',
      'Pion Sora',
      'Pion Kai',
      'Pion Aria',
      'Pion Zane',
      'Pion Yuna'
    ],
    baseMorale: 54,
    baseLoyalty: 58
  }
};

/**
 * Creates initial psychological profiles for all 16 pieces of the given color ('w' or 'b'),
 * tracked by their current board square as moves happen.
 */
export function createInitialPieceTracker(chess, ownerColor = 'w') {
  const board = chess.board();
  const bySquare = new Map();
  const allPieces = [];
  const typeCounters = { k: 0, q: 0, r: 0, b: 0, n: 0, p: 0 };

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c];
      if (!cell || cell.color !== ownerColor) continue;

      const square = `${'abcdefgh'[c]}${8 - r}`;
      const idx = typeCounters[cell.type]++;
      const tpl = PIECE_TEMPLATES[cell.type];

      const profile = {
        key: `${ownerColor}_${cell.type}_${square}`,
        type: cell.type,
        color: cell.color,
        square,
        name: tpl.names[idx % tpl.names.length],
        archetype: tpl.archetypes[idx % tpl.archetypes.length],
        morale: tpl.baseMorale,
        loyalty: tpl.baseLoyalty,
        negotiationTurnsLeft: 0,
        negotiationDetail: null,
        captured: false
      };

      bySquare.set(square, profile);
      allPieces.push(profile);
    }
  }

  return { ownerColor, bySquare, allPieces };
}

/**
 * Updates square mapping after a legal chess.js move is executed.
 */
export function syncTrackerAfterMove(tracker, moveResult) {
  if (!moveResult) return;

  const movingPiece = tracker.bySquare.get(moveResult.from);
  if (movingPiece) {
    tracker.bySquare.delete(moveResult.from);
    movingPiece.square = moveResult.to;
    if (moveResult.promotion) {
      movingPiece.type = moveResult.promotion;
      movingPiece.archetype = 'Ascended Champion';
    }
    tracker.bySquare.set(moveResult.to, movingPiece);
  }

  // Handle castling rook movement
  if (moveResult.flags.includes('k')) {
    const rank = moveResult.color === 'w' ? '1' : '8';
    const rook = tracker.bySquare.get(`h${rank}`);
    if (rook) {
      tracker.bySquare.delete(`h${rank}`);
      rook.square = `f${rank}`;
      tracker.bySquare.set(`f${rank}`, rook);
    }
  } else if (moveResult.flags.includes('q')) {
    const rank = moveResult.color === 'w' ? '1' : '8';
    const rook = tracker.bySquare.get(`a${rank}`);
    if (rook) {
      tracker.bySquare.delete(`a${rank}`);
      rook.square = `d${rank}`;
      tracker.bySquare.set(`d${rank}`, rook);
    }
  }

  // Mark captured tracked piece if opponent captured it
  if (moveResult.captured && moveResult.color !== tracker.ownerColor) {
    const captured = tracker.bySquare.get(moveResult.to);
    if (captured) {
      captured.captured = true;
      tracker.bySquare.delete(moveResult.to);
    }
  }
}
