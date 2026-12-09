import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

const PLAYER_ID_STORAGE_KEY = 'ncnl_player_id';
const COMMANDER_NAME_KEY = 'ncnl_commander_name';
const COMMANDER_AVATAR_KEY = 'ncnl_commander_avatar';

export function getOrCreatePlayerId() {
  let id = localStorage.getItem(PLAYER_ID_STORAGE_KEY);
  if (!id || id.length < 8) {
    id = typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `player-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(PLAYER_ID_STORAGE_KEY, id);
  }
  return id;
}

export function getCommanderName() {
  return localStorage.getItem(COMMANDER_NAME_KEY) || 'Komandan Sora';
}

export function setCommanderName(name) {
  const clean = (name || '').trim().slice(0, 24) || 'Komandan Sora';
  localStorage.setItem(COMMANDER_NAME_KEY, clean);
  return clean;
}

export function getCommanderAvatar() {
  return localStorage.getItem(COMMANDER_AVATAR_KEY) || 'sora';
}

export function setCommanderAvatar(avatarId) {
  const clean = ['sora', 'shiro', 'steph', 'jibril'].includes(avatarId) ? avatarId : 'sora';
  localStorage.setItem(COMMANDER_AVATAR_KEY, clean);
  return clean;
}

export const playerId = getOrCreatePlayerId();

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

export const supabase = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_KEY, {
      global: {
        headers: {
          'x-player-id': playerId
        }
      }
    })
  : null;

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

async function insertPieceStates(matchId, pieceStates = []) {
  if (!supabase || !matchId || pieceStates.length === 0) return;
  const rows = pieceStates.map((p) => ({
    match_id: matchId,
    player_id: playerId,
    piece_key: p.key,
    piece_type: p.type,
    piece_name: p.name,
    archetype: p.archetype,
    morale: p.morale,
    loyalty: p.loyalty,
    negotiation_turns_left: p.negotiationTurnsLeft || 0,
    negotiation_detail: p.negotiationDetail || null,
    is_captured: Boolean(p.captured)
  }));

  const { error } = await supabase.from('piece_states').insert(rows);
  if (error) {
    console.warn('[Supabase] piece_states insert failed:', error.message);
  }
}

export async function createMatchRecord({ fen, playerColor = 'w', pieceStates = [] }) {
  if (!supabase) return null;

  const { data: match, error } = await supabase
    .from('matches')
    .insert({
      player_id: playerId,
      host_player_id: playerId,
      host_name: getCommanderName(),
      host_avatar: getCommanderAvatar(),
      mode: 'ai',
      status: 'active',
      player_color: playerColor,
      current_fen: fen,
      turn_count: 0,
      pgn: '',
      is_public: false
    })
    .select()
    .single();

  if (error) {
    console.warn('[Supabase] createMatchRecord failed:', error.message);
    return null;
  }

  await insertPieceStates(match.id, pieceStates);
  return match;
}

export async function createOnlineRoom({ fen, hostName, hostAvatar, isPublic = true, pieceStates = [] }) {
  if (!supabase) return { error: 'Supabase belum dikonfigurasi' };

  const roomCode = generateRoomCode();
  const { data: match, error } = await supabase
    .from('matches')
    .insert({
      player_id: playerId,
      host_player_id: playerId,
      host_name: hostName || getCommanderName(),
      host_avatar: hostAvatar || getCommanderAvatar(),
      mode: 'online',
      room_code: roomCode,
      status: 'waiting',
      player_color: 'w',
      current_fen: fen,
      turn_count: 0,
      pgn: '',
      is_public: isPublic
    })
    .select()
    .single();

  if (error) {
    return { error: error.message };
  }

  await insertPieceStates(match.id, pieceStates);
  return { match };
}

export async function fetchPublicWaitingRooms() {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('matches')
    .select('id, room_code, host_name, host_avatar, host_player_id, status, created_at')
    .eq('mode', 'online')
    .eq('status', 'waiting')
    .eq('is_public', true)
    .order('created_at', { ascending: false })
    .limit(20);

  if (error) {
    console.warn('[Supabase] fetchPublicWaitingRooms failed:', error.message);
    return [];
  }
  return data || [];
}

export async function joinOnlineRoom({ roomCode, matchId, guestName, guestAvatar, pieceStates = [] }) {
  if (!supabase) return { error: 'Supabase belum dikonfigurasi' };

  let query = supabase
    .from('matches')
    .select('*')
    .eq('mode', 'online')
    .eq('status', 'waiting')
    .is('guest_player_id', null);

  if (roomCode) {
    query = query.eq('room_code', roomCode.trim().toUpperCase());
  } else if (matchId) {
    query = query.eq('id', matchId);
  }

  const { data: target, error: findErr } = await query.maybeSingle();
  if (findErr) return { error: findErr.message };
  if (!target) return { error: 'Room tidak ditemukan atau sudah penuh.' };
  if (target.host_player_id === playerId) {
    return { error: 'Anda adalah host di room ini.' };
  }

  const { data: updated, error: joinErr } = await supabase
    .from('matches')
    .update({
      guest_player_id: playerId,
      guest_name: guestName || getCommanderName(),
      guest_avatar: guestAvatar || getCommanderAvatar(),
      status: 'active'
    })
    .eq('id', target.id)
    .eq('status', 'waiting')
    .is('guest_player_id', null)
    .select()
    .single();

  if (joinErr || !updated) {
    return { error: joinErr?.message || 'Gagal bergabung ke room.' };
  }

  await insertPieceStates(updated.id, pieceStates);
  return { match: updated };
}

export async function syncMatchTurn({
  matchId,
  turnNumber,
  actor,
  pieceKey,
  intendedMove,
  executedMove,
  playerPrompt,
  quickTag,
  aiResult,
  fenAfter,
  pgn,
  status = 'active',
  updatedPiece
}) {
  if (!supabase || !matchId) return false;

  const { error: turnErr } = await supabase.from('match_turns').insert({
    match_id: matchId,
    player_id: playerId,
    turn_number: turnNumber,
    actor,
    piece_key: pieceKey || null,
    intended_move: intendedMove,
    executed_move: executedMove || null,
    player_prompt: playerPrompt ? playerPrompt.slice(0, 200) : null,
    quick_tag: quickTag || null,
    piece_reply: aiResult?.piece_reply || null,
    emotion_state: aiResult?.emotion_state || null,
    cut_in_intensity: aiResult?.cut_in_intensity || null,
    morale_delta: aiResult?.morale_delta ?? 0,
    loyalty_delta: aiResult?.loyalty_delta ?? 0,
    triggered_event: aiResult?.triggered_event || 'NONE',
    event_detail: aiResult?.event_detail || null,
    move_execution: aiResult?.move_execution || 'PROCEED',
    fen_after: fenAfter
  });

  if (turnErr) {
    console.warn('[Supabase] match_turns insert failed:', turnErr.message);
  }

  const { error: matchErr } = await supabase
    .from('matches')
    .update({
      current_fen: fenAfter,
      turn_count: turnNumber,
      pgn: pgn || '',
      status
    })
    .eq('id', matchId);

  if (matchErr) {
    console.warn('[Supabase] matches update failed:', matchErr.message);
  }

  if (updatedPiece) {
    const { error: pieceErr } = await supabase
      .from('piece_states')
      .update({
        morale: updatedPiece.morale,
        loyalty: updatedPiece.loyalty,
        negotiation_turns_left: updatedPiece.negotiationTurnsLeft || 0,
        negotiation_detail: updatedPiece.negotiationDetail || null,
        is_captured: Boolean(updatedPiece.captured)
      })
      .eq('match_id', matchId)
      .eq('piece_key', updatedPiece.key);

    if (pieceErr) {
      console.warn('[Supabase] piece_states update failed:', pieceErr.message);
    }
  }

  return !turnErr && !matchErr;
}

export async function deleteMatchRecord(matchId) {
  if (!supabase || !matchId) return false;

  const { error } = await supabase
    .from('matches')
    .delete()
    .eq('id', matchId);

  if (error) {
    console.warn('[Supabase] deleteMatchRecord failed:', error.message);
    return false;
  }
  return true;
}

export function subscribeToLobby(onUpdate) {
  if (!supabase) return () => {};
  const channel = supabase
    .channel('ncnl-lobby')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'matches' },
      () => onUpdate()
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

let activeMatchChannel = null;

export function subscribeToMatch(matchId, { onMatchUpdate, onTurnInsert, onBroadcastTurn }) {
  if (!supabase || !matchId) return () => {};

  const channel = supabase
    .channel(`ncnl-match-${matchId}`, {
      config: { broadcast: { self: false } }
    })
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'matches', filter: `id=eq.${matchId}` },
      (payload) => onMatchUpdate?.(payload.new)
    )
    .on(
      'postgres_changes',
      { event: 'DELETE', schema: 'public', table: 'matches', filter: `id=eq.${matchId}` },
      () => onMatchUpdate?.(null)
    )
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'match_turns', filter: `match_id=eq.${matchId}` },
      (payload) => onTurnInsert?.(payload.new)
    )
    .on('broadcast', { event: 'turn_sync' }, ({ payload }) => {
      onBroadcastTurn?.(payload);
    })
    .subscribe();

  activeMatchChannel = channel;

  return () => {
    if (activeMatchChannel === channel) activeMatchChannel = null;
    supabase.removeChannel(channel);
  };
}

export async function broadcastMatchTurn(payload) {
  if (!activeMatchChannel) return;
  try {
    await activeMatchChannel.send({
      type: 'broadcast',
      event: 'turn_sync',
      payload
    });
  } catch (err) {
    console.warn('[Realtime] broadcast failed:', err.message);
  }
}

export async function fetchMatchSnapshot(matchId) {
  if (!supabase || !matchId) return null;
  try {
    const { data: match, error } = await supabase
      .from('matches')
      .select('id, status, current_fen, turn_count, guest_name, guest_avatar')
      .eq('id', matchId)
      .maybeSingle();

    if (error || !match) return null;

    const { data: latestTurn } = await supabase
      .from('match_turns')
      .select('*')
      .eq('match_id', matchId)
      .order('turn_number', { ascending: false })
      .limit(1)
      .maybeSingle();

    return { match, latestTurn: latestTurn || null };
  } catch (err) {
    console.warn('[Supabase] fetchMatchSnapshot error:', err.message);
    return null;
  }
}
