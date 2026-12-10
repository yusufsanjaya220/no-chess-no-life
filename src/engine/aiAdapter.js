import { clampStat } from './pieces.js';

const GEMINI_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    piece_reply: { type: 'STRING' },
    emotion_state: {
      type: 'STRING',
      enum: ['NORMAL', 'CONFIDENT', 'PANICKED', 'ANGRY', 'DEFIANT']
    },
    cut_in_intensity: {
      type: 'STRING',
      enum: ['LOW', 'MEDIUM', 'HIGH']
    },
    morale_delta: { type: 'INTEGER' },
    loyalty_delta: { type: 'INTEGER' },
    triggered_event: {
      type: 'STRING',
      enum: ['NONE', 'MISUNDERSTANDING', 'NEGOTIATION', 'BETRAYAL']
    },
    event_detail: { type: 'STRING' },
    move_execution: {
      type: 'STRING',
      enum: ['PROCEED', 'HESITATE_ALT_MOVE', 'MUTINY_SKIP']
    }
  },
  required: [
    'piece_reply',
    'emotion_state',
    'cut_in_intensity',
    'morale_delta',
    'loyalty_delta',
    'triggered_event',
    'event_detail',
    'move_execution'
  ]
};

function sanitizeAiPayload(raw, piece, { isDanger = false } = {}) {
  const validEmotions = ['NORMAL', 'CONFIDENT', 'PANICKED', 'ANGRY', 'DEFIANT'];
  const validIntensity = ['LOW', 'MEDIUM', 'HIGH'];
  const validEvents = ['NONE', 'MISUNDERSTANDING', 'NEGOTIATION', 'BETRAYAL'];
  const validExec = ['PROCEED', 'HESITATE_ALT_MOVE', 'MUTINY_SKIP'];

  const emotion_state = validEmotions.includes(raw?.emotion_state)
    ? raw.emotion_state
    : 'NORMAL';
  const cut_in_intensity = validIntensity.includes(raw?.cut_in_intensity)
    ? raw.cut_in_intensity
    : 'MEDIUM';
  const triggered_event = validEvents.includes(raw?.triggered_event)
    ? raw.triggered_event
    : 'NONE';
  let move_execution = validExec.includes(raw?.move_execution)
    ? raw.move_execution
    : 'PROCEED';

  // Allow refusal (MUTINY_SKIP) when loyalty & morale are critically low OR when a piece explicitly rebels against a dangerous/hostile order
  const canRebel =
    (piece.loyalty < 20 && piece.morale < 25) ||
    (triggered_event === 'BETRAYAL' && (isDanger || piece.loyalty < 55 || piece.morale < 50));

  if (move_execution === 'MUTINY_SKIP' && !canRebel) {
    move_execution = 'HESITATE_ALT_MOVE';
  }

  return {
    piece_reply: String(raw?.piece_reply || 'Perintah diterima, Komandan!').slice(0, 220),
    emotion_state,
    cut_in_intensity,
    morale_delta: Math.max(-25, Math.min(25, Number(raw?.morale_delta) || 0)),
    loyalty_delta: Math.max(-25, Math.min(25, Number(raw?.loyalty_delta) || 0)),
    triggered_event,
    event_detail: String(raw?.event_detail || ''),
    move_execution,
    defection: raw?.defection || 'NONE'
  };
}

/**
 * Local autonomous psychological simulator:
 * Each piece evaluates danger, prompt tone, clarity, and its own archetype before obeying.
 */
