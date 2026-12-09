import './style.css';
import { Chess } from 'chess.js';
import {
  createInitialPieceTracker,
  syncTrackerAfterMove,
  getMoraleStatus
} from './engine/pieces.js';
import {
  evaluateCommandWithAI,
  resolveFinalMove,
  applyStatDeltas,
  applyPieceDefection
} from './engine/aiAdapter.js';
import { chooseOpponentMove } from './engine/opponentAi.js';
import {
  playerId,
  getCommanderName,
  setCommanderName,
  getCommanderAvatar,
  setCommanderAvatar,
  createMatchRecord,
  createOnlineRoom,
  fetchPublicWaitingRooms,
  joinOnlineRoom,
  syncMatchTurn,
  deleteMatchRecord,
  subscribeToLobby,
  subscribeToMatch,
  broadcastMatchTurn,
  fetchMatchSnapshot,
  isSupabaseConfigured
} from './lib/supabase.js';
import { COMMANDERS, getCommanderById, getChessPieceSvg, getPersonaPortraitSvg } from './ui/portraits.js';
import { audioHaptics } from './ui/audioHaptics.js';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

const state = {
  chess: new Chess(),
  tracker: null,
  mode: 'ai', // 'ai' | 'online'
  myColor: 'w',
  matchId: null,
  roomCode: null,
  matchStatus: 'active', // 'waiting' | 'active' | 'finished'
  hostName: 'Komandan Putih',
  hostAvatar: 'sora',
  guestName: 'Lawan',
  guestAvatar: 'shiro',
  turnCount: 0,
  selectedSquare: null,
  legalMoves: [],
  pendingMove: null,
  pendingPromoTarget: null,
  activeQuickTag: null,
  isBusy: false,
  turnLogs: [],
  unsubLobby: null,
  unsubMatch: null,
  pollTimer: null,
  settings: {
    autoContinue: true,
    sound: true,
    haptics: true,
    geminiApiKey: localStorage.getItem('ncnl_gemini_key') || ''
  }
};

// Views
const dashboardView = document.getElementById('dashboard-view');
const gameView = document.getElementById('game-view');

// Dashboard DOM
const commanderGrid = document.getElementById('commander-grid');
const dashCommanderInput = document.getElementById('dash-commander-name');
const dashRoomPublic = document.getElementById('dash-room-public');
const dashJoinCodeInput = document.getElementById('dash-join-code');
const dashErrorMsg = document.getElementById('dash-error-msg');
const lobbyRoomList = document.getElementById('lobby-room-list');
const dashRealtimeBadge = document.getElementById('dash-realtime-badge');

// Game DOM
const gameMyAvatar = document.getElementById('game-my-avatar');
const boardEl = document.getElementById('chessboard');
const hudTurnLabel = document.getElementById('hud-turn-label');
const roomCodeBadge = document.getElementById('room-code-badge');
const supabaseBadge = document.getElementById('supabase-badge');
const waitingBanner = document.getElementById('waiting-opponent-banner');
const waitingRoomCodeEl = document.getElementById('waiting-room-code');
const playersMatchBar = document.getElementById('players-match-bar');
const hudPortrait = document.getElementById('hud-portrait');
const hudPieceName = document.getElementById('hud-piece-name');
const hudPieceStatus = document.getElementById('hud-piece-status');
const hudPieceArchetype = document.getElementById('hud-piece-archetype');
const hudStats = document.getElementById('hud-stats');
const hudMoraleVal = document.getElementById('hud-morale-val');
const hudLoyaltyVal = document.getElementById('hud-loyalty-val');
const movePreviewLabel = document.getElementById('move-preview-label');
const promptForm = document.getElementById('prompt-form');
const promptInput = document.getElementById('prompt-input');
const promptCounter = document.getElementById('prompt-counter');
const btnSend = document.getElementById('btn-send');

// Persona Overlay DOM
const personaOverlay = document.getElementById('persona-overlay');
const cutinStrip = document.getElementById('cutin-strip');
const cutinEventBadge = document.getElementById('cutin-event-badge');
const cutinPieceTitle = document.getElementById('cutin-piece-title');
const cutinEmotionLabel = document.getElementById('cutin-emotion-label');
const cutinPortrait = document.getElementById('cutin-portrait');
const dlgNameplate = document.getElementById('dlg-nameplate');
const dlgArchetype = document.getElementById('dlg-archetype');
const dlgMoraleDelta = document.getElementById('dlg-morale-delta');
const dlgLoyaltyDelta = document.getElementById('dlg-loyalty-delta');
const dlgText = document.getElementById('dlg-text');
const dlgEventDetail = document.getElementById('dlg-event-detail');
const dlgHint = document.getElementById('dlg-hint');
const dlgSource = document.getElementById('dlg-source');

// Modals & Logs
const promoModal = document.getElementById('promo-modal');
const settingsModal = document.getElementById('settings-modal');
const historyModal = document.getElementById('history-modal');
const turnLogList = document.getElementById('turn-log-list');
const desktopLogFeed = document.getElementById('desktop-log-feed');
const fxToast = document.getElementById('fx-toast');
const killSlashOverlay = document.getElementById('kill-slash-overlay');
const slashAttackerImg = document.getElementById('slash-attacker-img');
const slashAttackerLabel = document.getElementById('slash-attacker-label');
const slashVictimImg = document.getElementById('slash-victim-img');
const slashVictimLabel = document.getElementById('slash-victim-label');
const defectionOverlay = document.getElementById('defection-overlay');
const defectBadge = document.getElementById('defect-badge');
const defectCard = document.getElementById('defect-card');
const defectImg = document.getElementById('defect-img');
const defectSideBar = document.getElementById('defect-side-bar');
const defectDesc = document.getElementById('defect-desc');
const checkmateOverlay = document.getElementById('checkmate-overlay');
const cmBadge = document.getElementById('cm-badge');
const cmTitle = document.getElementById('cm-title');
const cmWinnerAvatar = document.getElementById('cm-winner-avatar');
const cmWinnerName = document.getElementById('cm-winner-name');
const cmSubtitle = document.getElementById('cm-subtitle');

function showDashError(msg) {
  if (!msg) {
    dashErrorMsg.classList.add('hidden');
    dashErrorMsg.textContent = '';
    return;
  }
  dashErrorMsg.textContent = msg;
  dashErrorMsg.classList.remove('hidden');
}

