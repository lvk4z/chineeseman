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

// ==================== DOM REFS ====================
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
  shuffleNowBtn: $('shuffleNowBtn'),
  startGameBtn: $('startGameBtn'),
  guestWaitMsg: $('guestWaitMsg'),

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
  gameLogList: $('gameLogList'),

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

const board = new BoardRenderer(els.boardMount, {
  onPawnClick: (pawnIndex) => {
    session.movePawn(pawnIndex);
  },
});

const dice3d = new Dice3D(els.diceCube, els.diceScene);

const session = new GameSession({
  onStateChange: (state, event) => {
    enqueueStateUpdate(state, event);
  },
  onReaction: (reaction) => {
    if (currentScreen === 'game') {
      spawnFloatingReaction(els.reactionsLayer, reaction);
    }
  },
  onStatusChange: (status) => {
    updateStatusBadge(status);
  },
  onError: (msg) => {
    showToast(els.toastContainer, msg, 'error');
  },
});

// ==================== INITIALIZATION ====================
function init() {
  // Check URL parameters for invite link (?room=XXXXXX&b=0)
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

  // Pre-fill saved player name or generate a fun one
  const initialName = session.myName || FUN_POLISH_NICKS[secureRandomInt(0, FUN_POLISH_NICKS.length - 1)];
  els.playerNameInput.value = initialName;

  // Sound icon initial state
  els.soundIcon.textContent = sound.muted ? '🔇' : '🔊';

  // Web Share API visibility
  if (typeof navigator !== 'undefined' && navigator.share) {
    els.nativeShareBtn.classList.remove('hidden');
  }

  bindEvents();
  animateHomeEntrance();
}

function animateHomeEntrance() {
  gsap.fromTo(
    '.home-card',
    { y: 24, opacity: 0, scale: 0.97 },
    { y: 0, opacity: 1, scale: 1, duration: 0.5, ease: 'power3.out' }
  );
  gsap.fromTo(
    '.hero-pawn',
    { y: -14, opacity: 0 },
    { y: 0, opacity: 1, stagger: 0.08, duration: 0.45, ease: 'back.out(2)', delay: 0.15 }
  );
}

// ==================== EVENT BINDINGS ====================
function bindEvents() {
  // Home
  els.randomNickBtn.addEventListener('click', () => {
    const nick = FUN_POLISH_NICKS[secureRandomInt(0, FUN_POLISH_NICKS.length - 1)];
    els.playerNameInput.value = nick;
    gsap.fromTo(els.playerNameInput, { scale: 0.97 }, { scale: 1, duration: 0.2, ease: 'back.out(2)' });
  });

  els.createRoomBtn.addEventListener('click', async () => {
    const name = getEnteredName();
    els.createRoomBtn.disabled = true;
    const ok = await session.createOnlineRoom(name);
    els.createRoomBtn.disabled = false;
    if (ok) {
      updateUrlRoom(session.roomCode, session.brokerIndex);
      showScreen('lobby');
      showToast(els.toastContainer, `Pokój ${session.roomCode} utworzony! Wyślij link znajomym.`, 'success');
    }
  });

  els.joinCodeBtn.addEventListener('click', () => joinByCode(els.joinCodeInput.value, 0));
  els.joinCodeInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') joinByCode(els.joinCodeInput.value, 0);
  });

  els.joinInvitedBtn.addEventListener('click', () => {
    if (invitedRoomCode) {
      joinByCode(invitedRoomCode, invitedBrokerIndex);
    }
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
      await navigator.share({
        title: 'Zagraj ze mną w Chińczyka!',
        text: `Dołącz do mojego pokoju w Chińczyku (kod: ${session.roomCode})!`,
        url,
      });
    } catch {
      // user cancelled share dialog
    }
  });

  els.soundBtn.addEventListener('click', () => {
    const muted = sound.toggleMute();
    els.soundIcon.textContent = muted ? '🔇' : '🔊';
    showToast(els.toastContainer, muted ? 'Dźwięk wyciszony' : 'Dźwięk włączony');
  });

  els.fairnessBtn.addEventListener('click', () => {
    renderFairnessModal(session.state);
    openModal(els.fairnessModal);
  });

  els.rulesBtn.addEventListener('click', () => openModal(els.rulesModal));

  els.leaveBtn.addEventListener('click', () => {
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

  // Modal close buttons & backdrop click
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

  els.shuffleNowBtn.addEventListener('click', () => {
    session.previewRandomizeLobby();
  });

  els.startGameBtn.addEventListener('click', () => {
    session.startMatch();
  });

  // Game Controls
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

  // Spacebar shortcut to roll dice
  window.addEventListener('keydown', (e) => {
    if (currentScreen !== 'game') return;
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if (e.code === 'Space') {
      if (!board.isAnimating && session.canIActNow() && session.state.turnPhase === 'awaiting_roll') {
        e.preventDefault();
        session.rollDice();
      }
    }
  });

  // Quick Reactions
  els.reactionsRow.querySelectorAll('.react-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      session.sendReaction(btn.dataset.emoji);
      gsap.fromTo(btn, { scale: 0.8 }, { scale: 1, duration: 0.25, ease: 'back.out(2)' });
    });
  });

  // Victory Actions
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
    showToast(els.toastContainer, 'Wpisz poprawny kod pokoju (np. K7M9P2).', 'error');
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
    showToast(els.toastContainer, 'Skopiowano link zaproszenia! Wyślij go znajomym.', 'success');
  } catch {
    els.shareUrlInput.select();
    document.execCommand('copy');
    showToast(els.toastContainer, 'Skopiowano link zaproszenia!', 'success');
  }
}