export function simulatePieceEvaluation({
  piece,
  intendedMove,
  promptText,
  quickTag,
  isCapture,
  isInCheck,
  isDestinationAttacked = false,
  legalMovesForPiece = []
}) {
  const text = (promptText || '').trim().toLowerCase();
  const tag = (quickTag || '').toUpperCase();

  const isEmptyPrompt = text.length === 0 && !tag;
  const isShortAmbiguous = text.length > 0 && text.length < 10 && !tag;

  const isHarsh =
    tag === 'GERTAK' ||
    tag === 'KORBAN' ||
    /\b(tumbal|korban|bodoh|paksa|cepat|diam|maju saja|mati|jangan banyak tanya)\b/.test(text);
  const isInspiring =
    tag === 'MOTIVASI' ||
    /\b(percaya|hebat|menang|lindungi|bersama|skakmat|bangkit|semangat|kamu bisa)\b/.test(text);
  const isTactical =
    tag === 'TAKTIK' ||
    /\b(posisi|kontrol|pusat|benteng|ancaman|serang|blok|jaga|aman|bantu)\b/.test(text);
  const isNegotiating =
    tag === 'NEGOSIASI' ||
    /\b(janji|kontrak|syarat|lindungi|imbalan|kesepakatan|aman)\b/.test(text);
  const isRecruiting =
    /\b(gabung|khianat|khianati|rekruit|pindah|ikut kami|belot|menyerah)\b/.test(text);

  let moraleDelta = 0;
  let loyaltyDelta = 0;
  let emotion = 'NORMAL';
  let intensity = 'MEDIUM';
  let event = 'NONE';
  let eventDetail = '';
  let moveExecution = 'PROCEED';
  let reply = '';

  const archetype = piece.archetype || '';
  const isHighValuePiece = piece.type === 'q' || piece.type === 'r' || piece.type === 'b' || piece.type === 'n';
  const isNervousType = piece.type === 'p' || archetype.includes('Nervous') || archetype.includes('Oracle');

  // 1. Critical Betrayal / Mutiny when morale & loyalty are broken
  if (piece.loyalty < 20 && piece.morale < 25) {
    const canSelfDefect = piece.type !== 'k';
    return sanitizeAiPayload(
      {
        piece_reply: canSelfDefect
          ? `"Cukup, Komandan! Aku muak dengan perintahmu—aku membelot ke pihak lawan sekarang!"`
          : `"Cukup, Komandan! Aku bukan boneka tanpa nyawa. Aku menolak melangkah ke ${intendedMove.to}!"`,
        emotion_state: 'DEFIANT',
        cut_in_intensity: 'HIGH',
        morale_delta: -8,
        loyalty_delta: -10,
        triggered_event: 'BETRAYAL',
        event_detail: canSelfDefect
          ? `PENGKHIANATAN! ${piece.name} membelot menjadi bidak musuh!`
          : `${piece.name} memberontak! Giliran ini terlewati tanpa langkah.`,
        move_execution: 'MUTINY_SKIP',
        defection: canSelfDefect ? 'SELF_TO_ENEMY' : 'NONE'
      },
      piece,
      { isDanger: true }
    );
  }

  // 2. Sending a piece into an attacked/dangerous square without persuasion or tactical reason
  if (isDestinationAttacked && !isCapture && !isNegotiating && !isInspiring) {
    if (isHarsh || (isHighValuePiece && !isTactical)) {
      return sanitizeAiPayload(
        {
          piece_reply: `"Kau gila?! Petak ${intendedMove.to} sedang diincar musuh! Aku tidak mau mati konyol di sana!"`,
          emotion_state: 'DEFIANT',
          cut_in_intensity: 'HIGH',
          morale_delta: -12,
          loyalty_delta: -14,
          triggered_event: 'BETRAYAL',
          event_detail: `${piece.name} menolak masuk ke petak berbahaya ${intendedMove.to} tanpa jaminan taktis.`,
          move_execution: 'MUTINY_SKIP'
        },
        piece,
        { isDanger: true }
      );
    }

    if (legalMovesForPiece.length > 1) {
      return sanitizeAiPayload(
        {
          piece_reply: `"Di ${intendedMove.to} ada bidak lawan yang mengintai! Terlalu berisiko—aku pilih langkah lain yang lebih aman!"`,
          emotion_state: 'PANICKED',
          cut_in_intensity: 'HIGH',
          morale_delta: -6,
          loyalty_delta: -5,
          triggered_event: 'MISUNDERSTANDING',
          event_detail: `${piece.name} ragu menghadapi ancaman di ${intendedMove.to} dan memilih petak alternatif.`,
          move_execution: 'HESITATE_ALT_MOVE'
        },
        piece,
        { isDanger: true }
      );
    }
  }

  // 3. Harsh / bullying command ("GERTAK" / "KORBAN") makes proud or nervous pieces push back
  if (isHarsh) {
    if (piece.type !== 'k' && (piece.loyalty < 42 || (isDestinationAttacked && piece.loyalty < 58))) {
      return sanitizeAiPayload(
        {
          piece_reply: `"Kau memperlakukan kami seperti sampah! Lebih baik aku bergabung dengan pihak lawan!"`,
          emotion_state: 'DEFIANT',
          cut_in_intensity: 'HIGH',
          morale_delta: -15,
          loyalty_delta: -20,
          triggered_event: 'BETRAYAL',
          event_detail: `PENGKHIANATAN! ${piece.name} membelot menjadi pasukan musuh!`,
          move_execution: 'MUTINY_SKIP',
          defection: 'SELF_TO_ENEMY'
        },
        piece,
        { isDanger: true }
      );
    }
    if (piece.type === 'q' || piece.type === 'r' || piece.loyalty < 62) {
      return sanitizeAiPayload(
        {
          piece_reply: `"Jangan pernah menggertakku seperti budak! Kalau nadamu begitu, silakan cari bidak lain!"`,
          emotion_state: 'ANGRY',
          cut_in_intensity: 'HIGH',
          morale_delta: -10,
          loyalty_delta: -14,
          triggered_event: 'BETRAYAL',
          event_detail: `${piece.name} tersinggung oleh perintah kasar dan menolak bergerak.`,
          move_execution: 'MUTINY_SKIP'
        },
        piece,
        { isDanger: true }
      );
    }

    emotion = 'ANGRY';
    intensity = 'HIGH';
    moraleDelta = -10;
    loyaltyDelta = -12;
    if (legalMovesForPiece.length > 1 && Math.random() < 0.55) {
      event = 'MISUNDERSTANDING';
      moveExecution = 'HESITATE_ALT_MOVE';
      eventDetail = `${piece.name} kesal digertak dan bergerak ke petak pilihannya sendiri.`;
      reply = `"Tch! Jangan paksa aku! Aku bergerak sesuai keinginanku sendiri, bukan ke ${intendedMove.to}!"`;
    } else {
      reply = `"Tch... Baik, aku maju ke ${intendedMove.to}, tapi jangan harap aku percaya padamu lagi!"`;
    }
    return sanitizeAiPayload(
      {
        piece_reply: reply,
        emotion_state: emotion,
        cut_in_intensity: intensity,
        morale_delta: moraleDelta,
        loyalty_delta: loyaltyDelta,
        triggered_event: event,
        event_detail: eventDetail,
        move_execution: moveExecution
      },
      piece
    );
  }

  // 4. Empty or overly vague prompt: pieces with low/moderate morale don't blindly obey silence!
  if ((isEmptyPrompt || isShortAmbiguous) && legalMovesForPiece.length > 1) {
    if (isNervousType || piece.morale < 62) {
      return sanitizeAiPayload(
        {
          piece_reply: isEmptyPrompt
            ? `"Kau tidak mengatakan apa-apa?! Bagaimana aku tahu maksudmu? Aku cari posisi aman saja!"`
            : `"Perintah '${promptText}' terlalu samar! Di tengah tekanan ini aku bergerak ke arah lain saja!"`,
          emotion_state: 'PANICKED',
          cut_in_intensity: 'MEDIUM',
          morale_delta: -6,
          loyalty_delta: -4,
          triggered_event: 'MISUNDERSTANDING',
          event_detail: `${piece.name} salah menafsirkan perintah yang terlalu singkat/kosong.`,
          move_execution: 'HESITATE_ALT_MOVE'
        },
        piece
      );
    }
  }

  // 5. Negotiation
  if (isNegotiating || isRecruiting) {
    const enemyDefects = isRecruiting || (isNegotiating && Math.random() < 0.4);
    event = enemyDefects ? 'BETRAYAL' : 'NEGOTIATION';
    moveExecution = 'PROCEED';
    emotion = 'CONFIDENT';
    intensity = 'HIGH';
    moraleDelta = 10;
    loyaltyDelta = 8;
    eventDetail = enemyDefects
      ? `PEMBELOTAN MUSUH! Salah satu bidak lawan tergoda negosiasimu dan bergabung ke pihakmu!`
      : `Kontrak perlindungan 2 giliran aktif untuk ${piece.name}.`;
    reply = enemyDefects
      ? `"Tawaranmu menggema sampai ke barisan lawan! Lihat—salah satu bidak mereka berkhianat dan memihak kita!"`
      : `"Kesepakatan diterima! Aku eksekusi ${intendedMove.san}, tapi pastikan aku terlindungi selama 2 giliran ke depan."`;

    return sanitizeAiPayload(
      {
        piece_reply: reply,
        emotion_state: emotion,
        cut_in_intensity: intensity,
        morale_delta: moraleDelta,
        loyalty_delta: loyaltyDelta,
        triggered_event: event,
        event_detail: eventDetail,
        move_execution: moveExecution,
        defection: enemyDefects ? 'ENEMY_TO_US' : 'NONE'
      },
      piece
    );
  } else if (isInspiring) {
    emotion = 'CONFIDENT';
    intensity = isCapture ? 'HIGH' : 'MEDIUM';
    moraleDelta = 12;
    loyaltyDelta = 7;
    reply = isCapture
      ? `"Dengan namamu, Komandan! Saksikan ${intendedMove.san} menghancurkan pertahanan mereka!"`
      : `"Kata-katamu membakar semangatku! ${intendedMove.san} — tidak ada keraguan lagi!"`;
  } else if (isTactical) {
    emotion = 'CONFIDENT';
    intensity = 'MEDIUM';
    moraleDelta = 7;
    loyaltyDelta = 5;
    reply = `"Analisis yang masuk akal. Mengamankan ${intendedMove.to} adalah langkah paling rasional di papan ini."`;
  } else {
    emotion = isInCheck ? 'PANICKED' : isCapture ? 'CONFIDENT' : 'NORMAL';
    intensity = isCapture || isInCheck ? 'MEDIUM' : 'LOW';
    moraleDelta = isCapture ? 6 : 2;
    loyaltyDelta = 2;
    reply = isInCheck
      ? `"Raja dalam bahaya! Aku segera merespons dengan ${intendedMove.san}!"`
      : `"Baik, ${intendedMove.to} terlihat cukup masuk akal. Aku bergerak sekarang."`;
  }

  return sanitizeAiPayload(
    {
      piece_reply: reply,
      emotion_state: emotion,
      cut_in_intensity: intensity,
      morale_delta: moraleDelta,
      loyalty_delta: loyaltyDelta,
      triggered_event: event,
      event_detail: eventDetail,
      move_execution: moveExecution
    },
    piece
  );
}