async function loadLobbyRooms() {
  if (!isSupabaseConfigured) {
    dashRealtimeBadge.textContent = 'Offline';
    lobbyRoomList.innerHTML =
      '<div class="p-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-500">Supabase belum dikonfigurasi. Gunakan mode Solo vs AI.</div>';
    return;
  }

  const rooms = await fetchPublicWaitingRooms();
  if (rooms.length === 0) {
    lobbyRoomList.innerHTML =
      '<div class="col-span-full p-4 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-400 text-center">Belum ada room publik yang menunggu. Klik <strong>+ Buat Room Online</strong> untuk memulai!</div>';
    return;
  }

  lobbyRoomList.innerHTML = rooms
    .map((r) => {
      const isOwn = r.host_player_id === playerId;
      const cmd = getCommanderById(r.host_avatar || 'sora');
      return `
      <div class="p-3 rounded-lg bg-[#070312] border border-fuchsia-500/30 flex items-center justify-between gap-2">
        <div class="flex items-center gap-2.5 min-w-0">
          <img src="${cmd.img}" alt="${cmd.name}" class="w-9 h-9 rounded-full object-cover border border-cyan-400 shrink-0" />
          <div class="min-w-0">
            <div class="text-xs font-black text-white truncate">${r.host_name || 'Komandan'}</div>
            <div class="text-[11px] font-mono text-fuchsia-400">Kode: ${r.room_code || '------'}</div>
          </div>
        </div>
        ${
          isOwn
            ? `<button
                type="button"
                data-delete-id="${r.id}"
                class="delete-lobby-btn shrink-0 px-3 py-1.5 rounded bg-rose-700 hover:bg-rose-600 text-white text-[11px] font-black uppercase"
              >
                Hapus
              </button>`
            : `<button
                type="button"
                data-join-id="${r.id}"
                class="join-lobby-btn shrink-0 px-3 py-1.5 rounded bg-gradient-to-r from-fuchsia-600 to-rose-600 hover:from-fuchsia-500 hover:to-rose-500 text-white text-[11px] font-black uppercase"
              >
                Lawan!
              </button>`
        }
      </div>`;
    })
    .join('');

  document.querySelectorAll('.join-lobby-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.joinId;
      if (id) handleJoinRoom({ matchId: id });
    });
  });

  document.querySelectorAll('.delete-lobby-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.deleteId;
      if (!id) return;
      btn.disabled = true;
      btn.textContent = '...';
      await deleteMatchRecord(id);
      await loadLobbyRooms();
    });
  });
}

function renderCommanderSelector() {
  if (!commanderGrid) return;
  const activeId = getCommanderAvatar();
  commanderGrid.innerHTML = COMMANDERS.map((c) => {
    const selected = c.id === activeId;
    return `
      <button
        type="button"
        data-cmd-id="${c.id}"
        class="cmd-card group relative rounded-xl overflow-hidden border-2 text-left transition active:scale-95 ${
          selected
            ? `${c.ring} ring-2 shadow-[0_0_18px_rgba(236,72,153,0.45)] bg-indigo-950/90`
            : 'border-indigo-900/80 hover:border-fuchsia-500/60 bg-[#070312]/90'
        }"
      >
        <div class="aspect-square w-full overflow-hidden relative">
          <img src="${c.img}" alt="${c.name}" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200" />
          <div class="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[#070312] via-[#070312]/70 to-transparent"></div>
          ${selected ? '<span class="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-cyan-400 text-indigo-950 text-[9px] font-black uppercase">Dipilih</span>' : ''}
        </div>
        <div class="px-2.5 py-2">
          <div class="text-xs font-black uppercase tracking-wide text-white">${c.name}</div>
          <div class="text-[10px] font-semibold text-fuchsia-300/85 truncate">${c.title}</div>
        </div>
      </button>
    `;
  }).join('');

  commanderGrid.querySelectorAll('.cmd-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      setCommanderAvatar(btn.dataset.cmdId);
      audioHaptics.playSelect();
      renderCommanderSelector();
    });
  });
}

async function showDashboard() {
  if (state.mode === 'online' && state.matchStatus === 'waiting' && state.matchId) {
    await deleteMatchRecord(state.matchId);
  }
  state.unsubMatch?.();
  state.unsubMatch = null;
  clearInterval(state.pollTimer);
  state.pollTimer = null;
  state.matchId = null;

  gameView.classList.add('hidden');
  dashboardView.classList.remove('hidden');
  showDashError('');

  dashCommanderInput.value = getCommanderName();
  renderCommanderSelector();
  await loadLobbyRooms();

  state.unsubLobby?.();
  state.unsubLobby = subscribeToLobby(() => {
    loadLobbyRooms();
  });
}

function enterGameView() {
  state.unsubLobby?.();
  state.unsubLobby = null;
  dashboardView.classList.add('hidden');
  gameView.classList.remove('hidden');
}

function resetGameState({ mode, myColor, matchId = null, roomCode = null, status = 'active', hostName, hostAvatar, guestName, guestAvatar }) {
  state.chess = new Chess();
  state.mode = mode;
  state.myColor = myColor;
  state.tracker = createInitialPieceTracker(state.chess, myColor);
  state.matchId = matchId;
  state.roomCode = roomCode;
  state.matchStatus = status;
  state.hostName = hostName || 'Komandan Putih';
  state.hostAvatar = hostAvatar || 'sora';
  state.guestName = guestName || (mode === 'ai' ? 'AI Taktis' : 'Menunggu...');
  state.guestAvatar = guestAvatar || 'shiro';
  state.turnCount = 0;
  state.selectedSquare = null;
  state.legalMoves = [];
  state.pendingMove = null;
  state.activeQuickTag = null;
  state.turnLogs = [];
  state.isBusy = false;

  promptInput.value = '';
  checkmateOverlay?.classList.add('hidden');
  updatePromptCounter();
  updateMovePreview();
  updatePieceHud(null);
  renderDesktopLogFeed();
  updateMatchMetaUi();
  renderBoard();
  updateTurnHud();
}

function updateMatchMetaUi() {
  if (state.mode === 'online' && state.roomCode) {
    roomCodeBadge.textContent = `ROOM ${state.roomCode}`;
    roomCodeBadge.classList.remove('hidden');
  } else {
    roomCodeBadge.classList.add('hidden');
  }

  if (state.mode === 'online' && state.matchStatus === 'waiting') {
    waitingRoomCodeEl.textContent = state.roomCode || '------';
    waitingBanner.classList.remove('hidden');
  } else {
    waitingBanner.classList.add('hidden');
  }

  if (gameMyAvatar) {
    const myCmd = getCommanderById(state.myColor === 'w' ? state.hostAvatar : state.guestAvatar);
    gameMyAvatar.src = myCmd.img;
    gameMyAvatar.alt = myCmd.name;
  }

  if (playersMatchBar) {
    const hostCmd = getCommanderById(state.hostAvatar);
    const guestCmd = getCommanderById(state.guestAvatar);
    playersMatchBar.innerHTML = `
      <span class="flex items-center gap-1.5 text-cyan-200 truncate">
        <img src="${hostCmd.img}" class="w-5 h-5 rounded-full object-cover border border-cyan-300" alt="" />
        ${state.hostName}
      </span>
      <span class="text-fuchsia-400 font-black shrink-0">VS</span>
      <span class="flex items-center gap-1.5 text-fuchsia-200 truncate">
        ${state.guestName}
        <img src="${guestCmd.img}" class="w-5 h-5 rounded-full object-cover border border-fuchsia-400" alt="" />
      </span>
    `;
  }
}

let fxToastTimer = null;

