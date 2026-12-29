import './styles/main.css';
import gsap from 'gsap';
import { COLORS, COLOR_META, FUN_POLISH_NICKS, TRACK_LENGTH } from './engine/boardConfig.js';
import { secureRandomInt } from './engine/rng.js';
import { getActivePlayer, getValidMoves } from './engine/gameEngine.js';
import { GameSession } from './net/multiplayer.js';
import { BoardRenderer } from './ui/boardRenderer.js';
import { Dice3D } from './ui/dice3d.js';
import { sound } from './audio/soundEffects.js';
import {
  playStartDrawCeremony,
  spawnFloatingReaction,
  showToast,
  launchConfetti,
} from './ui/effects.js';

const $ = (id) => document.getElementById(id);

const els = {
  // Topbar
  brandBtn: $('brandBtn'),
  statusPill: $('statusPill'),
  statusDot: $('statusDot'),
  statusText: $('statusText'),
  topCopyLinkBtn: $('topCopyLinkBtn'),
  topRoomCodeLabel: $('topRoomCodeLabel'),
  fairnessBtn: $('fairnessBtn'),
  rulesBtn: $('rulesBtn'),
  soundBtn: $('soundBtn'),
  soundIcon: $('soundIcon'),
  leaveBtn: $('leaveBtn'),

  // Screens
  homeScreen: $('homeScreen'),
  lobbyScreen: $('lobbyScreen'),
  gameScreen: $('gameScreen'),

  // Home
  inviteBanner: $('inviteBanner'),
  inviteRoomCode: $('inviteRoomCode'),
  playerNameInput: $('playerNameInput'),
  randomNickBtn: $('randomNickBtn'),
  inviteActions: $('inviteActions'),
  joinInvitedBtn: $('joinInvitedBtn'),
  cancelInviteBtn: $('cancelInviteBtn'),
  defaultActions: $('defaultActions'),
  createRoomBtn: $('createRoomBtn'),
  joinCodeInput: $('joinCodeInput'),
  joinCodeBtn: $('joinCodeBtn'),
  localGameBtn: $('localGameBtn'),

  // Lobby
  lobbyShareCard: $('lobbyShareCard'),
  lobbyRoomCode: $('lobbyRoomCode'),
  copyLinkBtn: $('copyLinkBtn'),
  nativeShareBtn: $('nativeShareBtn'),
  shareUrlInput: $('shareUrlInput'),
  playerCountBadge: $('playerCountBadge'),
  hostAddActions: $('hostAddActions'),
  addLocalHumanBtn: $('addLocalHumanBtn'),
  addBotBtn: $('addBotBtn'),
  lobbyPlayersList: $('lobbyPlayersList'),
  lobbySpectatorsBar: $('lobbySpectatorsBar'),
  lobbySpectatorsNames: $('lobbySpectatorsNames'),
  hostSettingsTag: $('hostSettingsTag'),
  optSafeSquares: $('optSafeSquares'),
  optRandomizeStart: $('optRandomizeStart'),
  optThreeAttempts: $('optThreeAttempts'),
  optCharacters: $('optCharacters'),
  shuffleNowBtn: $('shuffleNowBtn'),
  startGameBtn: $('startGameBtn'),
  guestWaitMsg: $('guestWaitMsg'),

  // Game Toolbar
  view2dBtn: $('view2dBtn'),
  view3dBtn: $('view3dBtn'),
  rotateBoardBtn: $('rotateBoardBtn'),
  styleCharsBtn: $('styleCharsBtn'),
  styleClassicBtn: $('styleClassicBtn'),
  autoModeBtn: $('autoModeBtn'),

  // Game
  boardFrame: $('boardFrame'),
  boardMount: $('boardMount'),
  reactionsLayer: $('reactionsLayer'),
  dicePanel: $('dicePanel'),
  turnColorDot: $('turnColorDot'),
  turnLabel: $('turnLabel'),
  turnPlayerName: $('turnPlayerName'),
  turnAttemptsBadge: $('turnAttemptsBadge'),
  diceScene: $('diceScene'),
  diceCube: $('diceCube'),
  rollDiceBtn: $('rollDiceBtn'),
  dicePrompt: $('dicePrompt'),
  gameSafeModePill: $('gameSafeModePill'),
  gamePlayersList: $('gamePlayersList'),
  reactionsRow: $('reactionsRow'),

  // Overlays & Modals
  drawOverlay: $('drawOverlay'),
  drawSlots: $('drawSlots'),
  drawStarterBanner: $('drawStarterBanner'),
  victoryOverlay: $('victoryOverlay'),
  confettiCanvas: $('confettiCanvas'),
  victoryTitle: $('victoryTitle'),
  victorySub: $('victorySub'),
  podiumList: $('podiumList'),
  rematchBtn: $('rematchBtn'),
  backToLobbyBtn: $('backToLobbyBtn'),
  victoryGuestMsg: $('victoryGuestMsg'),
  fairnessModal: $('fairnessModal'),
  rngSummary: $('rngSummary'),
  rngBars: $('rngBars'),
  rulesModal: $('rulesModal'),
  toastContainer: $('toastContainer'),
};

