import './styles/main.css';
import gsap from 'gsap';
import { COLORS, COLOR_META, FUN_POLISH_NICKS, getMapConfig } from './engine/boardConfig.js';
import { secureRandomInt } from './engine/rng.js';
import { getActivePlayer, getValidMoves, getPlayerAverageRoll } from './engine/gameEngine.js';
import { GameSession } from './net/multiplayer.js';
import { BoardRenderer } from './ui/boardRenderer.js';
import { normalizePieceStyle } from './ui/characters.js';
import { Dice3D } from './ui/dice3d.js';
import { sound } from './audio/soundEffects.js';
import {
  playStartDrawCeremony,
  spawnFloatingReaction,
  showToast,
  launchConfetti,
} from './ui/effects.js';

// UNO modules
import { UnoSession } from './uno/unoSession.js';
import { UnoTableRenderer } from './uno/unoRenderer.js';
import { getActiveUnoPlayer, getHandPoints } from './uno/unoEngine.js';

const $ = (id) => document.getElementById(id);

const els = {
  // Topbar
  brandBtn: $('brandBtn'),
  brandTitle: $('brandTitle'),
  statusPill: $('statusPill'),
  statusDot: $('statusDot'),
  statusText: $('statusText'),
  topCopyLinkBtn: $('topCopyLinkBtn'),
  topRoomCodeLabel: $('topRoomCodeLabel'),
  fairnessBtn: $('fairnessBtn'),
  rulesBtn: $('rulesBtn'),
  musicBtn: $('musicBtn'),
  musicIcon: $('musicIcon'),
  musicLabel: $('musicLabel'),
  soundBtn: $('soundBtn'),
  soundIcon: $('soundIcon'),
  leaveBtn: $('leaveBtn'),

  // Screens
  homeScreen: $('homeScreen'),
  lobbyScreen: $('lobbyScreen'),
  gameScreen: $('gameScreen'),
  unoLobbyScreen: $('unoLobbyScreen'),
  unoGameScreen: $('unoGameScreen'),

  // Home Hub
  invitePanel: $('invitePanel'),
  inviteBanner: $('inviteBanner'),
  inviteLabel: $('inviteLabel'),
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
  unoCreateRoomBtn: $('unoCreateRoomBtn'),
  unoJoinCodeInput: $('unoJoinCodeInput'),
  unoJoinCodeBtn: $('unoJoinCodeBtn'),
  unoLocalGameBtn: $('unoLocalGameBtn'),

  // Chińczyk Lobby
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
  mapPicker: $('mapPicker'),
  lobbyStylePills: $('lobbyStylePills'),
  optSafeSquares: $('optSafeSquares'),
  optRandomizeStart: $('optRandomizeStart'),
  optThreeAttempts: $('optThreeAttempts'),
  shuffleNowBtn: $('shuffleNowBtn'),
  startGameBtn: $('startGameBtn'),
  guestWaitMsg: $('guestWaitMsg'),

  // Chińczyk Game Toolbar & HUD
  view2dBtn: $('view2dBtn'),
  view3dBtn: $('view3dBtn'),
  rotateBoardBtn: $('rotateBoardBtn'),
  spinFigurinesBtn: $('spinFigurinesBtn'),
  pieceStyleSelect: $('pieceStyleSelect'),
  autoModeBtn: $('autoModeBtn'),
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
  gameMapPill: $('gameMapPill'),
  gameSafeModePill: $('gameSafeModePill'),
  gamePlayersList: $('gamePlayersList'),
  reactionsRow: $('reactionsRow'),

  // UNO Lobby
  unoLobbyShareCard: $('unoLobbyShareCard'),
  unoLobbyRoomCode: $('unoLobbyRoomCode'),
  unoCopyLinkBtn: $('unoCopyLinkBtn'),
  unoNativeShareBtn: $('unoNativeShareBtn'),
  unoShareUrlInput: $('unoShareUrlInput'),
  unoPlayerCountBadge: $('unoPlayerCountBadge'),
  unoHostAddActions: $('unoHostAddActions'),
  unoAddBotBtn: $('unoAddBotBtn'),
  unoLobbyPlayersList: $('unoLobbyPlayersList'),
  unoLobbySpectatorsBar: $('unoLobbySpectatorsBar'),
  unoLobbySpectatorsNames: $('unoLobbySpectatorsNames'),
  unoHostSettingsTag: $('unoHostSettingsTag'),
  optUnoStack: $('optUnoStack'),
  optUnoDrawToMatch: $('optUnoDrawToMatch'),
  optUnoPenalty: $('optUnoPenalty'),
  unoStartGameBtn: $('unoStartGameBtn'),
  unoGuestWaitMsg: $('unoGuestWaitMsg'),

  // UNO Game
  unoOpponentsRow: $('unoOpponentsRow'),
  unoTableArena: $('unoTableArena'),
  unoDirBadge: $('unoDirBadge'),
  unoActiveColorDot: $('unoActiveColorDot'),
  unoActiveColorName: $('unoActiveColorName'),
  unoDirRing: $('unoDirRing'),
  unoDrawPileBtn: $('unoDrawPileBtn'),
  unoDeckCountBadge: $('unoDeckCountBadge'),
  unoPendingDrawBadge: $('unoPendingDrawBadge'),
  unoDiscardStack: $('unoDiscardStack'),
  unoFxLayer: $('unoFxLayer'),
  unoReactionsLayer: $('unoReactionsLayer'),
  unoTurnBanner: $('unoTurnBanner'),
  unoCallBtn: $('unoCallBtn'),
  unoPassBtn: $('unoPassBtn'),
  unoSortBtn: $('unoSortBtn'),
  unoReactionsRow: $('unoReactionsRow'),
  unoMyHandCount: $('unoMyHandCount'),
  unoMyHandStats: $('unoMyHandStats'),
  unoMyHandRow: $('unoMyHandRow'),
  unoWildModal: $('unoWildModal'),
  unoWildCancelBtn: $('unoWildCancelBtn'),

  // Shared Overlays & Modals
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
  statsModalTitle: $('statsModalTitle'),
  playerStatsModalBody: $('playerStatsModalBody'),
  rngSectionWrap: $('rngSectionWrap'),
  rngSummary: $('rngSummary'),
  rngBars: $('rngBars'),
  rulesModal: $('rulesModal'),
  rulesModalTitle: $('rulesModalTitle'),
  ludoRulesList: $('ludoRulesList'),
  unoRulesList: $('unoRulesList'),
  toastContainer: $('toastContainer'),
};