function showFxToast(text, variant = 'capture') {
  if (!fxToast) return;
  clearTimeout(fxToastTimer);
  fxToast.textContent = text;
  fxToast.className = `fixed top-16 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-lg border-2 border-white shadow-[0_0_24px_rgba(236,72,153,0.75)] text-xs font-black uppercase tracking-wider text-white pointer-events-none whitespace-nowrap anim-defection-toast ${
    variant === 'defection'
      ? 'bg-gradient-to-r from-amber-600 via-fuchsia-600 to-cyan-600'
      : 'bg-gradient-to-r from-rose-600 to-fuchsia-600'
  }`;
  fxToastTimer = setTimeout(() => {
    fxToast.classList.add('hidden');
  }, 2200);
}

const PIECE_IMG_BY_TYPE = {
  k: '/assets/pieces/king.jpg',
  q: '/assets/pieces/queen.jpg',
  r: '/assets/pieces/rook.jpg',
  b: '/assets/pieces/bishop.jpg',
  n: '/assets/pieces/knight.jpg',
  p: '/assets/pieces/pawn.jpg'
};

const SLASH_IMG_BY_TYPE = {
  q: '/assets/slash/queen.jpg'
};

function playKillSlashSequence({ attackerType = 'q', victimType = 'p' }) {
  return new Promise((resolve) => {
    if (!killSlashOverlay) {
      resolve();
      return;
    }

    slashAttackerImg.src = SLASH_IMG_BY_TYPE[attackerType] || PIECE_IMG_BY_TYPE[attackerType] || PIECE_IMG_BY_TYPE.p;
    slashVictimImg.src = SLASH_IMG_BY_TYPE[victimType] || PIECE_IMG_BY_TYPE[victimType] || PIECE_IMG_BY_TYPE.p;
    slashAttackerLabel.textContent = `${attackerType.toUpperCase()} SLASH!`;
    slashVictimLabel.textContent = `${victimType.toUpperCase()} ELIMINATED`;

    // Restart CSS animations cleanly
    killSlashOverlay.classList.remove('hidden');
    const animEls = killSlashOverlay.querySelectorAll('.anim-attacker-lunge, .anim-blade-slash, .anim-victim-shatter');
    animEls.forEach((el) => {
      el.style.animation = 'none';
      void el.offsetWidth;
      el.style.animation = '';
    });

    const close = () => {
      clearTimeout(timer);
      killSlashOverlay.removeEventListener('click', close);
      killSlashOverlay.classList.add('hidden');
      resolve();
    };

    killSlashOverlay.addEventListener('click', close);
    const timer = setTimeout(close, 1050);
  });
}

async function triggerCaptureFx(square, capturedType, attackerType = 'q') {
  audioHaptics.playCaptureHit();
  audioHaptics.vibrateCutIn();
  boardEl.classList.remove('anim-board-shake');
  void boardEl.offsetWidth;
  boardEl.classList.add('anim-board-shake');

  if (square) {
    const sqBtn = boardEl.querySelector(`[data-square="${square}"]`);
    if (sqBtn) {
      const burst = document.createElement('span');
      burst.className = 'absolute inset-0 rounded-full bg-rose-500/75 ring-4 ring-amber-300 pointer-events-none anim-capture-burst';
      sqBtn.appendChild(burst);
      setTimeout(() => burst.remove(), 500);
    }
  }

  await playKillSlashSequence({ attackerType, victimType: capturedType || 'p' });
  showFxToast(`⚔️ ELIMINATED! (${(capturedType || 'P').toUpperCase()} Tumbang)`, 'capture');
}

function playDefectionSequence({ type, square, pieceType = 'p' }) {
  return new Promise((resolve) => {
    if (!defectionOverlay) {
      resolve();
      return;
    }

    const isSelfBetrayal = type === 'SELF_TO_ENEMY';
    defectImg.src = SLASH_IMG_BY_TYPE[pieceType] || PIECE_IMG_BY_TYPE[pieceType] || PIECE_IMG_BY_TYPE.p;
    defectBadge.textContent = isSelfBetrayal ? 'PENGKHIANATAN!' : 'PEMBELOTAN MUSUH!';
    defectBadge.className = isSelfBetrayal
      ? 'mb-3 px-4 py-1 bg-rose-600 text-white text-xs font-black uppercase tracking-widest -skew-x-12 border-2 border-white shadow-lg'
      : 'mb-3 px-4 py-1 bg-cyan-400 text-indigo-950 text-xs font-black uppercase tracking-widest -skew-x-12 border-2 border-white shadow-lg';

    defectCard.className = `anim-defection-flip w-44 rounded-2xl border-4 overflow-hidden ${
      isSelfBetrayal
        ? 'border-rose-500 bg-zinc-950 shadow-[0_0_36px_rgba(244,63,94,0.85)]'
        : 'border-cyan-300 bg-indigo-950 shadow-[0_0_36px_rgba(34,211,238,0.85)]'
    }`;

    defectSideBar.className = isSelfBetrayal
      ? 'bg-gradient-to-r from-rose-600 to-fuchsia-600 px-2 py-1.5 text-xs font-black uppercase tracking-wider text-white'
      : 'bg-gradient-to-r from-cyan-500 to-amber-500 px-2 py-1.5 text-xs font-black uppercase tracking-wider text-indigo-950';
    defectSideBar.textContent = isSelfBetrayal ? 'BERPINDAH KE MUSUH' : 'BERGABUNG DENGANMU';

    defectDesc.textContent = isSelfBetrayal
      ? `Bidak di petak ${square || '?'} berkhianat dan menjadi pasukan lawan!`
      : `Bidak musuh di petak ${square || '?'} membelot ke pihakmu!`;

    defectionOverlay.classList.remove('hidden');
    const animEls = defectionOverlay.querySelectorAll('.anim-defection-flip, .anim-defection-wave');
    animEls.forEach((el) => {
      el.style.animation = 'none';
      void el.offsetWidth;
      el.style.animation = '';
    });

    const close = () => {
      clearTimeout(timer);
      defectionOverlay.removeEventListener('click', close);
      defectionOverlay.classList.add('hidden');
      resolve();
    };

    defectionOverlay.addEventListener('click', close);
    const timer = setTimeout(close, 1650);
  });
}

async function triggerDefectionFx(defection) {
  if (!defection) return;
  audioHaptics.playDefectionWarp();
  audioHaptics.vibrateDoubleAlert();
  await playDefectionSequence(defection);
  const msg =
    defection.type === 'SELF_TO_ENEMY'
      ? `⚡ PENGKHIANATAN! Bidak di ${defection.square} membelot ke musuh!`
      : `⚡ PEMBELOTAN! Bidak musuh di ${defection.square} bergabung denganmu!`;
  showFxToast(msg, 'defection');
}