// ==================== STATE & CONTROLLERS ====================
let currentScreen = 'home';
let invitedRoomCode = null;
let invitedBrokerIndex = 0;
let lastHandledSeq = -1;
let animChain = Promise.resolve();
let stopConfetti = null;
let lastTurnPlayerId = null;
let autoMoveTimer = null;

let autoMode = loadPref('chinczyk_automode', false);
let is3DView = loadPref('chinczyk_3d', false);
let pieceStyle = loadPrefStr('chinczyk_pieces', 'characters');

const board = new BoardRenderer(els.boardMount, {
  onPawnClick: (pawnIndex) => {
    clearAutoMoveTimer();
    session.movePawn(pawnIndex);
  },
});

const dice3d = new Dice3D(els.diceCube, els.diceScene);

const session = new GameSession({
  onStateChange: (state, event) => enqueueStateUpdate(state, event),
  onReaction: (reaction) => {
    if (currentScreen === 'game') {
      spawnFloatingReaction(els.reactionsLayer, reaction);
    }
  },
  onStatusChange: (status) => updateStatusBadge(status),
  onError: (msg) => showToast(els.toastContainer, msg, 'error'),
});

// ==================== PREFERENCES ====================
function loadPref(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v === '1';
  } catch {
    return fallback;
  }
}

function savePref(key, val) {
  try {
    localStorage.setItem(key, val ? '1' : '0');
  } catch {
    // ignore
  }
}

