import { describe, it, expect } from 'vitest';
import { Chess } from 'chess.js';
import { createInitialPieceTracker, syncTrackerAfterMove, getMoraleStatus } from '../src/engine/pieces.js';
import { simulatePieceEvaluation, resolveFinalMove, applyStatDeltas, applyPieceDefection } from '../src/engine/aiAdapter.js';

describe('No Chess No Life Engine', () => {
  it('initializes 16 white pieces with psychological profiles', () => {
    const chess = new Chess();
    const tracker = createInitialPieceTracker(chess);
    expect(tracker.allPieces.length).toBe(16);
    expect(tracker.bySquare.get('e2')?.type).toBe('p');
    expect(tracker.bySquare.get('g1')?.type).toBe('n');
  });

  it('computes morale status thresholds accurately per PRD', () => {
    expect(getMoraleStatus(76)).toBe('Inspired');
    expect(getMoraleStatus(75)).toBe('Stable');
    expect(getMoraleStatus(30)).toBe('Stable');
    expect(getMoraleStatus(29)).toBe('Hesitant');
  });

  it('triggers BETRAYAL and MUTINY_SKIP only when L < 20 and M < 25', () => {
    const chess = new Chess();
    const intendedMove = chess.moves({ square: 'e2', verbose: true })[0];
    const rebelliousPiece = { name: 'Pion Leo', morale: 20, loyalty: 15 };

    const res = simulatePieceEvaluation({
      piece: rebelliousPiece,
      intendedMove,
      promptText: 'Maju!',
      quickTag: null,
      isCapture: false,
      isInCheck: false,
      legalMovesForPiece: chess.moves({ square: 'e2', verbose: true })
    });

    expect(res.triggered_event).toBe('BETRAYAL');
    expect(res.move_execution).toBe('MUTINY_SKIP');
    expect(resolveFinalMove(chess, intendedMove, res)).toBeNull();
  });

  it('never returns an illegal move on HESITATE_ALT_MOVE', () => {
    const chess = new Chess();
    const legalMoves = chess.moves({ square: 'g1', verbose: true });
    const intendedMove = legalMoves[0];

    const alt = resolveFinalMove(chess, intendedMove, { move_execution: 'HESITATE_ALT_MOVE' });
    expect(alt).not.toBeNull();
    expect(legalMoves.some((m) => m.san === alt.san)).toBe(true);
  });

  it('updates piece tracker squares and negotiation contracts', () => {
    const chess = new Chess();
    const tracker = createInitialPieceTracker(chess);
    const pawn = tracker.bySquare.get('e2');
    const move = chess.move('e4');
    syncTrackerAfterMove(tracker, move);

    expect(tracker.bySquare.get('e2')).toBeUndefined();
    expect(tracker.bySquare.get('e4')).toBe(pawn);

    applyStatDeltas(pawn, { morale_delta: 10, loyalty_delta: 5, triggered_event: 'NEGOTIATION', event_detail: 'Protect' });
    expect(pawn.negotiationTurnsLeft).toBe(2);
  });

  it('refuses or hesitates when sent into an attacked square without persuasion', () => {
    const chess = new Chess();
    const queenMove = { from: 'd1', to: 'h5', san: 'Qh5' };
    const queen = { type: 'q', name: 'Ratu Valeria', archetype: 'Crimson Empress', morale: 75, loyalty: 68 };

    const res = simulatePieceEvaluation({
      piece: queen,
      intendedMove: queenMove,
      promptText: 'maju ke sana',
      quickTag: null,
      isCapture: false,
      isInCheck: false,
      isDestinationAttacked: true,
      legalMovesForPiece: [queenMove, { from: 'd1', to: 'e2', san: 'Qe2' }]
    });

    expect(['HESITATE_ALT_MOVE', 'MUTINY_SKIP']).toContain(res.move_execution);
    expect(['MISUNDERSTANDING', 'BETRAYAL']).toContain(res.triggered_event);
  });

  it('nervous pawn misunderstands an empty prompt', () => {
    const chess = new Chess();
    const pawnMoves = chess.moves({ square: 'e2', verbose: true });
    const pawn = { type: 'p', name: 'Pion Leo', archetype: 'Nervous Conscript', morale: 54, loyalty: 58 };

    const res = simulatePieceEvaluation({
      piece: pawn,
      intendedMove: pawnMoves[0],
      promptText: '',
      quickTag: null,
      isCapture: false,
      isInCheck: false,
      isDestinationAttacked: false,
      legalMovesForPiece: pawnMoves
    });

    expect(res.triggered_event).toBe('MISUNDERSTANDING');
    expect(res.move_execution).toBe('HESITATE_ALT_MOVE');
  });

  it('allows bidirectional piece defection without ever defecting a King', () => {
    const chess = new Chess();
    const tracker = createInitialPieceTracker(chess, 'w');

    // Self piece defects to enemy
    const selfDefect = applyPieceDefection({
      chess,
      tracker,
      myColor: 'w',
      mode: 'SELF_TO_ENEMY',
      originSquare: 'e2'
    });
    expect(selfDefect?.type).toBe('SELF_TO_ENEMY');
    expect(chess.get('e2')?.color).toBe('b');

    // Enemy piece defects to us
    const enemyDefect = applyPieceDefection({
      chess,
      tracker,
      myColor: 'w',
      mode: 'ENEMY_TO_US',
      originSquare: 'e4'
    });
    expect(enemyDefect?.type).toBe('ENEMY_TO_US');
    expect(chess.get(enemyDefect.square)?.color).toBe('w');

    // King can never defect
    const kingDefect = applyPieceDefection({
      chess,
      tracker,
      myColor: 'w',
      mode: 'SELF_TO_ENEMY',
      originSquare: 'e1'
    });
    expect(kingDefect).toBeNull();
  });
});