function showCheckmateOverlay() {
  if (!checkmateOverlay || !state.chess.isCheckmate()) return;
  const winnerColor = state.chess.turn() === 'w' ? 'b' : 'w';
  const isVictory = winnerColor === state.myColor;
  const winnerName = winnerColor === 'w' ? state.hostName : state.guestName;
  const winnerAvatar = getCommanderById(winnerColor === 'w' ? state.hostAvatar : state.guestAvatar);

  cmBadge.textContent = isVictory ? 'VICTORY' : 'DEFEAT';
  cmBadge.className = isVictory
    ? 'inline-block px-3 py-1 bg-amber-400 text-indigo-950 text-xs font-black uppercase tracking-widest -skew-x-12'
    : 'inline-block px-3 py-1 bg-rose-600 text-white text-xs font-black uppercase tracking-widest -skew-x-12';
  cmTitle.textContent = 'CHECKMATE!';
  cmWinnerAvatar.src = winnerAvatar.img;
  cmWinnerName.textContent = `${winnerName} Menang!`;
  cmSubtitle.textContent = isVictory
    ? 'Raja lawan tumbang! Kemenangan mutlak di papan Disboard!'
    : 'Rajamu tumbang di papan! Atur ulang moral pasukanmu dan balas dendam!';

  audioHaptics.playCheckmateFanfare(isVictory);
  audioHaptics.vibrateDoubleAlert();
  checkmateOverlay.classList.remove('hidden');
}

async function applyOpponentTurnData({ turnNumber, fenAfter, actorName, executedMove, playerPrompt, quickTag, pieceReply, triggeredEvent, attackerType, capturedType }) {
  if (!fenAfter || turnNumber <= state.turnCount) return;

  const prevCount = state.chess.board().flat().filter(Boolean).length;
  state.chess.load(fenAfter);
  const nextCount = state.chess.board().flat().filter(Boolean).length;
  state.turnCount = turnNumber;

  for (const [sq, piece] of state.tracker.bySquare.entries()) {
    const boardPiece = state.chess.get(sq);
    if (!boardPiece || boardPiece.color !== state.myColor) {
      piece.captured = true;
      state.tracker.bySquare.delete(sq);
    }
  }

  audioHaptics.playMove(nextCount < prevCount);
  if (state.chess.inCheck()) {
    audioHaptics.vibrateDoubleAlert();
  }

  const oppLabel = actorName || (state.myColor === 'w' ? state.guestName : state.hostName);
  state.turnLogs.unshift({
    turn: turnNumber,
    actor: oppLabel,
    move: executedMove || 'Langkah Lawan',
    prompt: playerPrompt || quickTag || '-',
    reply: pieceReply || '',
    event: triggeredEvent || 'NONE'
  });

  renderDesktopLogFeed();
  renderBoard();
  updateTurnHud();

  if (nextCount < prevCount) {
    await triggerCaptureFx('', capturedType || 'p', attackerType || 'n');
  }
  if (executedMove && (executedMove.includes('MEMBELOT') || executedMove.includes('REKRUIT'))) {
    audioHaptics.playDefectionWarp();
    const isRecruit = executedMove.includes('REKRUIT');
    await playDefectionSequence({
      type: isRecruit ? 'SELF_TO_ENEMY' : 'ENEMY_TO_US',
      square: executedMove.match(/\(([a-h][1-8])\)/)?.[1] || '',
      pieceType: 'p'
    });
  }
  if (state.chess.isCheckmate()) {
    showCheckmateOverlay();
  }

  if (state.chess.isGameOver() && state.matchId) {
    state.matchStatus = 'finished';
    const deleted = await deleteMatchRecord(state.matchId);
    if (deleted) {
      state.matchId = null;
      supabaseBadge.textContent = 'DB Cleared';
    }
  }
}

function subscribeActiveOnlineMatch(matchId) {
  state.unsubMatch?.();
  clearInterval(state.pollTimer);

  state.unsubMatch = subscribeToMatch(matchId, {
    onMatchUpdate: async (updated) => {
      if (!updated) return;
      if (state.matchStatus === 'waiting' && updated.status === 'active') {
        state.matchStatus = 'active';
        state.guestName = updated.guest_name || 'Lawan Online';
        state.guestAvatar = updated.guest_avatar || 'shiro';
        audioHaptics.playSelect();
        updateMatchMetaUi();
        updateTurnHud();
      }
      if (updated.turn_count > state.turnCount && updated.current_fen) {
        await applyOpponentTurnData({
          turnNumber: updated.turn_count,
          fenAfter: updated.current_fen
        });
      }
    },
    onTurnInsert: async (turnRow) => {
      if (!turnRow || turnRow.player_id === playerId) return;
      await applyOpponentTurnData({
        turnNumber: turnRow.turn_number,
        fenAfter: turnRow.fen_after,
        executedMove: turnRow.executed_move,
        playerPrompt: turnRow.player_prompt,
        quickTag: turnRow.quick_tag,
        pieceReply: turnRow.piece_reply,
        triggeredEvent: turnRow.triggered_event
      });
    },
    onBroadcastTurn: async (payload) => {
      if (!payload || payload.playerId === playerId) return;
      await applyOpponentTurnData(payload);
    }
  });

  const syncOnce = async () => {
    if (state.mode !== 'online' || !state.matchId || state.matchStatus === 'finished') return;
    const waitingJoin = state.matchStatus === 'waiting';
    const waitingOpponentMove = state.chess.turn() !== state.myColor;
    if (!waitingJoin && !waitingOpponentMove) return;

    const snap = await fetchMatchSnapshot(state.matchId);
    if (!snap?.match) return;

    if (waitingJoin && snap.match.status === 'active') {
      state.matchStatus = 'active';
      state.guestName = snap.match.guest_name || 'Lawan Online';
      state.guestAvatar = snap.match.guest_avatar || 'shiro';
      audioHaptics.playSelect();
      updateMatchMetaUi();
      updateTurnHud();
    }

    if (snap.match.turn_count > state.turnCount && snap.match.current_fen) {
      const t = snap.latestTurn;
      await applyOpponentTurnData({
        turnNumber: snap.match.turn_count,
        fenAfter: snap.match.current_fen,
        executedMove: t?.executed_move,
        playerPrompt: t?.player_prompt,
        quickTag: t?.quick_tag,
        pieceReply: t?.piece_reply,
        triggeredEvent: t?.triggered_event
      });
    }
  };

  syncOnce();
  state.pollTimer = setInterval(syncOnce, 1800);
}

async function startSoloAiMatch() {
  enterGameView();
  const hostName = setCommanderName(dashCommanderInput.value);
  const hostAvatar = getCommanderAvatar();
  resetGameState({
    mode: 'ai',
    myColor: 'w',
    status: 'active',
    hostName,
    hostAvatar,
    guestName: 'AI Taktis',
    guestAvatar: hostAvatar === 'jibril' ? 'shiro' : 'jibril'
  });

  if (isSupabaseConfigured) {
    supabaseBadge.textContent = 'DB Sync...';
    const match = await createMatchRecord({
      fen: state.chess.fen(),
      playerColor: 'w',
      pieceStates: state.tracker.allPieces
    });
    if (match) {
      state.matchId = match.id;
      supabaseBadge.textContent = 'Supabase OK';
      supabaseBadge.className = 'text-[10px] md:text-xs px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800 font-mono';
    } else {
      supabaseBadge.textContent = 'Offline Mode';
    }
  } else {
    supabaseBadge.textContent = 'Local Only';
  }
}