// ==================== SCREEN & STATUS HELPERS ====================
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
    gsap.fromTo(card, { scale: 0.92, opacity: 0, y: 14 }, { scale: 1, opacity: 1, y: 0, duration: 0.25, ease: 'back.out(1.6)' });
  }
}

// ==================== STATE & ANIMATION PIPELINE ====================
function enqueueStateUpdate(state, event) {
  // Deep clone snapshot so async animation steps never read mutated future state
  const snapshot = structuredClone(state);
  const evCopy = event ? structuredClone(event) : null;

  animChain = animChain.then(() => processStateUpdate(snapshot, evCopy)).catch((err) => {
    console.error('Render error:', err);
  });
}

async function processStateUpdate(state, event) {
  const isNewEvent = event && event.seq !== lastHandledSeq;
  if (isNewEvent) {
    lastHandledSeq = event.seq;
  }

  // Switch screens according to phase
  if (state.phase === 'lobby') {
    hideVictoryOverlay();
    if (currentScreen !== 'lobby') {
      showScreen('lobby');
    }
    renderLobby(state);

    if (isNewEvent && event.type === 'LOBBY_SHUFFLED') {
      sound.playShuffleTick();
      gsap.fromTo(
        '.lobby-player-row',
        { x: -12, opacity: 0.5 },
        { x: 0, opacity: 1, stagger: 0.06, duration: 0.3, ease: 'back.out(1.8)' }
      );
      showToast(
        els.toastContainer,
        `Wylosowano! Zaczyna ${event.drawResult.starterName} (${COLOR_META[event.drawResult.starterColor].name}).`,
        'success'
      );
    }
    return;
  }

  // Playing or Finished -> Game Screen
  if (currentScreen !== 'game') {
    showScreen('game');
    board.renderState(state, { animatePositions: false });
  }

  // Handle event animations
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
    // Disable button during dice animation
    els.rollDiceBtn.disabled = true;
    board.setPlayableMoves(null, []);
    await dice3d.rollTo(event.roll);

    if (event.validMoves.length === 0) {
      const msg = event.retryInBase
        ? `Wyrzucono ${event.roll} — została próba na 6!`
        : `Wyrzucono ${event.roll} — brak możliwego ruchu`;
      els.dicePrompt.textContent = msg;
      await sleep(550);
    }

    renderGameHud(state);
    notifyIfMyTurn(state);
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

  // Fallback full sync (e.g., reconnect / guest late join)
  board.renderState(state, { animatePositions: false });
  if (state.diceValue) dice3d.setStatic(state.diceValue);
  renderGameHud(state);
  if (state.phase === 'finished') {
    showVictoryOverlay(state);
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

  // Share Card
  els.lobbyShareCard.classList.toggle('hidden', !isOnline);
  if (isOnline && session.roomCode) {
    els.lobbyRoomCode.textContent = session.roomCode;
    els.shareUrlInput.value = session.getShareUrl();
    els.topRoomCodeLabel.textContent = `Pokój ${session.roomCode}`;
  }

  // Count badge & host add buttons
  els.playerCountBadge.textContent = `${state.players.length}/4`;
  els.hostAddActions.classList.toggle('hidden', !isHost);
  els.addLocalHumanBtn.classList.toggle('hidden', session.mode !== 'local');
  const isFull = state.players.length >= 4;
  els.addBotBtn.disabled = isFull;
  els.addLocalHumanBtn.disabled = isFull;

  // Players list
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
        <div class="lobby-avatar" style="background: linear-gradient(145deg, ${meta.primary}, ${meta.dark})">${initials}</div>
        <div class="lobby-player-meta">
          <div class="lobby-player-name">
            <span class="p-name-text"></span>
            ${isMe ? '<span class="tag me">TY</span>' : ''}
            ${player.isBot ? '<span class="tag bot">BOT AI</span>' : ''}
            ${!player.connected ? '<span class="tag offline">offline</span>' : ''}
            ${orderNum ? `<span class="tag order">#${orderNum}</span>` : ''}
          </div>
          <div class="lobby-player-sub">Baza: ${meta.name}</div>
        </div>
      </div>
      <div class="lobby-player-controls">
        <div class="color-swatches"></div>
      </div>
    `;

    row.querySelector('.p-name-text').textContent = player.name;

    // Easy in-lobby rename for own player or local human players
    if (isMe || (session.mode === 'local' && !player.isBot)) {
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'rename-inline-btn';
      editBtn.title = 'Zmień nazwę gracza';
      editBtn.textContent = '✏️';
      editBtn.addEventListener('click', () => {
        const nextName = window.prompt('Podaj nową nazwę gracza (maks. 18 znaków):', player.name);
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
      btn.title = `Wybierz kolor: ${COLOR_META[c].name}`;
      btn.disabled = !canPickColor;
      btn.addEventListener('click', () => session.selectColor(player.id, c));
      swatchesWrap.appendChild(btn);
    }

    if (isHost && !isMe) {
      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'remove-player-btn';
      rmBtn.title = 'Usuń gracza';
      rmBtn.textContent = '✕';
      rmBtn.addEventListener('click', () => session.removePlayer(player.id));
      row.querySelector('.lobby-player-controls').appendChild(rmBtn);
    }

    els.lobbyPlayersList.appendChild(row);
  }

  // Spectators
  if (state.spectators?.length) {
    els.lobbySpectatorsBar.classList.remove('hidden');
    els.lobbySpectatorsNames.textContent = state.spectators.map((s) => s.name).join(', ');
  } else {
    els.lobbySpectatorsBar.classList.add('hidden');
  }

  // Options checkboxes
  els.optSafeSquares.checked = Boolean(state.options.safeSquares);
  els.optRandomizeStart.checked = Boolean(state.options.randomizeStart);
  els.optThreeAttempts.checked = Boolean(state.options.threeAttemptsFromBase);

  els.optSafeSquares.disabled = !isHost;
  els.optRandomizeStart.disabled = !isHost;
  els.optThreeAttempts.disabled = !isHost;
  els.hostSettingsTag.textContent = isHost ? 'Zarządzasz jako Host' : 'Tylko podgląd';

  // Action buttons
  els.shuffleNowBtn.classList.toggle('hidden', !isHost);
  els.startGameBtn.classList.toggle('hidden', !isHost);
  els.guestWaitMsg.classList.toggle('hidden', isHost);

  const canStart = state.players.length >= 2;
  els.shuffleNowBtn.disabled = !canStart;
  els.startGameBtn.disabled = !canStart;
  els.startGameBtn.textContent = canStart
    ? `🚀 Rozpocznij grę (${state.players.length} graczy)`
    : 'Dodaj co najmniej 2 graczy';
}

// ==================== GAME HUD RENDERING ====================
function renderGameHud(state) {
  const active = getActivePlayer(state);
  const canAct = session.canIActNow();

  if (active) {
    const meta = COLOR_META[active.color];
    els.boardFrame.style.setProperty('--active-glow', meta.glow);
    els.dicePanel.style.setProperty('--active-border', meta.primary);
    els.turnColorDot.style.background = meta.primary;
    els.turnColorDot.style.color = meta.primary;

    const isMine = session.mode === 'online' && active.id === session.myId;
    els.turnLabel.textContent = isMine ? 'TWOJA TURA!' : `Tura (${meta.name})`;
    els.turnPlayerName.textContent = active.name;

    // 3 attempts indicator when locked in base
    if (state.turnPhase === 'awaiting_roll' && state.attemptsLeft > 1) {
      const attemptNum = 4 - state.attemptsLeft;
      els.turnAttemptsBadge.textContent = `Próba ${attemptNum}/3 na 6`;
      els.turnAttemptsBadge.classList.remove('hidden');
    } else if (state.turnPhase === 'awaiting_roll' && state.options.threeAttemptsFromBase && active.pawns.every((p) => p === -1)) {
      els.turnAttemptsBadge.textContent = 'Ostatnia próba na 6!';
      els.turnAttemptsBadge.classList.remove('hidden');
    } else {
      els.turnAttemptsBadge.classList.add('hidden');
    }
  }

  // Roll button & prompt & playable pawns highlight
  const canRoll = canAct && state.turnPhase === 'awaiting_roll';
  els.rollDiceBtn.disabled = !canRoll;
  els.rollDiceBtn.classList.toggle('your-turn', canRoll);

  if (state.phase === 'finished') {
    els.dicePrompt.textContent = 'Gra zakończona!';
    board.setPlayableMoves(null, []);
  } else if (state.turnPhase === 'awaiting_roll') {
    board.setPlayableMoves(null, []);
    if (canRoll) {
      els.dicePrompt.textContent = 'Kliknij kostkę lub naciśnij Spację';
    } else if (active?.isBot) {
      els.dicePrompt.textContent = `${active.name} myśli nad rzutem...`;
    } else {
      els.dicePrompt.textContent = `Czekamy na rzut gracza ${active?.name || ''}...`;
    }
  } else if (state.turnPhase === 'awaiting_move' && active) {
    const validMoves = getValidMoves(state, active.id, state.diceValue);
    if (canAct) {
      els.dicePrompt.textContent = `Wyrzucono ${state.diceValue}! Kliknij podświetlony pionek.`;
      board.setPlayableMoves(active.color, validMoves);
    } else {
      els.dicePrompt.textContent = `${active.name} wyrzucił(a) ${state.diceValue} i wybiera pionek...`;
      board.setPlayableMoves(null, []);
    }
  }

  // Safe mode badge
  els.gameSafeModePill.textContent = state.options.safeSquares ? '🛡️ 4 pola bezpieczne' : '⚔️ Klasyk (bez bezpiecznych)';
  els.gameSafeModePill.classList.toggle('off', !state.options.safeSquares);

  // Players Standings in Turn Order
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
    card.style.setProperty('--p-glow', meta.glow);

    const pipsHtml = p.pawns
      .map((prog) => {
        if (prog >= TRACK_LENGTH) {
          return `<span class="gp-pawn-pip home" style="background:${meta.primary};color:${meta.primary}" title="W domku"></span>`;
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
          ${rankIdx >= 0 ? `<span class="tag order">${rankIdx + 1}. 🏆</span>` : ''}
        </div>
      </div>
      <div class="gp-pawns">${pipsHtml}</div>
    `;
    card.querySelector('.gp-name-txt').textContent = p.name;
    els.gamePlayersList.appendChild(card);
  }

  // Activity Log
  els.gameLogList.innerHTML = '';
  for (const entry of state.logs.slice(0, 12)) {
    const li = document.createElement('li');
    const txt = document.createElement('span');
    txt.textContent = entry.text;
    const tm = document.createElement('span');
    tm.className = 'log-time';
    tm.textContent = entry.time;
    li.appendChild(txt);
    li.appendChild(tm);
    els.gameLogList.appendChild(li);
  }
}