function loadPrefStr(key, fallback) {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

function savePrefStr(key, val) {
  try {
    localStorage.setItem(key, val);
  } catch {
    // ignore
  }
}

function syncToolbarUI() {
  els.view2dBtn.classList.toggle('active', !is3DView);
  els.view3dBtn.classList.toggle('active', is3DView);
  els.styleCharsBtn.classList.toggle('active', pieceStyle === 'characters');
  els.styleClassicBtn.classList.toggle('active', pieceStyle === 'classic');
  els.optCharacters.checked = pieceStyle === 'characters';
  els.autoModeBtn.classList.toggle('active', autoMode);
  els.autoModeBtn.setAttribute('aria-pressed', String(autoMode));
}

// ==================== INITIALIZATION ====================
function init() {
  const params = new URLSearchParams(window.location.search);
  const roomParam = params.get('room');
  const brokerParam = parseInt(params.get('b') || '0', 10);

  if (roomParam && roomParam.trim().length >= 4) {
    invitedRoomCode = roomParam.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    invitedBrokerIndex = Number.isNaN(brokerParam) ? 0 : brokerParam;
    els.inviteRoomCode.textContent = invitedRoomCode;
    els.inviteBanner.classList.remove('hidden');
    els.inviteActions.classList.remove('hidden');
    els.defaultActions.classList.add('hidden');
  }

  const initialName = session.myName || FUN_POLISH_NICKS[secureRandomInt(0, FUN_POLISH_NICKS.length - 1)];
  els.playerNameInput.value = initialName;
  els.soundIcon.textContent = sound.muted ? '🔇' : '🔊';

  if (typeof navigator !== 'undefined' && navigator.share) {
    els.nativeShareBtn.classList.remove('hidden');
  }

  board.setPieceStyle(pieceStyle);
  board.set3DMode(is3DView, false);
  syncToolbarUI();

  bindEvents();
}

// ==================== EVENT BINDINGS ====================
function bindEvents() {
  // Home
  els.randomNickBtn.addEventListener('click', () => {
    els.playerNameInput.value = FUN_POLISH_NICKS[secureRandomInt(0, FUN_POLISH_NICKS.length - 1)];
  });

  els.createRoomBtn.addEventListener('click', async () => {
    const name = getEnteredName();
    els.createRoomBtn.disabled = true;
    const ok = await session.createOnlineRoom(name);
    els.createRoomBtn.disabled = false;
    if (ok) {
      updateUrlRoom(session.roomCode, session.brokerIndex);
      showScreen('lobby');
      showToast(els.toastContainer, `Pokój ${session.roomCode} gotowy — wyślij link znajomym.`, 'success');
    }
  });

  els.joinCodeBtn.addEventListener('click', () => joinByCode(els.joinCodeInput.value, 0));
  els.joinCodeInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') joinByCode(els.joinCodeInput.value, 0);
  });

  els.joinInvitedBtn.addEventListener('click', () => {
    if (invitedRoomCode) joinByCode(invitedRoomCode, invitedBrokerIndex);
  });

  els.cancelInviteBtn.addEventListener('click', () => {
    invitedRoomCode = null;
    clearUrlRoom();
    els.inviteBanner.classList.add('hidden');
    els.inviteActions.classList.add('hidden');
    els.defaultActions.classList.remove('hidden');
  });

  els.localGameBtn.addEventListener('click', () => {
    clearUrlRoom();
    session.startLocalLobby(getEnteredName());
    showScreen('lobby');
  });

  // Topbar
  els.topCopyLinkBtn.addEventListener('click', copyInviteLink);
  els.copyLinkBtn.addEventListener('click', copyInviteLink);

  els.nativeShareBtn.addEventListener('click', async () => {
    const url = session.getShareUrl();
    if (!url || !navigator.share) return;
    try {
      await navigator.share({ title: 'Chińczyk', text: `Pokój ${session.roomCode}`, url });
    } catch {
      // cancelled
    }
  });

  els.soundBtn.addEventListener('click', () => {
    const muted = sound.toggleMute();
    els.soundIcon.textContent = muted ? '🔇' : '🔊';
  });

  els.fairnessBtn.addEventListener('click', () => {
    renderFairnessModal(session.state);
    openModal(els.fairnessModal);
  });

  els.rulesBtn.addEventListener('click', () => openModal(els.rulesModal));

  els.leaveBtn.addEventListener('click', () => {
    clearAutoMoveTimer();
    session.disconnect();
    clearUrlRoom();
    lastHandledSeq = -1;
    lastTurnPlayerId = null;
    hideVictoryOverlay();
    els.statusPill.classList.add('hidden');
    els.topCopyLinkBtn.classList.add('hidden');
    els.leaveBtn.classList.add('hidden');
    els.inviteBanner.classList.add('hidden');
    els.inviteActions.classList.add('hidden');
    els.defaultActions.classList.remove('hidden');
    showScreen('home');
  });

  // Modals
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = $(btn.dataset.closeModal);
      if (target) target.classList.add('hidden');
    });
  });

  [els.fairnessModal, els.rulesModal].forEach((modal) => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.add('hidden');
    });
  });

  // Lobby Controls
  els.addBotBtn.addEventListener('click', () => session.addBot());
  els.addLocalHumanBtn.addEventListener('click', () => session.addLocalHuman());

  els.optSafeSquares.addEventListener('change', () => {
    session.updateOptions({ safeSquares: els.optSafeSquares.checked });
  });
  els.optRandomizeStart.addEventListener('change', () => {
    session.updateOptions({ randomizeStart: els.optRandomizeStart.checked });
  });
  els.optThreeAttempts.addEventListener('change', () => {
    session.updateOptions({ threeAttemptsFromBase: els.optThreeAttempts.checked });
  });
  els.optCharacters.addEventListener('change', () => {
    pieceStyle = els.optCharacters.checked ? 'characters' : 'classic';
    savePrefStr('chinczyk_pieces', pieceStyle);
    board.setPieceStyle(pieceStyle);
    syncToolbarUI();
  });

  els.shuffleNowBtn.addEventListener('click', () => session.previewRandomizeLobby());
  els.startGameBtn.addEventListener('click', () => session.startMatch());

  // Board Toolbar Controls
  els.view2dBtn.addEventListener('click', () => {
    is3DView = false;
    savePref('chinczyk_3d', false);
    board.set3DMode(false, true);
    syncToolbarUI();
  });

  els.view3dBtn.addEventListener('click', () => {
    is3DView = true;
    savePref('chinczyk_3d', true);
    board.set3DMode(true, true);
    syncToolbarUI();
  });

  els.rotateBoardBtn.addEventListener('click', () => {
    board.rotateBoard90();
  });

  els.styleCharsBtn.addEventListener('click', () => {
    pieceStyle = 'characters';
    savePrefStr('chinczyk_pieces', pieceStyle);
    board.setPieceStyle(pieceStyle);
    syncToolbarUI();
  });

  els.styleClassicBtn.addEventListener('click', () => {
    pieceStyle = 'classic';
    savePrefStr('chinczyk_pieces', pieceStyle);
    board.setPieceStyle(pieceStyle);
    syncToolbarUI();
  });

  els.autoModeBtn.addEventListener('click', () => {
    autoMode = !autoMode;
    savePref('chinczyk_automode', autoMode);
    syncToolbarUI();
    showToast(
      els.toastContainer,
      autoMode ? 'Auto-ruch włączony (wykonuje jedyny dostępny ruch)' : 'Auto-ruch wyłączony'
    );
    if (autoMode && currentScreen === 'game') {
      maybeTriggerAutoMove(session.state);
    } else {
      clearAutoMoveTimer();
    }
  });

  // Dice Roll
  const triggerRoll = () => {
    if (!board.isAnimating && session.canIActNow() && session.state.turnPhase === 'awaiting_roll') {
      session.rollDice();
    }
  };

  els.rollDiceBtn.addEventListener('click', triggerRoll);
  els.diceScene.addEventListener('click', triggerRoll);
  els.diceScene.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      triggerRoll();
    }
  });

  // Keyboard Controls: Space = roll dice, Keys 1 / 2 / 3 / 4 = select pawn #1..#4
  window.addEventListener('keydown', (e) => {
    if (currentScreen !== 'game' || board.isAnimating) return;
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

    if (e.code === 'Space') {
      if (session.canIActNow() && session.state.turnPhase === 'awaiting_roll') {
        e.preventDefault();
        session.rollDice();
      }
      return;
    }

    // Keys 1, 2, 3, 4 (top row or numpad)
    const digitMap = {
      Digit1: 0, Numpad1: 0, '1': 0,
      Digit2: 1, Numpad2: 1, '2': 1,
      Digit3: 2, Numpad3: 2, '3': 2,
      Digit4: 3, Numpad4: 3, '4': 3,
    };
    const pawnIdx = digitMap[e.code] ?? digitMap[e.key];
    if (pawnIdx !== undefined && session.canIActNow() && session.state.turnPhase === 'awaiting_move') {
      const active = getActivePlayer(session.state);
      if (!active) return;
      const validMoves = getValidMoves(session.state, active.id, session.state.diceValue);
      if (validMoves.some((m) => m.pawnIndex === pawnIdx)) {
        e.preventDefault();
        clearAutoMoveTimer();
        session.movePawn(pawnIdx);
      }
    }
  });

  // Reactions
  els.reactionsRow.querySelectorAll('.react-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      session.sendReaction(btn.dataset.emoji);
    });
  });

  // Victory
  els.rematchBtn.addEventListener('click', () => {
    hideVictoryOverlay();
    session.rematch();
  });

  els.backToLobbyBtn.addEventListener('click', () => {
    hideVictoryOverlay();
    session.backToLobby();
  });
}