async function handleCreateOnlineRoom() {
  showDashError('');
  const hostName = setCommanderName(dashCommanderInput.value);
  const hostAvatar = getCommanderAvatar();
  const isPublic = dashRoomPublic.checked;

  const tempChess = new Chess();
  const tracker = createInitialPieceTracker(tempChess, 'w');
  const { match, error } = await createOnlineRoom({
    fen: tempChess.fen(),
    hostName,
    hostAvatar,
    isPublic,
    pieceStates: tracker.allPieces
  });

  if (error || !match) {
    showDashError(error || 'Gagal membuat room online.');
    return;
  }

  enterGameView();
  resetGameState({
    mode: 'online',
    myColor: 'w',
    matchId: match.id,
    roomCode: match.room_code,
    status: 'waiting',
    hostName,
    hostAvatar,
    guestName: 'Menunggu...'
  });
  supabaseBadge.textContent = 'Realtime OK';
  supabaseBadge.className = 'text-[10px] md:text-xs px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800 font-mono';
  subscribeActiveOnlineMatch(match.id);
}

async function handleJoinRoom({ roomCode, matchId }) {
  showDashError('');
  const guestName = setCommanderName(dashCommanderInput.value);
  const guestAvatar = getCommanderAvatar();
  const tempChess = new Chess();
  const tracker = createInitialPieceTracker(tempChess, 'b');

  const { match, error } = await joinOnlineRoom({
    roomCode,
    matchId,
    guestName,
    guestAvatar,
    pieceStates: tracker.allPieces
  });

  if (error || !match) {
    showDashError(error || 'Gagal bergabung ke room.');
    return;
  }

  enterGameView();
  resetGameState({
    mode: 'online',
    myColor: 'b',
    matchId: match.id,
    roomCode: match.room_code,
    status: 'active',
    hostName: match.host_name || 'Komandan Putih',
    hostAvatar: match.host_avatar || 'sora',
    guestName,
    guestAvatar
  });
  supabaseBadge.textContent = 'Realtime OK';
  supabaseBadge.className = 'text-[10px] md:text-xs px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800 font-mono';
  subscribeActiveOnlineMatch(match.id);
}

function getGameStatusString() {
  if (state.chess.isCheckmate()) {
    return state.chess.turn() === 'w' ? 'black_win' : 'white_win';
  }
  if (state.chess.isDraw() || state.chess.isStalemate() || state.chess.isThreefoldRepetition() || state.chess.isInsufficientMaterial()) {
    return 'draw';
  }
  return 'active';
}

function updateTurnHud() {
  if (state.mode === 'online' && state.matchStatus === 'waiting') {
    hudTurnLabel.textContent = 'Menunggu lawan bergabung di Lobby...';
    hudTurnLabel.className = 'text-[11px] font-bold text-amber-400 mt-0.5';
    return;
  }

  if (state.chess.isCheckmate()) {
    const winner = state.chess.turn() === 'w' ? 'Hitam Menang (Skakmat!)' : 'Putih Menang (Skakmat!)';
    hudTurnLabel.textContent = winner;
    hudTurnLabel.className = 'text-[11px] font-black text-rose-400 mt-0.5';
    return;
  }
  if (state.chess.isDraw()) {
    hudTurnLabel.textContent = 'Permainan Seri (Draw)';
    hudTurnLabel.className = 'text-[11px] font-black text-amber-400 mt-0.5';
    return;
  }

  const isMyTurn = state.chess.turn() === state.myColor;
  const colorLabel = state.myColor === 'w' ? 'Putih' : 'Hitam';

  if (isMyTurn) {
    hudTurnLabel.textContent = state.chess.inCheck()
      ? `SKAK! Giliran Anda (${colorLabel}) • Lindungi Raja!`
      : `Giliran Anda (${colorLabel}) • Ketuk bidak`;
    hudTurnLabel.className = state.chess.inCheck()
      ? 'text-[11px] font-black text-rose-400 mt-0.5 animate-pulse'
      : 'text-[11px] font-semibold text-emerald-400 mt-0.5';
  } else {
    hudTurnLabel.textContent = state.mode === 'online'
      ? 'Menunggu langkah lawan...'
      : 'Giliran AI berpikir...';
    hudTurnLabel.className = 'text-[11px] font-semibold text-sky-400 mt-0.5';
  }
}

function updatePieceHud(piece) {
  if (!piece) {
    hudPortrait.innerHTML = '<span class="text-zinc-500 text-xs font-bold">?</span>';
    hudPieceName.textContent = state.myColor === 'w' ? 'Pilih Bidak Putih' : 'Pilih Bidak Hitam';
    hudPieceStatus.classList.add('hidden');
    hudPieceArchetype.textContent = 'Tap-to-Select bidak lalu ketuk petak tujuan';
    hudStats.classList.add('hidden');
    return;
  }

  const status = getMoraleStatus(piece.morale);
  const emotion = piece.morale > 75 ? 'CONFIDENT' : piece.morale < 30 ? 'PANICKED' : 'NORMAL';
  hudPortrait.innerHTML = getPersonaPortraitSvg(piece.type, emotion);
  hudPieceName.textContent = piece.name;
  hudPieceArchetype.textContent = piece.negotiationTurnsLeft > 0
    ? `${piece.archetype} • Kontrak (${piece.negotiationTurnsLeft} giliran)`
    : piece.archetype;

  hudPieceStatus.textContent = status;
  hudPieceStatus.classList.remove('hidden', 'bg-amber-500/20', 'text-amber-300', 'bg-zinc-800', 'text-zinc-300', 'bg-sky-500/20', 'text-sky-300');
  if (status === 'Inspired') {
    hudPieceStatus.classList.add('bg-amber-500/20', 'text-amber-300');
  } else if (status === 'Hesitant') {
    hudPieceStatus.classList.add('bg-sky-500/20', 'text-sky-300');
  } else {
    hudPieceStatus.classList.add('bg-zinc-800', 'text-zinc-300');
  }

  hudMoraleVal.textContent = String(piece.morale);
  hudLoyaltyVal.textContent = String(piece.loyalty);
  hudStats.classList.remove('hidden');
}

function updateMovePreview() {
  if (!state.pendingMove) {
    movePreviewLabel.innerHTML = 'Langkah: <span class="text-zinc-500">Belum dipilih</span>';
    btnSend.disabled = true;
    return;
  }
  movePreviewLabel.innerHTML = `Langkah: <span class="text-rose-400 font-black">${state.pendingMove.from} → ${state.pendingMove.to} (${state.pendingMove.san})</span>`;
  btnSend.disabled = state.isBusy;
}

function updatePromptCounter() {
  promptCounter.textContent = `${promptInput.value.length}/200`;
}