/**
 * Evaluates a player's prompt via Google Gemini API (Structured Outputs) if key is present,
 * otherwise uses the local autonomous simulator.
 */
export async function evaluateCommandWithAI({
  piece,
  intendedMove,
  promptText,
  quickTag,
  fen,
  isCapture,
  isInCheck,
  isDestinationAttacked = false,
  legalMovesForPiece,
  geminiApiKey
}) {
  const manualKey = (geminiApiKey || '').trim();

  // 1. Prefer secure backend endpoint (/api/evaluate) when no manual client key is overridden
  if (!manualKey) {
    try {
      const res = await fetch('/api/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          piece,
          intendedMove,
          promptText,
          quickTag,
          fen,
          isCapture,
          isInCheck,
          isDestinationAttacked
        })
      });

      if (res.ok) {
        const data = await res.json();
        if (data?.result) {
          return {
            source: 'gemini-server',
            result: sanitizeAiPayload(data.result, piece, { isDanger: isDestinationAttacked })
          };
        }
      }
    } catch {
      // Fallback to local simulator when offline or running plain vite dev without /api
    }

    return {
      source: 'local-sim',
      result: simulatePieceEvaluation({
        piece,
        intendedMove,
        promptText,
        quickTag,
        isCapture,
        isInCheck,
        isDestinationAttacked,
        legalMovesForPiece
      })
    };
  }

  const systemPrompt = `Kamu adalah AI engine untuk game catur psikologis "No Chess No Life" (gaya Persona + No Game No Life).
Setiap bidak punya kesadaran, harga diri, rasa takut, dan pikiran sendiri—TIDAK asal menuruti perintah!
Balas dalam Bahasa Indonesia yang dramatis (1-2 kalimat) sesuai kepribadian bidak.
Aturan psikologis:
- Morale (M): ${piece.morale}/100 (>75 Inspired, 30-75 Stable, <30 Hesitant)
- Loyalty (L): ${piece.loyalty}/100
- Jika petak tujuan sedang diserang lawan (is_destination_attacked=true) tanpa alasan taktis/motivasi/negosiasi, bidak bisa menolak (BETRAYAL + MUTINY_SKIP) atau ragu memilih langkah lain (MISUNDERSTANDING + HESITATE_ALT_MOVE).
- Jika perintah kasar/menggertak atau kosong/ambigu, bidak bisa tersinggung atau salah paham.`;

  const userContent = JSON.stringify({
    piece_name: piece.name,
    archetype: piece.archetype,
    morale: piece.morale,
    loyalty: piece.loyalty,
    intended_move_san: intendedMove.san,
    intended_to: intendedMove.to,
    is_capture: isCapture,
    is_destination_attacked: isDestinationAttacked,
    king_in_check: isInCheck,
    quick_tag: quickTag || null,
    player_prompt: promptText || '(tanpa kata-kata)',
    fen
  });

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(manualKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userContent }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            responseSchema: GEMINI_RESPONSE_SCHEMA,
            temperature: 0.85
          }
        })
      }
    );

    if (!res.ok) {
      throw new Error(`Gemini HTTP ${res.status}`);
    }

    const data = await res.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) throw new Error('Empty Gemini response');

    const parsed = JSON.parse(rawText);
    return {
      source: 'gemini-api',
      result: sanitizeAiPayload(parsed, piece, { isDanger: isDestinationAttacked })
    };
  } catch (err) {
    console.warn('[AI Adapter] Gemini fallback to local-sim:', err.message);
    return {
      source: 'local-sim-fallback',
      result: simulatePieceEvaluation({
        piece,
        intendedMove,
        promptText,
        quickTag,
        isCapture,
        isInCheck,
        isDestinationAttacked,
        legalMovesForPiece
      })
    };
  }
}