// ==================== VICTORY & FAIRNESS MODALS ====================
function showVictoryOverlay(state) {
  if (!els.victoryOverlay.classList.contains('hidden')) return;
  sound.playVictory();

  const winnerId = state.rankings[0];
  const winner = state.players.find((p) => p.id === winnerId);
  els.victoryTitle.textContent = winner ? `Wygrywa ${winner.name}!` : 'Koniec gry!';
  els.victorySub.textContent = winner
    ? `Baza ${COLOR_META[winner.color].name} jako pierwsza zdobyła cały domek.`
    : 'Dziękujemy za świetną rozgrywkę!';

  els.podiumList.innerHTML = '';
  const medals = ['🥇', '🥈', '🥉', '4️⃣'];
  state.rankings.forEach((pid, idx) => {
    const p = state.players.find((pl) => pl.id === pid);
    if (!p) return;
    const meta = COLOR_META[p.color];
    const row = document.createElement('div');
    row.className = `podium-row ${idx === 0 ? 'first' : ''}`;
    row.innerHTML = `
      <div>
        <strong style="color:${meta.primary}">${medals[idx] || `${idx + 1}.`} <span class="pod-name"></span></strong>
        <div class="podium-stats">Rzuty: ${p.stats.rolls} • Szóstki: ${p.stats.sixes} • Zbicia: ${p.stats.captures}</div>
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
  gsap.fromTo(
    els.victoryOverlay.querySelector('.victory-card'),
    { scale: 0.85, opacity: 0, y: 24 },
    { scale: 1, opacity: 1, y: 0, duration: 0.4, ease: 'back.out(1.6)' }
  );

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
  els.rngSummary.textContent = `Liczba rzutów w tej grze: ${total} (oczekiwane: 16,67% na każdą ściankę)`;
  els.rngBars.innerHTML = '';

  const maxCount = Math.max(1, ...state.diceHistory);
  for (let face = 1; face <= 6; face++) {
    const count = state.diceHistory[face - 1] || 0;
    const pct = total > 0 ? ((count / total) * 100).toFixed(1) : '0.0';
    const barWidth = total > 0 ? Math.round((count / maxCount) * 100) : 0;

    const row = document.createElement('div');
    row.className = 'rng-row';
    row.innerHTML = `
      <div class="rng-die-label">🎲 ${face}</div>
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
