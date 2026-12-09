const PIECE_VALUES = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000
};

function evaluateBoardMaterial(chess) {
  const board = chess.board();
  let score = 0;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c];
      if (!cell) continue;
      const val = PIECE_VALUES[cell.type] || 0;
      const centerBonus = (r >= 2 && r <= 5 && c >= 2 && c <= 5) ? 15 : 0;
      score += cell.color === 'b' ? (val + centerBonus) : -(val + centerBonus);
    }
  }
  return score;
}

/**
 * Picks a tactical legal move for the black AI opponent using 1-ply lookahead + capture/check heuristics.
 */
export function chooseOpponentMove(chess) {
  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) return null;

  let bestScore = -Infinity;
  let bestMoves = [];

  for (const move of moves) {
    chess.move(move);
    let score = evaluateBoardMaterial(chess);

    if (chess.isCheckmate()) {
      score += 100000;
    } else if (chess.isCheck()) {
      score += 45;
    }

    if (move.captured) {
      score += (PIECE_VALUES[move.captured] || 0) * 0.25;
    }

    // Small randomness so games feel varied
    score += Math.random() * 8;
    chess.undo();

    if (score > bestScore) {
      bestScore = score;
      bestMoves = [move];
    } else if (Math.abs(score - bestScore) < 0.01) {
      bestMoves.push(move);
    }
  }

  return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}