async function joinByCode(rawCode, brokerIdx = 0) {
  const code = (rawCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < 4) {
    showToast(els.toastContainer, 'Wpisz poprawny kod pokoju.', 'error');
    return;
  }
  const name = getEnteredName();
  els.joinCodeBtn.disabled = true;
  els.joinInvitedBtn.disabled = true;
  const ok = await session.joinOnlineRoom(code, name, brokerIdx);
  els.joinCodeBtn.disabled = false;
  els.joinInvitedBtn.disabled = false;
  if (ok) {
    updateUrlRoom(code, brokerIdx);
    showScreen('lobby');
  }
}

function getEnteredName() {
  const val = els.playerNameInput.value.trim().slice(0, 18);
  if (val) return val;
  const fallback = FUN_POLISH_NICKS[secureRandomInt(0, FUN_POLISH_NICKS.length - 1)];
  els.playerNameInput.value = fallback;
  return fallback;
}

function updateUrlRoom(code, brokerIdx) {
  const url = new URL(window.location.href);
  url.searchParams.set('room', code);
  if (brokerIdx) url.searchParams.set('b', String(brokerIdx));
  else url.searchParams.delete('b');
  window.history.replaceState({}, '', url.toString());
}

function clearUrlRoom() {
  const url = new URL(window.location.href);
  url.search = '';
  window.history.replaceState({}, '', url.toString());
}

async function copyInviteLink() {
  const url = session.getShareUrl();
  if (!url) return;
  try {
    await navigator.clipboard.writeText(url);
    showToast(els.toastContainer, 'Skopiowano link do pokoju.', 'success');
  } catch {
    els.shareUrlInput.select();
    document.execCommand('copy');
    showToast(els.toastContainer, 'Skopiowano link.', 'success');
  }
}

// ==================== AUTO-MODE (SINGLE VALID MOVE) ====================
function clearAutoMoveTimer() {
  if (autoMoveTimer) {
    clearTimeout(autoMoveTimer);
    autoMoveTimer = null;
  }
}