// ==================== STATE & CONTROLLERS ====================
let activeGame = 'ludo'; // 'ludo' | 'uno'
let currentScreen = 'home'; // 'home' | 'lobby' | 'game' | 'uno-lobby' | 'uno-game'
let invitedRoomCode = null;
let invitedGame = 'ludo';
let invitedBrokerIndex = 0;

let lastHandledSeq = -1;
let lastUnoSeq = -1;
let animChain = Promise.resolve();
let stopConfetti = null;
let lastTurnPlayerId = null;
let lastUnoTurnId = null;
let autoMoveTimer = null;

let autoMode = loadPref('chinczyk_automode', false);
let is3DView = loadPref('chinczyk_3d', false);
let pieceStyle = normalizePieceStyle(loadPrefStr('chinczyk_pieces', 'mascots'));

const board = new BoardRenderer(els.boardMount, {
  onPawnClick: (pawnIndex) => {
    clearAutoMoveTimer();
    session.movePawn(pawnIndex);
  },
});

const dice3d = new Dice3D(els.diceCube, els.diceScene);

const session = new GameSession({
  onStateChange: (state, event) => {
    if (activeGame !== 'ludo') return;
    enqueueStateUpdate(state, event);
  },
  onReaction: (reaction) => {
    if (activeGame === 'ludo' && currentScreen === 'game') {
      spawnFloatingReaction(els.reactionsLayer, reaction);
    }
  },
  onStatusChange: (status) => {
    if (activeGame === 'ludo') updateStatusBadge(status);
  },
  onError: (msg) => showToast(els.toastContainer, msg, 'error'),
});

const unoSession = new UnoSession({
  onStateChange: (state, event) => {
    if (activeGame !== 'uno') return;
    processUnoStateUpdate(state, event);
  },
  onReaction: (reaction) => {
    if (activeGame === 'uno' && currentScreen === 'uno-game') {
      spawnFloatingReaction(els.unoReactionsLayer, reaction);
    }
  },
  onStatusChange: (status) => {
    if (activeGame === 'uno') updateStatusBadge(status);
  },
  onError: (msg) => showToast(els.toastContainer, msg, 'error'),
});

const unoTable = new UnoTableRenderer(
  {
    opponentsRow: els.unoOpponentsRow,
    tableArena: els.unoTableArena,
    dirBadge: els.unoDirBadge,
    activeColorDot: els.unoActiveColorDot,
    activeColorName: els.unoActiveColorName,
    dirRing: els.unoDirRing,
    drawPileBtn: els.unoDrawPileBtn,
    deckCountBadge: els.unoDeckCountBadge,
    pendingDrawBadge: els.unoPendingDrawBadge,
    discardStack: els.unoDiscardStack,
    fxLayer: els.unoFxLayer,
    turnBanner: els.unoTurnBanner,
    callUnoBtn: els.unoCallBtn,
    passBtn: els.unoPassBtn,
    sortHandBtn: els.unoSortBtn,
    myHandCount: els.unoMyHandCount,
    myHandStats: els.unoMyHandStats,
    myHandRow: els.unoMyHandRow,
    wildPickerModal: els.unoWildModal,
    wildPickerCancelBtn: els.unoWildCancelBtn,
  },
  {
    onPlayCard: (cardId, chosenColor) => unoSession.playCard(cardId, chosenColor),
    onDraw: () => unoSession.drawCard(),
    onPass: () => unoSession.passTurn(),
    onCallUno: () => unoSession.callUno(),
    onCatchUno: (targetId) => unoSession.catchUno(targetId),
  }
);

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

function syncAudioUI() {
  els.soundIcon.textContent = sound.muted ? '🔇' : '🔊';
  const musicOn = sound.musicEnabled && !sound.muted;
  els.musicBtn.classList.toggle('active', musicOn);
  els.musicBtn.setAttribute('aria-pressed', String(musicOn));
  els.musicIcon.textContent = musicOn ? '🎶' : '🎵';
}

function syncToolbarUI() {
  els.view2dBtn.classList.toggle('active', !is3DView);
  els.view3dBtn.classList.toggle('active', is3DView);
  els.pieceStyleSelect.value = pieceStyle;
  els.lobbyStylePills.querySelectorAll('.style-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.style === pieceStyle);
  });
  els.autoModeBtn.classList.toggle('active', autoMode);
  els.autoModeBtn.setAttribute('aria-pressed', String(autoMode));
}