function renderBoard() {
  const board = state.chess.board();
  const legalTargetMap = new Map(state.legalMoves.map((m) => [m.to, m]));
  const lastMove = state.chess.history({ verbose: true }).slice(-1)[0];
  const isFlipped = state.myColor === 'b';

  boardEl.innerHTML = '';

  const rowOrder = isFlipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const colOrder = isFlipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

  for (const r of rowOrder) {
    for (const c of colOrder) {
      const square = `${FILES[c]}${8 - r}`;
      const isLight = (r + c) % 2 === 0;
      const cell = board[r][c];
      const isSelected = state.selectedSquare === square;
      const legalTarget = legalTargetMap.get(square);
      const isPendingTarget = state.pendingMove?.to === square;
      const isLastMove = lastMove && (lastMove.from === square || lastMove.to === square);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.square = square;
      btn.setAttribute('aria-label', `Petak ${square}`);

      let bgClass = isLight ? 'bg-violet-100/95' : 'bg-[#2a1252]';
      if (isLastMove) bgClass = isLight ? 'bg-amber-200/90' : 'bg-amber-700/50';
      if (isSelected) bgClass = 'bg-fuchsia-500/80 ring-2 ring-inset ring-cyan-300';
      if (isPendingTarget) bgClass = 'bg-cyan-400/80 ring-2 ring-inset ring-white';

      btn.className = `relative w-full h-full flex items-center justify-center p-1 transition-colors ${bgClass} active:brightness-110`;

      if (cell) {
        const pieceWrap = document.createElement('div');
        pieceWrap.className = 'w-full h-full pointer-events-none';
        pieceWrap.innerHTML = getChessPieceSvg(cell.type, cell.color);
        btn.appendChild(pieceWrap);
      }

      if (legalTarget && !isPendingTarget) {
        const marker = document.createElement('span');
        marker.className = legalTarget.captured
          ? 'absolute inset-1 rounded-full border-[3px] border-rose-500 pointer-events-none'
          : 'w-3 h-3 rounded-full bg-rose-600/85 ring-2 ring-white/70 pointer-events-none';
        btn.appendChild(marker);
      }

      btn.addEventListener('click', () => handleSquareTap(square));
      boardEl.appendChild(btn);
    }
  }
}

function handleSquareTap(square) {
  if (
    state.isBusy ||
    state.matchStatus !== 'active' ||
    state.chess.isGameOver() ||
    state.chess.turn() !== state.myColor
  ) {
    return;
  }

  const pieceAtSquare = state.chess.get(square);

  const matchingMoves = state.legalMoves.filter((m) => m.to === square);
  if (state.selectedSquare && matchingMoves.length > 0) {
    if (matchingMoves.some((m) => m.promotion)) {
      state.pendingPromoTarget = square;
      promoModal.classList.remove('hidden');
      return;
    }
    selectPendingMove(matchingMoves[0]);
    return;
  }

  if (pieceAtSquare && pieceAtSquare.color === state.myColor) {
    state.selectedSquare = square;
    state.legalMoves = state.chess.moves({ square, verbose: true });
    state.pendingMove = null;
    audioHaptics.vibrateSelect();
    audioHaptics.playSelect();

    const profile = state.tracker.bySquare.get(square);
    updatePieceHud(profile);
    updateMovePreview();
    renderBoard();
    return;
  }

  state.selectedSquare = null;
  state.legalMoves = [];
  state.pendingMove = null;
  updateMovePreview();
  updatePieceHud(null);
  renderBoard();
}

function selectPendingMove(move) {
  state.pendingMove = move;
  audioHaptics.vibrateSelect();
  audioHaptics.playSelect();
  updateMovePreview();
  renderBoard();
}

function applyCutInTheme(piece, aiResult) {
  cutinStrip.className =
    'persona-cutin-strip relative h-32 w-full flex items-center justify-between px-4 border-y-4 border-white shadow-2xl';

  if (aiResult.triggered_event === 'BETRAYAL' || aiResult.emotion_state === 'ANGRY' || aiResult.emotion_state === 'DEFIANT') {
    cutinStrip.classList.add('bg-gradient-to-r', 'from-rose-950', 'via-red-700', 'to-rose-500');
  } else if (aiResult.emotion_state === 'PANICKED' || piece.morale < 30) {
    cutinStrip.classList.add('bg-gradient-to-r', 'from-slate-950', 'via-sky-900', 'to-cyan-600');
  } else if (aiResult.emotion_state === 'CONFIDENT' || piece.morale > 75) {
    cutinStrip.classList.add('bg-gradient-to-r', 'from-amber-950', 'via-amber-600', 'to-yellow-400');
  } else {
    cutinStrip.classList.add('bg-gradient-to-r', 'from-zinc-950', 'via-zinc-800', 'to-rose-700');
  }
}

function playPersonaDialogueSequence({ piece, aiResult, source }) {
  return new Promise((resolve) => {
    applyCutInTheme(piece, aiResult);

    cutinEventBadge.textContent =
      aiResult.triggered_event !== 'NONE' ? aiResult.triggered_event : 'TACTICAL ORDER';
    cutinPieceTitle.textContent = piece.name;
    cutinEmotionLabel.textContent = `${aiResult.emotion_state} • ${aiResult.cut_in_intensity}`;
    cutinPortrait.innerHTML = getPersonaPortraitSvg(piece.type, aiResult.emotion_state);

    dlgNameplate.textContent = piece.name;
    dlgArchetype.textContent = piece.archetype;

    const mSign = aiResult.morale_delta >= 0 ? '+' : '';
    const lSign = aiResult.loyalty_delta >= 0 ? '+' : '';
    dlgMoraleDelta.textContent = `M ${mSign}${aiResult.morale_delta}`;
    dlgLoyaltyDelta.textContent = `L ${lSign}${aiResult.loyalty_delta}`;

    if (aiResult.event_detail) {
      dlgEventDetail.textContent = aiResult.event_detail;
      dlgEventDetail.classList.remove('hidden');
    } else {
      dlgEventDetail.classList.add('hidden');
    }

    dlgSource.textContent = source;
    dlgText.textContent = '';
    personaOverlay.classList.remove('hidden');

    if (aiResult.triggered_event === 'BETRAYAL') {
      audioHaptics.vibrateDoubleAlert();
      audioHaptics.playBetrayalAlarm();
    } else {
      audioHaptics.vibrateCutIn();
      audioHaptics.playCutInSlash(aiResult.cut_in_intensity);
    }

    const fullText = aiResult.piece_reply;
    let charIdx = 0;
    let isTypingDone = false;
    let autoTimer = null;

    const finishTyping = () => {
      if (isTypingDone) return;
      isTypingDone = true;
      clearInterval(typeInterval);
      dlgText.textContent = fullText;
      dlgHint.textContent = state.settings.autoContinue
        ? 'Auto-Continue aktif (1.5 dtk) • Ketuk untuk langsung jalan'
        : 'Ketuk layar untuk eksekusi langkah';

      if (state.settings.autoContinue) {
        autoTimer = setTimeout(closeSequence, 1500);
      }
    };

    const closeSequence = () => {
      clearInterval(typeInterval);
      clearTimeout(autoTimer);
      personaOverlay.removeEventListener('click', onOverlayTap);
      personaOverlay.classList.add('hidden');
      resolve();
    };

    const onOverlayTap = () => {
      if (!isTypingDone) {
        finishTyping();
      } else {
        closeSequence();
      }
    };

    personaOverlay.addEventListener('click', onOverlayTap);

    const typeInterval = setInterval(() => {
      if (charIdx < fullText.length) {
        dlgText.textContent += fullText[charIdx];
        if (charIdx % 2 === 0) audioHaptics.playTypewriterTick();
        charIdx++;
      } else {
        finishTyping();
      }
    }, 25);
  });
}