function maybeTriggerAutoMove(state) {
  clearAutoMoveTimer();
  if (!autoMode || state.phase !== 'playing' || state.turnPhase !== 'awaiting_move') return;
  if (!session.canIActNow() || board.isAnimating) return;

  const active = getActivePlayer(state);
  if (!active || active.isBot) return;

  const validMoves = getValidMoves(state, active.id, state.diceValue);
  if (!validMoves.length) return;

  // Auto-move if there is strictly 1 legal move OR every legal move is an identical base spawn
  const singleChoice = validMoves.length === 1 || validMoves.every((m) => m.isSpawn);
  if (!singleChoice) return;

  const chosenPawn = validMoves[0].pawnIndex;
  autoMoveTimer = setTimeout(() => {
    autoMoveTimer = null;
    if (!autoMode || board.isAnimating) return;
    if (session.state.phase === 'playing' && session.state.turnPhase === 'awaiting_move' && session.canIActNow()) {
      session.movePawn(chosenPawn);
    }
  }, 190);
}

// ==================== SCREEN & STATUS ====================
function showScreen(name) {
  currentScreen = name;
  els.homeScreen.classList.toggle('hidden', name !== 'home');
  els.lobbyScreen.classList.toggle('hidden', name !== 'lobby');
  els.gameScreen.classList.toggle('hidden', name !== 'game');

  const inSession = name !== 'home';
  els.leaveBtn.classList.toggle('hidden', !inSession);
  els.statusPill.classList.toggle('hidden', !inSession);

  const showShareTop = inSession && session.mode === 'online' && Boolean(session.roomCode);
  els.topCopyLinkBtn.classList.toggle('hidden', !showShareTop);
  if (showShareTop) {
    els.topRoomCodeLabel.textContent = `Pokój ${session.roomCode}`;
  }
}

function updateStatusBadge({ code, text }) {
  els.statusPill.classList.remove('hidden');
  els.statusDot.className = `status-dot ${code}`;
  els.statusText.textContent = text;
}

function openModal(modalEl) {
  modalEl.classList.remove('hidden');
  const card = modalEl.querySelector('.modal-card');
  if (card) {
    gsap.fromTo(card, { scale: 0.94, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.18, ease: 'power2.out' });
  }
}

// ==================== STATE & ANIMATION PIPELINE ====================
function enqueueStateUpdate(state, event) {
  const snapshot = structuredClone(state);
  const evCopy = event ? structuredClone(event) : null;

  animChain = animChain.then(() => processStateUpdate(snapshot, evCopy)).catch((err) => {
    console.error('Render error:', err);
  });
}

async function processStateUpdate(state, event) {
  clearAutoMoveTimer();

  const isNewEvent = event && event.seq !== lastHandledSeq;
  if (isNewEvent) {
    lastHandledSeq = event.seq;
  }

  if (state.phase === 'lobby') {
    hideVictoryOverlay();
    if (currentScreen !== 'lobby') showScreen('lobby');
    renderLobby(state);

    if (isNewEvent && event.type === 'LOBBY_SHUFFLED') {
      sound.playShuffleTick();
      gsap.fromTo(
        '.lobby-player-row',
        { x: -10, opacity: 0.5 },
        { x: 0, opacity: 1, stagger: 0.05, duration: 0.22, ease: 'power2.out' }
      );
      showToast(
        els.toastContainer,
        `Zaczyna ${event.drawResult.starterName} (${COLOR_META[event.drawResult.starterColor].name}).`,
        'success'
      );
    }
    return;
  }

  if (currentScreen !== 'game') {
    showScreen('game');
    board.renderState(state, { animatePositions: false });
  }

  if (isNewEvent && event.type === 'GAME_STARTED') {
    hideVictoryOverlay();
    board.renderState(state, { animatePositions: false });
    dice3d.setStatic(null);
    renderGameHud(state);

    if (event.randomized && event.drawResult) {
      await playStartDrawCeremony(event.drawResult, {
        overlayEl: els.drawOverlay,
        slotsEl: els.drawSlots,
        bannerEl: els.drawStarterBanner,
      });
    }
    renderGameHud(state);
    notifyIfMyTurn(state);
    return;
  }

  if (isNewEvent && event.type === 'DICE_ROLLED') {
    els.rollDiceBtn.disabled = true;
    board.setPlayableMoves(null, []);
    await dice3d.rollTo(event.roll);

    if (event.validMoves.length === 0) {
      els.dicePrompt.textContent = event.retryInBase
        ? `Wypadło ${event.roll} — kolejna próba`
        : `Wypadło ${event.roll} — brak ruchu`;
      await sleep(260);
    }

    renderGameHud(state);
    notifyIfMyTurn(state);
    maybeTriggerAutoMove(state);
    return;
  }

  if (isNewEvent && event.type === 'PAWN_MOVED') {
    await board.animateMoveEvent(event, state);
    renderGameHud(state);

    if (state.phase === 'finished') {
      showVictoryOverlay(state);
    } else {
      notifyIfMyTurn(state);
    }
    return;
  }

  // Full snapshot sync (join/reconnect)
  board.renderState(state, { animatePositions: false });
  if (state.diceValue) dice3d.setStatic(state.diceValue);
  renderGameHud(state);
  if (state.phase === 'finished') {
    showVictoryOverlay(state);
  } else {
    maybeTriggerAutoMove(state);
  }
}