function setPieceStyleAll(nextStyle) {
  pieceStyle = normalizePieceStyle(nextStyle);
  savePrefStr('chinczyk_pieces', pieceStyle);
  board.setPieceStyle(pieceStyle);
  syncToolbarUI();
}

function formatAvg(avg, rolls) {
  if (!rolls) return '—';
  return avg.toFixed(2).replace('.', ',');
}

// ==================== INITIALIZATION ====================
function init() {
  const params = new URLSearchParams(window.location.search);
  const roomParam = params.get('room');
  const gameParam = params.get('game');
  const brokerParam = parseInt(params.get('b') || '0', 10);

  if (roomParam && roomParam.trim().length >= 4) {
    invitedRoomCode = roomParam.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    invitedGame = gameParam === 'uno' ? 'uno' : 'ludo';
    invitedBrokerIndex = Number.isNaN(brokerParam) ? 0 : brokerParam;
    els.inviteLabel.textContent =
      invitedGame === 'uno' ? 'Dołączasz do pokoju UNO' : 'Dołączasz do pokoju Chińczyk';
    els.inviteRoomCode.textContent = invitedRoomCode;
    els.invitePanel.classList.remove('hidden');
    els.defaultActions.classList.add('hidden');
  }

  const initialName = session.myName || FUN_POLISH_NICKS[secureRandomInt(0, FUN_POLISH_NICKS.length - 1)];
  els.playerNameInput.value = initialName;

  if (typeof navigator !== 'undefined' && navigator.share) {
    els.nativeShareBtn.classList.remove('hidden');
    els.unoNativeShareBtn.classList.remove('hidden');
  }

  board.setPieceStyle(pieceStyle);
  board.set3DMode(is3DView, false);
  syncAudioUI();
  syncToolbarUI();

  bindEvents();
}