async function handlePromptSubmit(e) {
  e.preventDefault();
  if (state.isBusy || !state.pendingMove || state.matchStatus !== 'active') return;

  const intendedMove = state.pendingMove;
  const piece = state.tracker.bySquare.get(intendedMove.from);
  if (!piece) return;

  state.isBusy = true;
  btnSend.disabled = true;

  const promptText = promptInput.value.trim().slice(0, 200);
  const quickTag = state.activeQuickTag;
  const legalMovesForPiece = state.chess.moves({ square: intendedMove.from, verbose: true });
  const enemyColor = state.myColor === 'w' ? 'b' : 'w';
  const isDestinationAttacked = state.chess.isAttacked(intendedMove.to, enemyColor);

  promptInput.blur();
  updateKeyboardState();

  const { result: aiResult, source } = await evaluateCommandWithAI({
    piece,
    intendedMove,
    promptText,
    quickTag,
    fen: state.chess.fen(),
    isCapture: Boolean(intendedMove.captured),
    isInCheck: state.chess.inCheck(),
    isDestinationAttacked,
    legalMovesForPiece,
    geminiApiKey: state.settings.geminiApiKey
  });

  await playPersonaDialogueSequence({ piece, aiResult, source });

  applyStatDeltas(piece, aiResult);

  const finalMoveObj = resolveFinalMove(state.chess, intendedMove, aiResult);
  let executedSan = null;
  let capturedSquare = null;
  let capturedType = null;
  let attackerType = piece.type;
  let defectionResult = null;

  if (aiResult.defection === 'SELF_TO_ENEMY') {
    defectionResult = applyPieceDefection({
      chess: state.chess,
      tracker: state.tracker,
      myColor: state.myColor,
      mode: 'SELF_TO_ENEMY',
      originSquare: intendedMove.from
    });
    if (defectionResult) {
      executedSan = `MEMBELOT (${intendedMove.from})`;
    }
  }

  if (!defectionResult) {
    if (finalMoveObj) {
      const moveRes = state.chess.move(finalMoveObj);
      if (moveRes) {
        executedSan = moveRes.san;
        syncTrackerAfterMove(state.tracker, moveRes);
        audioHaptics.playMove(Boolean(moveRes.captured));
        if (moveRes.captured) {
          capturedSquare = moveRes.to;
          capturedType = moveRes.captured;
          attackerType = moveRes.piece;
          piece.morale = Math.min(100, piece.morale + 5);
        }
      }
    } else {
      const parts = state.chess.fen().split(' ');
      parts[1] = enemyColor;
      parts[3] = '-';
      state.chess.load(parts.join(' '));
    }

    if (aiResult.defection === 'ENEMY_TO_US' && !state.chess.isGameOver()) {
      defectionResult = applyPieceDefection({
        chess: state.chess,
        tracker: state.tracker,
        myColor: state.myColor,
        mode: 'ENEMY_TO_US',
        originSquare: intendedMove.to
      });
      if (defectionResult) {
        executedSan = `${executedSan || ''} + REKRUIT (${defectionResult.square})`.trim();
      }
    }
  }

  state.turnCount += 1;
  state.selectedSquare = null;
  state.legalMoves = [];
  state.pendingMove = null;
  state.activeQuickTag = null;
  promptInput.value = '';
  document.querySelectorAll('.quick-tag').forEach((b) => b.classList.remove('ring-2', 'ring-rose-500'));
  updatePromptCounter();
  updateMovePreview();
  updatePieceHud(piece);
  renderBoard();
  updateTurnHud();

  if (capturedSquare) {
    await triggerCaptureFx(capturedSquare, capturedType, attackerType);
  }
  if (defectionResult) {
    await triggerDefectionFx(defectionResult);
  }
  if (state.chess.isCheckmate()) {
    showCheckmateOverlay();
  }

  const statusAfterPlayer = getGameStatusString();
  const myLabel = state.myColor === 'w' ? state.hostName : state.guestName;
  state.turnLogs.unshift({
    turn: state.turnCount,
    actor: myLabel,
    move: executedSan || 'MUTINY (Dibatalkan)',
    prompt: promptText || quickTag || '-',
    reply: aiResult.piece_reply,
    event: aiResult.triggered_event
  });
  renderDesktopLogFeed();

  await syncMatchTurn({
    matchId: state.matchId,
    turnNumber: state.turnCount,
    actor: 'player',
    pieceKey: piece.key,
    intendedMove: intendedMove.san,
    executedMove: executedSan,
    playerPrompt: promptText,
    quickTag,
    aiResult,
    fenAfter: state.chess.fen(),
    pgn: state.chess.pgn(),
    status: statusAfterPlayer,
    updatedPiece: piece
  });

  if (state.mode === 'online') {
    await broadcastMatchTurn({
      playerId,
      turnNumber: state.turnCount,
      fenAfter: state.chess.fen(),
      actorName: myLabel,
      executedMove: executedSan || 'MUTINY',
      playerPrompt: promptText,
      quickTag,
      pieceReply: aiResult.piece_reply,
      triggeredEvent: aiResult.triggered_event,
      attackerType,
      capturedType
    });
  }

  if (state.chess.isGameOver() && state.matchId) {
    state.matchStatus = 'finished';
    const deleted = await deleteMatchRecord(state.matchId);
    if (deleted) {
      state.matchId = null;
      supabaseBadge.textContent = 'DB Cleared';
    }
  }

  // Solo AI Opponent Turn
  if (state.mode === 'ai' && !state.chess.isGameOver() && state.chess.turn() === 'b') {
    await new Promise((r) => setTimeout(r, 420));
    const oppMove = chooseOpponentMove(state.chess);
    if (oppMove) {
      const oppRes = state.chess.move(oppMove);
      if (oppRes) {
        syncTrackerAfterMove(state.tracker, oppRes);
        audioHaptics.playMove(Boolean(oppRes.captured));
        if (state.chess.inCheck()) {
          audioHaptics.vibrateDoubleAlert();
        }

        renderBoard();
        if (oppRes.captured) {
          await triggerCaptureFx(oppRes.to, oppRes.captured, oppRes.piece);
        }
        if (state.chess.isCheckmate()) {
          showCheckmateOverlay();
        }

        state.turnCount += 1;
        state.turnLogs.unshift({
          turn: state.turnCount,
          actor: 'AI Lawan',
          move: oppRes.san,
          prompt: 'AI Tactical Move',
          reply: '',
          event: state.chess.inCheck() ? 'CHECK' : 'NONE'
        });
        renderDesktopLogFeed();

        await syncMatchTurn({
          matchId: state.matchId,
          turnNumber: state.turnCount,
          actor: 'ai_opponent',
          pieceKey: null,
          intendedMove: oppRes.san,
          executedMove: oppRes.san,
          playerPrompt: null,
          quickTag: null,
          aiResult: null,
          fenAfter: state.chess.fen(),
          pgn: state.chess.pgn(),
          status: getGameStatusString()
        });

        if (state.chess.isGameOver() && state.matchId) {
          state.matchStatus = 'finished';
          const deleted = await deleteMatchRecord(state.matchId);
          if (deleted) {
            state.matchId = null;
            supabaseBadge.textContent = 'DB Cleared';
          }
        }
      }
    }
  }

  renderBoard();
  updateTurnHud();
  state.isBusy = false;
  updateMovePreview();
}