/**
 * Resolves the final legal chess.js move based on AI move_execution.
 * Strictly guarantees only legal chess.js moves are ever returned.
 */
export function resolveFinalMove(chess, intendedMove, aiResult) {
  if (aiResult.move_execution === 'MUTINY_SKIP') {
    return null;
  }

  const legalMoves = chess.moves({ square: intendedMove.from, verbose: true });
  if (legalMoves.length === 0) return null;

  if (aiResult.move_execution === 'HESITATE_ALT_MOVE' && legalMoves.length > 1) {
    const alternatives = legalMoves.filter((m) => m.to !== intendedMove.to);
    if (alternatives.length > 0) {
      return alternatives[Math.floor(Math.random() * alternatives.length)];
    }
  }

  return (
    legalMoves.find((m) => m.to === intendedMove.to && (!intendedMove.promotion || m.promotion === intendedMove.promotion)) ||
    legalMoves[0]
  );
}

export function applyStatDeltas(piece, aiResult) {
  piece.morale = clampStat(piece.morale + (aiResult.morale_delta || 0));
  piece.loyalty = clampStat(piece.loyalty + (aiResult.loyalty_delta || 0));

  if (aiResult.triggered_event === 'NEGOTIATION') {
    piece.negotiationTurnsLeft = 2;
    piece.negotiationDetail = aiResult.event_detail || 'Kontrak perlindungan aktif';
  } else if (piece.negotiationTurnsLeft > 0) {
    piece.negotiationTurnsLeft = Math.max(0, piece.negotiationTurnsLeft - 1);
    if (piece.negotiationTurnsLeft === 0) {
      piece.negotiationDetail = null;
    }
  }
}

