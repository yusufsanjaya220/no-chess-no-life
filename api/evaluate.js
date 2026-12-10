const GEMINI_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    piece_reply: { type: 'STRING' },
    emotion_state: { type: 'STRING', enum: ['NORMAL', 'CONFIDENT', 'PANICKED', 'ANGRY', 'DEFIANT'] },
    cut_in_intensity: { type: 'STRING', enum: ['LOW', 'MEDIUM', 'HIGH'] },
    morale_delta: { type: 'INTEGER' },
    loyalty_delta: { type: 'INTEGER' },
    triggered_event: { type: 'STRING', enum: ['NONE', 'MISUNDERSTANDING', 'NEGOTIATION', 'BETRAYAL'] },
    event_detail: { type: 'STRING' },
    move_execution: { type: 'STRING', enum: ['PROCEED', 'HESITATE_ALT_MOVE', 'MUTINY_SKIP'] }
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

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = (process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return res.status(503).json({ error: 'GEMINI_API_KEY not configured on server' });
  }

  try {
    const {
      piece,
      intendedMove,
      promptText,
      quickTag,
      fen,
      isCapture,
      isInCheck,
      isDestinationAttacked
    } = req.body || {};

    if (!piece || !intendedMove) {
      return res.status(400).json({ error: 'Missing piece or intendedMove' });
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
      is_capture: Boolean(isCapture),
      is_destination_attacked: Boolean(isDestinationAttacked),
      king_in_check: Boolean(isInCheck),
      quick_tag: quickTag || null,
      player_prompt: promptText || '(tanpa kata-kata)',
      fen
    });

    const upstream = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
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

    if (!upstream.ok) {
      return res.status(upstream.status).json({ error: `Gemini HTTP ${upstream.status}` });
    }

    const data = await upstream.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      return res.status(502).json({ error: 'Empty Gemini response' });
    }

    return res.status(200).json({ result: JSON.parse(rawText) });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error' });
  }
}