function renderDesktopLogFeed() {
  if (!desktopLogFeed) return;
  if (state.turnLogs.length === 0) {
    desktopLogFeed.innerHTML =
      '<p class="text-zinc-500">Pilih bidak dan beri perintah. Hati-hati: tiap bidak punya pikiran sendiri dan bisa menolak perintah berbahaya atau kasar!</p>';
    return;
  }
  desktopLogFeed.innerHTML = state.turnLogs
    .slice(0, 12)
    .map(
      (t) => `
    <div class="p-2 rounded bg-zinc-950 border border-zinc-800">
      <div class="flex justify-between font-bold text-zinc-200">
        <span>#${t.turn} ${t.actor} — ${t.move}</span>
        <span class="text-rose-400">${t.event !== 'NONE' ? t.event : ''}</span>
      </div>
      <div class="text-zinc-400 mt-0.5">Prompt: ${t.prompt}</div>
      ${t.reply ? `<div class="text-amber-300/90 mt-0.5 italic">${t.reply}</div>` : ''}
    </div>`
    )
    .join('');
}

// Dashboard Event Listeners
dashCommanderInput.addEventListener('change', () => {
  dashCommanderInput.value = setCommanderName(dashCommanderInput.value);
});
document.getElementById('btn-create-online').addEventListener('click', handleCreateOnlineRoom);
document.getElementById('btn-play-ai').addEventListener('click', startSoloAiMatch);
document.getElementById('btn-refresh-lobby').addEventListener('click', loadLobbyRooms);
document.getElementById('join-code-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const code = dashJoinCodeInput.value.trim().toUpperCase();
  if (code.length < 4) {
    showDashError('Masukkan kode room yang valid.');
    return;
  }
  handleJoinRoom({ roomCode: code });
});

// Game Navigation & Room Copy
document.getElementById('btn-back-lobby').addEventListener('click', showDashboard);
document.getElementById('btn-copy-room').addEventListener('click', () => {
  if (state.roomCode && navigator.clipboard) {
    navigator.clipboard.writeText(state.roomCode);
    document.getElementById('btn-copy-room').textContent = 'Tersalin!';
    setTimeout(() => {
      document.getElementById('btn-copy-room').textContent = 'Salin';
    }, 1500);
  }
});
document.getElementById('btn-delete-room').addEventListener('click', async () => {
  if (state.matchId) {
    await deleteMatchRecord(state.matchId);
    state.matchId = null;
  }
  showDashboard();
});
roomCodeBadge.addEventListener('click', () => {
  if (state.roomCode && navigator.clipboard) {
    navigator.clipboard.writeText(state.roomCode);
  }
});

// Prompt & Quick Tags
promptForm.addEventListener('submit', handlePromptSubmit);
promptInput.addEventListener('input', updatePromptCounter);

document.querySelectorAll('.quick-tag').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tag = btn.dataset.tag;
    if (state.activeQuickTag === tag) {
      state.activeQuickTag = null;
      btn.classList.remove('ring-2', 'ring-rose-500');
    } else {
      state.activeQuickTag = tag;
      document.querySelectorAll('.quick-tag').forEach((b) => b.classList.remove('ring-2', 'ring-rose-500'));
      btn.classList.add('ring-2', 'ring-rose-500');
    }
    audioHaptics.playSelect();
  });
});

// Promotion Modal
document.querySelectorAll('.promo-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const promo = btn.dataset.promo;
    const targetMove = state.legalMoves.find(
      (m) => m.to === state.pendingPromoTarget && m.promotion === promo
    );
    promoModal.classList.add('hidden');
    state.pendingPromoTarget = null;
    if (targetMove) selectPendingMove(targetMove);
  });
});

// Settings Modal
document.getElementById('btn-settings').addEventListener('click', () => {
  document.getElementById('opt-autocontinue').checked = state.settings.autoContinue;
  document.getElementById('opt-sound').checked = state.settings.sound;
  document.getElementById('opt-haptics').checked = state.settings.haptics;
  document.getElementById('opt-gemini-key').value = state.settings.geminiApiKey;
  settingsModal.classList.remove('hidden');
});

document.getElementById('btn-close-settings').addEventListener('click', () => {
  state.settings.autoContinue = document.getElementById('opt-autocontinue').checked;
  state.settings.sound = document.getElementById('opt-sound').checked;
  state.settings.haptics = document.getElementById('opt-haptics').checked;
  audioHaptics.soundEnabled = state.settings.sound;
  audioHaptics.hapticsEnabled = state.settings.haptics;

  const key = document.getElementById('opt-gemini-key').value.trim();
  state.settings.geminiApiKey = key;
  localStorage.setItem('ncnl_gemini_key', key);
  settingsModal.classList.add('hidden');
});

document.getElementById('btn-new-match').addEventListener('click', () => {
  settingsModal.classList.add('hidden');
  showDashboard();
});

// History Modal
document.getElementById('btn-history').addEventListener('click', () => {
  historyModal.classList.remove('hidden');
  turnLogList.innerHTML = state.turnLogs.length
    ? state.turnLogs
        .map(
          (t) => `
      <div class="p-2 rounded bg-zinc-950 border border-zinc-800">
        <div class="flex justify-between font-bold text-zinc-200">
          <span>#${t.turn} ${t.actor} — ${t.move}</span>
          <span class="text-rose-400">${t.event !== 'NONE' ? t.event : ''}</span>
        </div>
        <div class="text-zinc-400 mt-0.5">Prompt: ${t.prompt}</div>
        ${t.reply ? `<div class="text-amber-300/90 mt-0.5 italic">${t.reply}</div>` : ''}
      </div>`
        )
        .join('')
    : '<p class="text-zinc-500">Belum ada langkah di pertandingan ini.</p>';
});

document.getElementById('btn-close-history').addEventListener('click', () => {
  historyModal.classList.add('hidden');
});
document.getElementById('btn-cm-lobby')?.addEventListener('click', () => {
  checkmateOverlay.classList.add('hidden');
  showDashboard();
});
document.getElementById('btn-cm-inspect')?.addEventListener('click', () => {
  checkmateOverlay.classList.add('hidden');
});

// Android Virtual Keyboard Adaptation (only on mobile/touch viewports when viewport shrinks)
function updateKeyboardState() {
  const isMobileViewport = window.innerWidth < 768;
  const vv = window.visualViewport;
  const shrunk = vv ? vv.height < window.innerHeight * 0.78 : false;
  document.body.classList.toggle('keyboard-open', isMobileViewport && shrunk);
}

promptInput.addEventListener('focus', updateKeyboardState);
promptInput.addEventListener('blur', () => setTimeout(updateKeyboardState, 120));
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', updateKeyboardState);
}

// Boot on Dashboard
showDashboard();