function notifyIfMyTurn(state) {
  if (state.phase !== 'playing') return;
  const active = getActivePlayer(state);
  if (!active) return;
  if (active.id !== lastTurnPlayerId) {
    lastTurnPlayerId = active.id;
    if (session.mode === 'online' && active.id === session.myId) {
      sound.playYourTurn();
    }
  }
}

// ==================== LOBBY RENDERING ====================
function renderLobby(state) {
  const isOnline = session.mode === 'online';
  const isHost = session.isHost;

  els.lobbyShareCard.classList.toggle('hidden', !isOnline);
  if (isOnline && session.roomCode) {
    els.lobbyRoomCode.textContent = session.roomCode;
    els.shareUrlInput.value = session.getShareUrl();
    els.topRoomCodeLabel.textContent = `Pokój ${session.roomCode}`;
  }

  els.playerCountBadge.textContent = `${state.players.length}/4`;
  els.hostAddActions.classList.toggle('hidden', !isHost);
  els.addLocalHumanBtn.classList.toggle('hidden', session.mode !== 'local');
  const isFull = state.players.length >= 4;
  els.addBotBtn.disabled = isFull;
  els.addLocalHumanBtn.disabled = isFull;

  els.lobbyPlayersList.innerHTML = '';
  const orderMap = new Map();
  if (state.drawResult?.assignments) {
    state.drawResult.assignments.forEach((a) => orderMap.set(a.id, a.order));
  }

  for (const player of state.players) {
    const meta = COLOR_META[player.color];
    const isMe = player.id === session.myId;
    const canPickColor = isHost || isMe;

    const row = document.createElement('div');
    row.className = `lobby-player-row ${isMe ? 'is-me' : ''}`;

    const orderNum = orderMap.get(player.id);
    const initials = (player.name || 'G').slice(0, 2).toUpperCase();

    row.innerHTML = `
      <div class="lobby-player-main">
        <div class="lobby-avatar" style="background:${meta.primary}">${initials}</div>
        <div>
          <div class="lobby-player-name">
            <span class="p-name-text"></span>
            ${isMe ? '<span class="tag me">TY</span>' : ''}
            ${player.isBot ? '<span class="tag bot">BOT</span>' : ''}
            ${!player.connected ? '<span class="tag offline">offline</span>' : ''}
            ${orderNum ? `<span class="tag order">#${orderNum}</span>` : ''}
          </div>
          <div class="lobby-player-sub">${meta.name}</div>
        </div>
      </div>
      <div class="lobby-player-controls">
        <div class="color-swatches"></div>
      </div>
    `;

    row.querySelector('.p-name-text').textContent = player.name;

    if (isMe || (session.mode === 'local' && !player.isBot)) {
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'rename-inline-btn';
      editBtn.title = 'Zmień nazwę';
      editBtn.textContent = '✏️';
      editBtn.addEventListener('click', () => {
        const nextName = window.prompt('Nowa nazwa gracza:', player.name);
        if (nextName && nextName.trim()) {
          if (isMe) {
            els.playerNameInput.value = nextName.trim().slice(0, 18);
            session.setMyName(nextName);
          } else {
            session.renamePlayerLocal(player.id, nextName);
          }
        }
      });
      row.querySelector('.lobby-player-name').appendChild(editBtn);
    }

    const swatchesWrap = row.querySelector('.color-swatches');
    for (const c of COLORS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `color-swatch ${player.color === c ? 'active' : ''}`;
      btn.style.background = COLOR_META[c].primary;
      btn.title = COLOR_META[c].name;
      btn.disabled = !canPickColor;
      btn.addEventListener('click', () => session.selectColor(player.id, c));
      swatchesWrap.appendChild(btn);
    }

    if (isHost && !isMe) {
      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'remove-player-btn';
      rmBtn.textContent = '✕';
      rmBtn.addEventListener('click', () => session.removePlayer(player.id));
      row.querySelector('.lobby-player-controls').appendChild(rmBtn);
    }

    els.lobbyPlayersList.appendChild(row);
  }

  if (state.spectators?.length) {
    els.lobbySpectatorsBar.classList.remove('hidden');
    els.lobbySpectatorsNames.textContent = state.spectators.map((s) => s.name).join(', ');
  } else {
    els.lobbySpectatorsBar.classList.add('hidden');
  }

  els.optSafeSquares.checked = Boolean(state.options.safeSquares);
  els.optRandomizeStart.checked = Boolean(state.options.randomizeStart);
  els.optThreeAttempts.checked = Boolean(state.options.threeAttemptsFromBase);
  els.optCharacters.checked = pieceStyle === 'characters';

  els.optSafeSquares.disabled = !isHost;
  els.optRandomizeStart.disabled = !isHost;
  els.optThreeAttempts.disabled = !isHost;
  els.hostSettingsTag.textContent = isHost ? 'Host' : 'Podgląd';

  els.shuffleNowBtn.classList.toggle('hidden', !isHost);
  els.startGameBtn.classList.toggle('hidden', !isHost);
  els.guestWaitMsg.classList.toggle('hidden', isHost);

  const canStart = state.players.length >= 2;
  els.shuffleNowBtn.disabled = !canStart;
  els.startGameBtn.disabled = !canStart;
  els.startGameBtn.textContent = canStart
    ? `Rozpocznij grę (${state.players.length})`
    : 'Potrzeba min. 2 graczy';
}

// ==================== GAME HUD ====================
function renderGameHud(state) {
  const active = getActivePlayer(state);
  const canAct = session.canIActNow();

  if (active) {
    const meta = COLOR_META[active.color];
    els.dicePanel.style.setProperty('--active-border', meta.primary);
    els.turnColorDot.style.background = meta.primary;

    const isMine = session.mode === 'online' && active.id === session.myId;
    els.turnLabel.textContent = isMine ? 'Twoja tura' : `Tura · ${meta.name}`;
    els.turnPlayerName.textContent = active.name;

    if (state.turnPhase === 'awaiting_roll' && state.attemptsLeft > 1) {
      els.turnAttemptsBadge.textContent = `Próba ${4 - state.attemptsLeft}/3`;
      els.turnAttemptsBadge.classList.remove('hidden');
    } else if (
      state.turnPhase === 'awaiting_roll' &&
      state.options.threeAttemptsFromBase &&
      active.pawns.every((p) => p === -1)
    ) {
      els.turnAttemptsBadge.textContent = 'Ostatnia próba';
      els.turnAttemptsBadge.classList.remove('hidden');
    } else {
      els.turnAttemptsBadge.classList.add('hidden');
    }
  }

  const canRoll = canAct && state.turnPhase === 'awaiting_roll';
  els.rollDiceBtn.disabled = !canRoll;
  els.rollDiceBtn.classList.toggle('your-turn', canRoll);

  if (state.phase === 'finished') {
    els.dicePrompt.textContent = 'Gra zakończona';
    board.setPlayableMoves(null, []);
  } else if (state.turnPhase === 'awaiting_roll') {
    board.setPlayableMoves(null, []);
    if (canRoll) {
      els.dicePrompt.textContent = 'Spacja: rzut · 1–4: wybór pionka';
    } else {
      els.dicePrompt.textContent = `Ruch: ${active?.name || ''}`;
    }
  } else if (state.turnPhase === 'awaiting_move' && active) {
    const validMoves = getValidMoves(state, active.id, state.diceValue);
    if (canAct) {
      const keys = validMoves.map((m) => m.pawnIndex + 1).join(', ');
      els.dicePrompt.textContent = `Wypadło ${state.diceValue} · kliknij lub wciśnij [${keys}]`;
      board.setPlayableMoves(active.color, validMoves);
    } else {
      els.dicePrompt.textContent = `${active.name} wyrzucił(a) ${state.diceValue}`;
      board.setPlayableMoves(null, []);
    }
  }

  els.gameSafeModePill.textContent = state.options.safeSquares ? '4 bezpieczne' : 'Bez bezpiecznych';
  els.gameSafeModePill.classList.toggle('off', !state.options.safeSquares);

  // Players list
  els.gamePlayersList.innerHTML = '';
  const orderedIds = state.turnOrder.length ? state.turnOrder : state.players.map((p) => p.id);

  for (const pid of orderedIds) {
    const p = state.players.find((pl) => pl.id === pid);
    if (!p) continue;
    const meta = COLOR_META[p.color];
    const isActive = active && active.id === p.id && state.phase === 'playing';
    const isMe = p.id === session.myId;
    const rankIdx = state.rankings.indexOf(p.id);

    const card = document.createElement('div');
    card.className = `game-player-card ${isActive ? 'active' : ''}`;
    card.style.setProperty('--p-color', meta.primary);

    const pipsHtml = p.pawns
      .map((prog) => {
        if (prog >= TRACK_LENGTH) {
          return `<span class="gp-pawn-pip home" style="background:${meta.primary}" title="W domku"></span>`;
        }
        if (prog >= 0) {
          return `<span class="gp-pawn-pip track" style="background:${meta.primary};border-color:${meta.primary}" title="Na planszy"></span>`;
        }
        return `<span class="gp-pawn-pip" title="W bazie"></span>`;
      })
      .join('');

    card.innerHTML = `
      <div class="gp-left">
        <span class="gp-dot" style="background:${meta.primary}"></span>
        <div class="gp-name">
          <span class="gp-name-txt"></span>
          ${isMe ? '<span class="tag me">TY</span>' : ''}
          ${p.isBot ? '<span class="tag bot">BOT</span>' : ''}
          ${!p.connected ? '<span class="tag offline">offline</span>' : ''}
          ${rankIdx >= 0 ? `<span class="tag order">${rankIdx + 1}.</span>` : ''}
        </div>
      </div>
      <div class="gp-pawns">${pipsHtml}</div>
    `;
    card.querySelector('.gp-name-txt').textContent = p.name;
    els.gamePlayersList.appendChild(card);
  }
}

// ==================== VICTORY & RNG MODALS ====================
function showVictoryOverlay(state) {
  if (!els.victoryOverlay.classList.contains('hidden')) return;
  sound.playVictory();

  const winnerId = state.rankings[0];
  const winner = state.players.find((p) => p.id === winnerId);
  els.victoryTitle.textContent = winner ? `Wygrywa ${winner.name}` : 'Koniec gry';
  els.victorySub.textContent = winner ? `Kolor ${COLOR_META[winner.color].name}` : '';

  els.podiumList.innerHTML = '';
  const medals = ['1.', '2.', '3.', '4.'];
  state.rankings.forEach((pid, idx) => {
    const p = state.players.find((pl) => pl.id === pid);
    if (!p) return;
    const meta = COLOR_META[p.color];
    const row = document.createElement('div');
    row.className = `podium-row ${idx === 0 ? 'first' : ''}`;
    row.innerHTML = `
      <div>
        <strong>${medals[idx] || `${idx + 1}.`} <span class="pod-name"></span></strong>
        <div class="podium-stats">Rzuty: ${p.stats.rolls} · Szóstki: ${p.stats.sixes} · Zbicia: ${p.stats.captures}</div>
      </div>
      <span class="draw-color-pill" style="background:${meta.primary}">${meta.name}</span>
    `;
    row.querySelector('.pod-name').textContent = p.name;
    els.podiumList.appendChild(row);
  });

  const isHost = session.isHost;
  els.rematchBtn.classList.toggle('hidden', !isHost);
  els.backToLobbyBtn.classList.toggle('hidden', !isHost);
  els.victoryGuestMsg.classList.toggle('hidden', isHost);

  els.victoryOverlay.classList.remove('hidden');
  if (stopConfetti) stopConfetti();
  stopConfetti = launchConfetti(els.confettiCanvas);
}

function hideVictoryOverlay() {
  els.victoryOverlay.classList.add('hidden');
  if (stopConfetti) {
    stopConfetti();
    stopConfetti = null;
  }
}

function renderFairnessModal(state) {
  const total = state.totalRolls || 0;
  els.rngSummary.textContent = `Rzuty w tej grze: ${total}`;
  els.rngBars.innerHTML = '';

  const maxCount = Math.max(1, ...state.diceHistory);
  for (let face = 1; face <= 6; face++) {
    const count = state.diceHistory[face - 1] || 0;
    const pct = total > 0 ? ((count / total) * 100).toFixed(1) : '0.0';
    const barWidth = total > 0 ? Math.round((count / maxCount) * 100) : 0;

    const row = document.createElement('div');
    row.className = 'rng-row';
    row.innerHTML = `
      <div class="rng-die-label">${face}</div>
      <div class="rng-bar-track"><div class="rng-bar-fill" style="width:${barWidth}%"></div></div>
      <div class="rng-count">${count} (${pct}%)</div>
    `;
    els.rngBars.appendChild(row);
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

init();