// ==================== EVENT BINDINGS ====================
function bindEvents() {
  // Home Hub
  els.randomNickBtn.addEventListener('click', () => {
    els.playerNameInput.value = FUN_POLISH_NICKS[secureRandomInt(0, FUN_POLISH_NICKS.length - 1)];
  });

  // Chińczyk Launchers
  els.createRoomBtn.addEventListener('click', async () => {
    activeGame = 'ludo';
    unoSession.disconnect();
    const name = getEnteredName();
    els.createRoomBtn.disabled = true;
    const ok = await session.createOnlineRoom(name);
    els.createRoomBtn.disabled = false;
    if (ok) {
      updateUrlRoom(session.roomCode, session.brokerIndex, 'ludo');
      showScreen('lobby');
      showToast(els.toastContainer, `Pokój ${session.roomCode} gotowy — wyślij link znajomym.`, 'success');
    }
  });

  els.joinCodeBtn.addEventListener('click', () => joinLudoByCode(els.joinCodeInput.value, 0));
  els.joinCodeInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') joinLudoByCode(els.joinCodeInput.value, 0);
  });

  els.localGameBtn.addEventListener('click', () => {
    activeGame = 'ludo';
    unoSession.disconnect();
    clearUrlRoom();
    session.startLocalLobby(getEnteredName());
    showScreen('lobby');
  });

  // UNO Launchers
  els.unoCreateRoomBtn.addEventListener('click', async () => {
    activeGame = 'uno';
    session.disconnect();
    const name = getEnteredName();
    els.unoCreateRoomBtn.disabled = true;
    const ok = await unoSession.createOnlineRoom(name);
    els.unoCreateRoomBtn.disabled = false;
    if (ok) {
      updateUrlRoom(unoSession.roomCode, unoSession.brokerIndex, 'uno');
      showScreen('uno-lobby');
      showToast(els.toastContainer, `Pokój UNO ${unoSession.roomCode} gotowy!`, 'success');
    }
  });

  els.unoJoinCodeBtn.addEventListener('click', () => joinUnoByCode(els.unoJoinCodeInput.value, 0));
  els.unoJoinCodeInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') joinUnoByCode(els.unoJoinCodeInput.value, 0);
  });

  els.unoLocalGameBtn.addEventListener('click', () => {
    activeGame = 'uno';
    session.disconnect();
    clearUrlRoom();
    unoSession.startLocalLobby(getEnteredName());
    showScreen('uno-lobby');
  });

  // Invite Actions
  els.joinInvitedBtn.addEventListener('click', () => {
    if (!invitedRoomCode) return;
    if (invitedGame === 'uno') {
      joinUnoByCode(invitedRoomCode, invitedBrokerIndex);
    } else {
      joinLudoByCode(invitedRoomCode, invitedBrokerIndex);
    }
  });

  els.cancelInviteBtn.addEventListener('click', () => {
    invitedRoomCode = null;
    clearUrlRoom();
    els.invitePanel.classList.add('hidden');
    els.defaultActions.classList.remove('hidden');
  });

  // Topbar
  els.topCopyLinkBtn.addEventListener('click', copyInviteLink);
  els.copyLinkBtn.addEventListener('click', copyInviteLink);
  els.unoCopyLinkBtn.addEventListener('click', copyInviteLink);

  const doNativeShare = async () => {
    const activeSess = activeGame === 'uno' ? unoSession : session;
    const url = activeSess.getShareUrl();
    if (!url || !navigator.share) return;
    try {
      await navigator.share({
        title: activeGame === 'uno' ? 'UNO' : 'Chińczyk',
        text: `Pokój ${activeSess.roomCode}`,
        url,
      });
    } catch {
      // cancelled
    }
  };
  els.nativeShareBtn.addEventListener('click', doNativeShare);
  els.unoNativeShareBtn.addEventListener('click', doNativeShare);

  els.musicBtn.addEventListener('click', () => {
    const enabled = sound.toggleMusic();
    syncAudioUI();
    showToast(els.toastContainer, enabled ? '🎶 Muzyka w tle włączona' : '🎵 Muzyka w tle wyłączona');
  });

  els.soundBtn.addEventListener('click', () => {
    sound.toggleMute();
    syncAudioUI();
  });

  els.fairnessBtn.addEventListener('click', () => {
    if (activeGame === 'uno' && currentScreen.startsWith('uno')) {
      renderUnoStatsModal(unoSession.state);
    } else {
      renderFairnessModal(session.state);
    }
    openModal(els.fairnessModal);
  });

  els.rulesBtn.addEventListener('click', () => {
    const isUno = activeGame === 'uno' && currentScreen.startsWith('uno');
    els.rulesModalTitle.textContent = isUno ? 'Zasady UNO' : 'Zasady Chińczyka';
    els.ludoRulesList.classList.toggle('hidden', isUno);
    els.unoRulesList.classList.toggle('hidden', !isUno);
    openModal(els.rulesModal);
  });

  els.leaveBtn.addEventListener('click', leaveToHome);
  els.brandBtn.addEventListener('click', () => {
    if (currentScreen !== 'home') {
      leaveToHome();
    }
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

  // Chińczyk Lobby Controls
  els.addBotBtn.addEventListener('click', () => session.addBot());
  els.addLocalHumanBtn.addEventListener('click', () => session.addLocalHuman());

  els.mapPicker.querySelectorAll('.map-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!session.isHost) return;
      session.updateOptions({ mapId: btn.dataset.map });
    });
  });

  els.lobbyStylePills.querySelectorAll('.style-pill').forEach((btn) => {
    btn.addEventListener('click', () => setPieceStyleAll(btn.dataset.style));
  });

  els.optSafeSquares.addEventListener('change', () => {
    session.updateOptions({ safeSquares: els.optSafeSquares.checked });
  });
  els.optRandomizeStart.addEventListener('change', () => {
    session.updateOptions({ randomizeStart: els.optRandomizeStart.checked });
  });
  els.optThreeAttempts.addEventListener('change', () => {
    session.updateOptions({ threeAttemptsFromBase: els.optThreeAttempts.checked });
  });

  els.shuffleNowBtn.addEventListener('click', () => session.previewRandomizeLobby());
  els.startGameBtn.addEventListener('click', () => session.startMatch());

  // UNO Lobby Controls
  els.unoAddBotBtn.addEventListener('click', () => unoSession.addBot());
  els.optUnoStack.addEventListener('change', () => {
    unoSession.updateOptions({ stackDraw: els.optUnoStack.checked });
  });
  els.optUnoDrawToMatch.addEventListener('change', () => {
    unoSession.updateOptions({ drawToMatch: els.optUnoDrawToMatch.checked });
  });
  els.optUnoPenalty.addEventListener('change', () => {
    unoSession.updateOptions({ unoPenalty: els.optUnoPenalty.checked });
  });
  els.unoStartGameBtn.addEventListener('click', () => unoSession.startMatch());

  // Chińczyk Board Toolbar Controls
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

  els.rotateBoardBtn.addEventListener('click', () => board.rotateBoard90());

  els.spinFigurinesBtn.addEventListener('click', () => {
    board.spinFigurines360();
    sound.playShuffleTick();
  });

  els.pieceStyleSelect.addEventListener('change', () => setPieceStyleAll(els.pieceStyleSelect.value));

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

  // Chińczyk Dice Roll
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

  // Keyboard Controls (Chińczyk)
  window.addEventListener('keydown', (e) => {
    if (currentScreen !== 'game' || board.isAnimating) return;
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;

    if (e.code === 'Space') {
      if (session.canIActNow() && session.state.turnPhase === 'awaiting_roll') {
        e.preventDefault();
        session.rollDice();
      }
      return;
    }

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

  // Reactions (Chińczyk + UNO)
  els.reactionsRow.querySelectorAll('.react-btn').forEach((btn) => {
    btn.addEventListener('click', () => session.sendReaction(btn.dataset.emoji));
  });
  els.unoReactionsRow.querySelectorAll('.react-btn').forEach((btn) => {
    btn.addEventListener('click', () => unoSession.sendReaction(btn.dataset.emoji));
  });

  // Shared Victory Overlay Actions
  els.rematchBtn.addEventListener('click', () => {
    hideVictoryOverlay();
    if (activeGame === 'uno') unoSession.rematch();
    else session.rematch();
  });

  els.backToLobbyBtn.addEventListener('click', () => {
    hideVictoryOverlay();
    if (activeGame === 'uno') unoSession.backToLobby();
    else session.backToLobby();
  });
}

function leaveToHome() {
  clearAutoMoveTimer();
  session.disconnect();
  unoSession.disconnect();
  unoTable.closeWildPicker();
  clearUrlRoom();
  lastHandledSeq = -1;
  lastUnoSeq = -1;
  lastTurnPlayerId = null;
  lastUnoTurnId = null;
  hideVictoryOverlay();
  sound.setMusicTheme('classic');
  els.statusPill.classList.add('hidden');
  els.topCopyLinkBtn.classList.add('hidden');
  els.leaveBtn.classList.add('hidden');
  els.invitePanel.classList.add('hidden');
  els.defaultActions.classList.remove('hidden');
  showScreen('home');
}

async function joinLudoByCode(rawCode, brokerIdx = 0) {
  const code = (rawCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < 4) {
    showToast(els.toastContainer, 'Wpisz poprawny kod pokoju.', 'error');
    return;
  }
  activeGame = 'ludo';
  unoSession.disconnect();
  const name = getEnteredName();
  els.joinCodeBtn.disabled = true;
  els.joinInvitedBtn.disabled = true;
  const ok = await session.joinOnlineRoom(code, name, brokerIdx);
  els.joinCodeBtn.disabled = false;
  els.joinInvitedBtn.disabled = false;
  if (ok) {
    updateUrlRoom(code, brokerIdx, 'ludo');
    showScreen('lobby');
  }
}

async function joinUnoByCode(rawCode, brokerIdx = 0) {
  const code = (rawCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < 4) {
    showToast(els.toastContainer, 'Wpisz poprawny kod pokoju UNO.', 'error');
    return;
  }
  activeGame = 'uno';
  session.disconnect();
  const name = getEnteredName();
  els.unoJoinCodeBtn.disabled = true;
  els.joinInvitedBtn.disabled = true;
  const ok = await unoSession.joinOnlineRoom(code, name, brokerIdx);
  els.unoJoinCodeBtn.disabled = false;
  els.joinInvitedBtn.disabled = false;
  if (ok) {
    updateUrlRoom(code, brokerIdx, 'uno');
    showScreen('uno-lobby');
  }
}

function getEnteredName() {
  const val = els.playerNameInput.value.trim().slice(0, 18);
  if (val) return val;
  const fallback = FUN_POLISH_NICKS[secureRandomInt(0, FUN_POLISH_NICKS.length - 1)];
  els.playerNameInput.value = fallback;
  return fallback;
}

function updateUrlRoom(code, brokerIdx, game = 'ludo') {
  const url = new URL(window.location.href);
  url.searchParams.set('room', code);
  if (game === 'uno') url.searchParams.set('game', 'uno');
  else url.searchParams.delete('game');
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
  const activeSess = activeGame === 'uno' ? unoSession : session;
  const url = activeSess.getShareUrl();
  if (!url) return;
  try {
    await navigator.clipboard.writeText(url);
    showToast(els.toastContainer, 'Skopiowano link do pokoju.', 'success');
  } catch {
    const input = activeGame === 'uno' ? els.unoShareUrlInput : els.shareUrlInput;
    input.select();
    document.execCommand('copy');
    showToast(els.toastContainer, 'Skopiowano link.', 'success');
  }
}

// ==================== AUTO-MODE (CHIŃCZYK) ====================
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
  els.unoLobbyScreen.classList.toggle('hidden', name !== 'uno-lobby');
  els.unoGameScreen.classList.toggle('hidden', name !== 'uno-game');

  const inSession = name !== 'home';
  els.leaveBtn.classList.toggle('hidden', !inSession);
  els.statusPill.classList.toggle('hidden', !inSession);

  if (name === 'home') {
    els.brandTitle.textContent = 'Stolik Gier';
  } else if (name.startsWith('uno')) {
    els.brandTitle.textContent = 'UNO';
  } else {
    els.brandTitle.textContent = 'Chińczyk';
  }

  const activeSess = activeGame === 'uno' ? unoSession : session;
  const showShareTop = inSession && activeSess.mode === 'online' && Boolean(activeSess.roomCode);
  els.topCopyLinkBtn.classList.toggle('hidden', !showShareTop);
  if (showShareTop) {
    els.topRoomCodeLabel.textContent = `Pokój ${activeSess.roomCode}`;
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

// ==================== UNO STATE PIPELINE ====================
function processUnoStateUpdate(state, event) {
  sound.setMusicTheme('adventure');

  const isNewEvent = event && event.seq !== lastUnoSeq;
  if (isNewEvent) {
    lastUnoSeq = event.seq;
  }

  if (state.phase === 'lobby') {
    hideVictoryOverlay();
    unoTable.closeWildPicker();
    if (currentScreen !== 'uno-lobby') showScreen('uno-lobby');
    renderUnoLobby(state);
    return;
  }

  if (currentScreen !== 'uno-game') {
    showScreen('uno-game');
  }

  if (isNewEvent && event.type === 'UNO_STARTED') {
    hideVictoryOverlay();
    sound.playSixRolled();
  }

  unoTable.render(state, unoSession.myId, unoSession.canIActNow());

  if (isNewEvent) {
    unoTable.animateEvent(event);
  }

  // Notify player if it just became their turn online
  const active = getActiveUnoPlayer(state);
  if (active && active.id !== lastUnoTurnId) {
    lastUnoTurnId = active.id;
    if (unoSession.mode === 'online' && active.id === unoSession.myId && state.phase === 'playing') {
      sound.playYourTurn();
    }
  }

  if (state.phase === 'finished') {
    showUnoVictoryOverlay(state);
  }

  if (!els.fairnessModal.classList.contains('hidden')) {
    renderUnoStatsModal(state);
  }
}

function renderUnoLobby(state) {
  const isOnline = unoSession.mode === 'online';
  const isHost = unoSession.isHost;

  els.unoLobbyShareCard.classList.toggle('hidden', !isOnline);
  if (isOnline && unoSession.roomCode) {
    els.unoLobbyRoomCode.textContent = unoSession.roomCode;
    els.unoShareUrlInput.value = unoSession.getShareUrl();
    els.topRoomCodeLabel.textContent = `UNO ${unoSession.roomCode}`;
  }

  els.unoPlayerCountBadge.textContent = `${state.players.length}/4`;
  els.unoHostAddActions.classList.toggle('hidden', !isHost);
  els.unoAddBotBtn.disabled = state.players.length >= 4;

  els.unoLobbyPlayersList.innerHTML = '';
  for (const player of state.players) {
    const meta = COLOR_META[player.color] || COLOR_META.red;
    const isMe = player.id === unoSession.myId;
    const initials = (player.name || 'G').slice(0, 2).toUpperCase();

    const row = document.createElement('div');
    row.className = `lobby-player-row ${isMe ? 'is-me' : ''}`;
    row.innerHTML = `
      <div class="lobby-player-main">
        <div class="lobby-avatar" style="background:${meta.primary}">${initials}</div>
        <div>
          <div class="lobby-player-name">
            <span class="p-name-text"></span>
            ${isMe ? '<span class="tag me">TY</span>' : ''}
            ${player.isBot ? '<span class="tag bot">BOT</span>' : ''}
            ${!player.connected ? '<span class="tag offline">offline</span>' : ''}
          </div>
          <div class="lobby-player-sub">Gracz UNO</div>
        </div>
      </div>
      <div class="lobby-player-controls"></div>
    `;
    row.querySelector('.p-name-text').textContent = player.name;

    if (isMe) {
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'rename-inline-btn';
      editBtn.title = 'Zmień nazwę';
      editBtn.textContent = '✏️';
      editBtn.addEventListener('click', () => {
        const nextName = window.prompt('Nowa nazwa gracza:', player.name);
        if (nextName && nextName.trim()) {
          els.playerNameInput.value = nextName.trim().slice(0, 18);
          unoSession.setMyName(nextName);
        }
      });
      row.querySelector('.lobby-player-name').appendChild(editBtn);
    }

    if (isHost && !isMe) {
      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'remove-player-btn';
      rmBtn.textContent = '✕';
      rmBtn.addEventListener('click', () => unoSession.removePlayer(player.id));
      row.querySelector('.lobby-player-controls').appendChild(rmBtn);
    }

    els.unoLobbyPlayersList.appendChild(row);
  }

  if (state.spectators?.length) {
    els.unoLobbySpectatorsBar.classList.remove('hidden');
    els.unoLobbySpectatorsNames.textContent = state.spectators.map((s) => s.name).join(', ');
  } else {
    els.unoLobbySpectatorsBar.classList.add('hidden');
  }

  els.optUnoStack.checked = Boolean(state.options.stackDraw);
  els.optUnoDrawToMatch.checked = Boolean(state.options.drawToMatch);
  els.optUnoPenalty.checked = Boolean(state.options.unoPenalty);

  els.optUnoStack.disabled = !isHost;
  els.optUnoDrawToMatch.disabled = !isHost;
  els.optUnoPenalty.disabled = !isHost;
  els.unoHostSettingsTag.textContent = isHost ? 'Host' : 'Podgląd';

  els.unoStartGameBtn.classList.toggle('hidden', !isHost);
  els.unoGuestWaitMsg.classList.toggle('hidden', isHost);

  const canStart = state.players.length >= 2;
  els.unoStartGameBtn.disabled = !canStart;
  els.unoStartGameBtn.textContent = canStart
    ? `Rozpocznij grę UNO (${state.players.length})`
    : 'Potrzeba min. 2 graczy';
}

function showUnoVictoryOverlay(state) {
  if (!els.victoryOverlay.classList.contains('hidden')) return;
  sound.playVictory();

  const winnerId = state.rankings[0];
  const winner = state.players.find((p) => p.id === winnerId);
  els.victoryTitle.textContent = winner ? `Wygrywa ${winner.name}!` : 'Koniec partii UNO';
  els.victorySub.textContent = 'Partia UNO zakończona';

  els.podiumList.innerHTML = '';
  const medals = ['🥇', '🥈', '🥉', '4.'];
  state.rankings.forEach((pid, idx) => {
    const p = state.players.find((pl) => pl.id === pid);
    if (!p) return;
    const meta = COLOR_META[p.color] || COLOR_META.red;
    const pts = getHandPoints(p.hand);
    const row = document.createElement('div');
    row.className = `podium-row ${idx === 0 ? 'first' : ''}`;
    row.innerHTML = `
      <div class="podium-main">
        <div class="podium-name-line">
          <strong>${medals[idx] || `${idx + 1}.`} <span class="pod-name"></span></strong>
          ${idx === 0 ? '<span class="award-badge lucky">🃏 0 kart</span>' : `<span class="tag">${p.hand.length} kart (${pts} pkt)</span>`}
        </div>
        <div class="podium-stats-grid">
          <span>Zagrane: <strong>${p.stats?.cardsPlayed || 0}</strong></span>
          <span>Dobrane: <strong>${p.stats?.cardsDrawn || 0}</strong></span>
          <span>Akcje: <strong>${p.stats?.actionsPlayed || 0}</strong></span>
          <span>UNO!: <strong>${p.stats?.unoCalls || 0}</strong></span>
        </div>
      </div>
      <span class="draw-color-pill" style="background:${meta.primary}">${idx === 0 ? 'Mistrz' : `${pts} pkt`}</span>
    `;
    row.querySelector('.pod-name').textContent = p.name;
    els.podiumList.appendChild(row);
  });

  const isHost = unoSession.isHost;
  els.rematchBtn.classList.toggle('hidden', !isHost);
  els.backToLobbyBtn.classList.toggle('hidden', !isHost);
  els.victoryGuestMsg.classList.toggle('hidden', isHost);

  els.victoryOverlay.classList.remove('hidden');
  if (stopConfetti) stopConfetti();
  stopConfetti = launchConfetti(els.confettiCanvas);
}

function renderUnoStatsModal(state) {
  els.statsModalTitle.textContent = '📊 Statystyki partii UNO';
  els.rngSectionWrap.classList.add('hidden');
  els.playerStatsModalBody.innerHTML = '';

  if (!state.players.length) {
    els.playerStatsModalBody.innerHTML = '<div class="muted small">Rozpocznij grę UNO, aby zobaczyć statystyki.</div>';
    return;
  }

  const table = document.createElement('table');
  table.className = 'stats-table';
  table.innerHTML = `
    <thead>
      <tr>
        <th>Gracz</th>
        <th>W ręce</th>
        <th>Zagrane</th>
        <th>Dobrane</th>
        <th>Akcje</th>
        <th>UNO!</th>
      </tr>
    </thead>
    <tbody></tbody>
  `;
  const tbody = table.querySelector('tbody');
  for (const p of state.players) {
    const meta = COLOR_META[p.color] || COLOR_META.red;
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>
        <span class="st-player-cell">
          <i class="st-dot" style="background:${meta.primary}"></i>
          <span class="st-name"></span>
        </span>
      </td>
      <td><strong>${p.hand.length}</strong></td>
      <td>${p.stats?.cardsPlayed || 0}</td>
      <td>${p.stats?.cardsDrawn || 0}</td>
      <td>${p.stats?.actionsPlayed || 0}</td>
      <td>${p.stats?.unoCalls || 0}</td>
    `;
    tr.querySelector('.st-name').textContent = p.name;
    tbody.appendChild(tr);
  }
  els.playerStatsModalBody.appendChild(table);
}

// ==================== CHIŃCZYK STATE & ANIMATION PIPELINE ====================
function enqueueStateUpdate(state, event) {
  const snapshot = structuredClone(state);
  const evCopy = event ? structuredClone(event) : null;

  animChain = animChain.then(() => processStateUpdate(snapshot, evCopy)).catch((err) => {
    console.error('Render error:', err);
  });
}

async function processStateUpdate(state, event) {
  if (activeGame !== 'ludo') return;
  clearAutoMoveTimer();

  const mapId = state?.options?.mapId || 'classic';
  sound.setMusicTheme(mapId);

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

// ==================== CHIŃCZYK LOBBY RENDERING ====================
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

  const activeMapId = state.options.mapId || 'classic';
  els.mapPicker.querySelectorAll('.map-card').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.map === activeMapId);
    btn.disabled = !isHost;
  });

  els.optSafeSquares.checked = Boolean(state.options.safeSquares);
  els.optRandomizeStart.checked = Boolean(state.options.randomizeStart);
  els.optThreeAttempts.checked = Boolean(state.options.threeAttemptsFromBase);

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

// ==================== CHIŃCZYK GAME HUD ====================
function renderGameHud(state) {
  const active = getActivePlayer(state);
  const canAct = session.canIActNow();
  const map = getMapConfig(state.options?.mapId || 'classic');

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

  els.gameMapPill.textContent = map.id === 'adventure' ? '🏝️ Wyspa' : '🪵 Klasyk';
  els.gameMapPill.classList.toggle('adventure', map.id === 'adventure');
  els.gameSafeModePill.textContent = state.options.safeSquares ? '🛡️ Bezpieczne' : 'Bez tarcz';
  els.gameSafeModePill.classList.toggle('off', !state.options.safeSquares);

  els.gamePlayersList.innerHTML = '';
  const orderedIds = state.turnOrder.length ? state.turnOrder : state.players.map((p) => p.id);

  for (const pid of orderedIds) {
    const p = state.players.find((pl) => pl.id === pid);
    if (!p) continue;
    const meta = COLOR_META[p.color];
    const isActive = active && active.id === p.id && state.phase === 'playing';
    const isMe = p.id === session.myId;
    const rankIdx = state.rankings.indexOf(p.id);
    const rolls = p.stats?.rolls || 0;
    const avg = getPlayerAverageRoll(p);
    const captures = p.stats?.captures || 0;
    const sixes = p.stats?.sixes || 0;

    const card = document.createElement('div');
    card.className = `game-player-card ${isActive ? 'active' : ''}`;
    card.style.setProperty('--p-color', meta.primary);

    const pipsHtml = p.pawns
      .map((prog) => {
        if (prog >= map.trackLength) {
          return `<span class="gp-pawn-pip home" style="background:${meta.primary}" title="W domku"></span>`;
        }
        if (prog >= 0) {
          return `<span class="gp-pawn-pip track" style="background:${meta.primary};border-color:${meta.primary}" title="Na planszy"></span>`;
        }
        return `<span class="gp-pawn-pip" title="W bazie"></span>`;
      })
      .join('');

    card.innerHTML = `
      <div class="gp-top">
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
      </div>
      <div class="gp-stats-bar">
        <span title="Liczba rzutów">🎲 <strong>${rolls}</strong></span>
        <span title="Średnia wyrzuconych oczek">śr. <strong>${formatAvg(avg, rolls)}</strong></span>
        <span title="Wyrzucone szóstki">6️⃣ <strong>${sixes}</strong></span>
        <span title="Zbicia przeciwników">💥 <strong>${captures}</strong></span>
      </div>
    `;
    card.querySelector('.gp-name-txt').textContent = p.name;
    els.gamePlayersList.appendChild(card);
  }

  if (!els.fairnessModal.classList.contains('hidden')) {
    renderFairnessModal(state);
  }
}

// ==================== CHIŃCZYK VICTORY & STATS ====================
function showVictoryOverlay(state) {
  if (!els.victoryOverlay.classList.contains('hidden')) return;
  sound.playVictory();

  const winnerId = state.rankings[0];
  const winner = state.players.find((p) => p.id === winnerId);
  const map = getMapConfig(state.options?.mapId || 'classic');
  els.victoryTitle.textContent = winner ? `Wygrywa ${winner.name}!` : 'Koniec gry';
  els.victorySub.textContent = winner
    ? `Kolor ${COLOR_META[winner.color].name} · Mapa: ${map.name}`
    : '';

  let bestAvgId = null;
  let bestAvgVal = 0;
  let bestCapId = null;
  let bestCapVal = 0;

  for (const p of state.players) {
    const avg = getPlayerAverageRoll(p);
    if ((p.stats?.rolls || 0) > 0 && avg > bestAvgVal) {
      bestAvgVal = avg;
      bestAvgId = p.id;
    }
    if ((p.stats?.captures || 0) > bestCapVal) {
      bestCapVal = p.stats.captures;
      bestCapId = p.id;
    }
  }

  els.podiumList.innerHTML = '';
  const medals = ['🥇', '🥈', '🥉', '4.'];
  state.rankings.forEach((pid, idx) => {
    const p = state.players.find((pl) => pl.id === pid);
    if (!p) return;
    const meta = COLOR_META[p.color];
    const rolls = p.stats?.rolls || 0;
    const avgStr = formatAvg(getPlayerAverageRoll(p), rolls);
    const sixes = p.stats?.sixes || 0;
    const captures = p.stats?.captures || 0;
    const captured = p.stats?.captured || 0;

    const badges = [];
    if (p.id === bestAvgId) badges.push('<span class="award-badge lucky">🍀 Najwyższa śr.</span>');
    if (p.id === bestCapId && bestCapVal > 0) badges.push('<span class="award-badge fighter">💥 Kat planszy</span>');

    const row = document.createElement('div');
    row.className = `podium-row ${idx === 0 ? 'first' : ''}`;
    row.innerHTML = `
      <div class="podium-main">
        <div class="podium-name-line">
          <strong>${medals[idx] || `${idx + 1}.`} <span class="pod-name"></span></strong>
          ${badges.join('')}
        </div>
        <div class="podium-stats-grid">
          <span>Rzuty: <strong>${rolls}</strong></span>
          <span>Śr. oczek: <strong>${avgStr}</strong></span>
          <span>Szóstki: <strong>${sixes}</strong></span>
          <span>Zbicia: <strong>${captures}</strong> (zbity: ${captured})</span>
        </div>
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
  els.statsModalTitle.textContent = '📊 Statystyki graczy i kostki';
  els.rngSectionWrap.classList.remove('hidden');
  els.playerStatsModalBody.innerHTML = '';

  if (!state.players.length) {
    els.playerStatsModalBody.innerHTML = '<div class="muted small">Rozpocznij grę, aby zobaczyć statystyki graczy.</div>';
  } else {
    const table = document.createElement('table');
    table.className = 'stats-table';
    table.innerHTML = `
      <thead>
        <tr>
          <th>Gracz</th>
          <th>Rzuty</th>
          <th>Śr. oczek</th>
          <th>6️⃣</th>
          <th>💥 Zbicia</th>
        </tr>
      </thead>
      <tbody></tbody>
    `;
    const tbody = table.querySelector('tbody');
    const orderedIds = state.turnOrder.length ? state.turnOrder : state.players.map((p) => p.id);

    for (const pid of orderedIds) {
      const p = state.players.find((pl) => pl.id === pid);
      if (!p) continue;
      const meta = COLOR_META[p.color];
      const rolls = p.stats?.rolls || 0;
      const avgStr = formatAvg(getPlayerAverageRoll(p), rolls);
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>
          <span class="st-player-cell">
            <i class="st-dot" style="background:${meta.primary}"></i>
            <span class="st-name"></span>
          </span>
        </td>
        <td><strong>${rolls}</strong></td>
        <td><strong>${avgStr}</strong></td>
        <td>${p.stats?.sixes || 0}</td>
        <td>${p.stats?.captures || 0}</td>
      `;
      tr.querySelector('.st-name').textContent = p.name;
      tbody.appendChild(tr);
    }
    els.playerStatsModalBody.appendChild(table);
  }

  const total = state.totalRolls || 0;
  const globalSum = state.diceHistory.reduce((acc, c, idx) => acc + c * (idx + 1), 0);
  const globalAvg = total > 0 ? (globalSum / total).toFixed(2).replace('.', ',') : '—';
  els.rngSummary.textContent = `Wszystkie rzuty: ${total} · Globalna średnia: ${globalAvg}`;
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