/**
 * Applies bidirectional piece defection (ours -> enemy or enemy -> ours)
 * while strictly preserving FIDE king safety and chess.js board validity.
 */
export function applyPieceDefection({ chess, tracker, myColor, mode, originSquare }) {
  if (!mode || mode === 'NONE') return null;
  const enemyColor = myColor === 'w' ? 'b' : 'w';

  if (mode === 'SELF_TO_ENEMY' && originSquare) {
    const cell = chess.get(originSquare);
    if (!cell || cell.color !== myColor || cell.type === 'k') return null;

    const prevFen = chess.fen();
    chess.remove(originSquare);
    chess.put({ type: cell.type, color: enemyColor }, originSquare);

    // Ensure opponent king isn't left in an impossible state (switching turn to enemy)
    const parts = chess.fen().split(' ');
    parts[1] = enemyColor;
    parts[3] = '-';
    try {
      chess.load(parts.join(' '));
      tracker?.bySquare?.delete(originSquare);
      return { type: 'SELF_TO_ENEMY', square: originSquare, pieceType: cell.type };
    } catch {
      chess.load(prevFen);
      return null;
    }
  }

  if (mode === 'ENEMY_TO_US') {
    const board = chess.board();
    const candidates = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const cell = board[r][c];
        if (!cell || cell.color !== enemyColor || cell.type === 'k') continue;
        const sq = `${'abcdefgh'[c]}${8 - r}`;
        // Prioritize pawns, knights, bishops near the middle ranks
        const priority = (cell.type === 'p' ? 3 : cell.type === 'n' || cell.type === 'b' ? 2 : 1);
        candidates.push({ sq, type: cell.type, priority });
      }
    }
    candidates.sort((a, b) => b.priority - a.priority);

    for (const cand of candidates) {
      const prevFen = chess.fen();
      chess.remove(cand.sq);
      chess.put({ type: cand.type, color: myColor }, cand.sq);

      // Verify board remains legal (enemy king is not illegally in check on enemy's turn)
      try {
        const testFen = chess.fen();
        chess.load(testFen);
        if (tracker?.bySquare) {
          tracker.bySquare.set(cand.sq, {
            key: `${myColor}_defector_${cand.type}_${cand.sq}_${Date.now()}`,
            type: cand.type,
            color: myColor,
            square: cand.sq,
            name: `Pembelot (${cand.type.toUpperCase()})`,
            archetype: 'Defector Ally',
            morale: 72,
            loyalty: 60,
            negotiationTurnsLeft: 0,
            negotiationDetail: null,
            captured: false
          });
        }
        return { type: 'ENEMY_TO_US', square: cand.sq, pieceType: cand.type };
      } catch {
        chess.load(prevFen);
      }
    }
  }

  return null;
}
