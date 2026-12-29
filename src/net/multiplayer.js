/**
 * Serverless online multiplayer layer using MQTT over TLS WebSockets (WSS).
 * Works directly from static GitHub Pages across mobile networks (CGNAT/4G/5G) & Wi-Fi
 * with automatic multi-broker failover and host-authoritative state synchronization.
 */

import mqtt from 'mqtt';
import {
  createInitialState,
  addPlayerToLobby,
  selectLobbyColor,
  assignColorsAndOrder,
  startGame,
  performRoll,
  performMove,
  resetToLobby,
  getActivePlayer,
} from '../engine/gameEngine.js';
import { chooseBotMove } from '../engine/botAi.js';
import { generateRoomCode, generateId } from '../engine/rng.js';

export const BROKERS = [
  { id: 0, name: 'EMQX WSS', url: 'wss://broker.emqx.io:8084/mqtt' },
  { id: 1, name: 'HiveMQ WSS', url: 'wss://broker.hivemq.com:8884/mqtt' },
];

const TOPIC_PREFIX = 'chinczyk_lvk4z_v1';

export class GameSession {
  constructor({ onStateChange, onReaction, onStatusChange, onError }) {
    this.onStateChange = onStateChange;
    this.onReaction = onReaction;
    this.onStatusChange = onStatusChange;
    this.onError = onError;

    this.mode = 'local'; // 'local' | 'online'
    this.isHost = true;
    this.roomCode = null;
    this.brokerIndex = 0;
    this.client = null;
    this.connected = false;

    this.myId = this._loadOrCreatePlayerId();
    this.myName = this._loadSavedName();
    this.state = createInitialState();

    this._lastSeen = new Map();
    this._intervals = [];
    this._botTimer = null;
    this._joinRetryTimer = null;
    this._hasReceivedSync = false;
    this._destroyed = false;
  }

  _loadOrCreatePlayerId() {
    try {
      const saved = sessionStorage.getItem('chinczyk_pid');
      if (saved) return saved;
      const fresh = generateId('plr');
      sessionStorage.setItem('chinczyk_pid', fresh);
      return fresh;
    } catch {
      return generateId('plr');
    }
  }

  _loadSavedName() {
    try {
      return localStorage.getItem('chinczyk_name') || '';
    } catch {
      return '';
    }
  }

  setMyName(name) {
    const clean = (name || '').trim().slice(0, 18);
    this.myName = clean;
    try {
      if (clean) localStorage.setItem('chinczyk_name', clean);
    } catch {
      // ignore storage quota errors
    }

    if (this.mode === 'local' || this.isHost) {
      const me = this.state.players.find((p) => p.id === this.myId);
      if (me && clean) {
        me.name = clean;
        this._broadcastState();
      }
    } else if (this.connected) {
      this._publishToHost({ type: 'UPDATE_NAME', playerId: this.myId, name: clean });
    }
  }

  getShareUrl() {
    if (this.mode !== 'online' || !this.roomCode) return '';
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = '';
    url.searchParams.set('room', this.roomCode);
    if (this.brokerIndex !== 0) {
      url.searchParams.set('b', String(this.brokerIndex));
    }
    return url.toString();
  }

  /**
   * Starts a local / offline game lobby (supports hot-seat humans + AI bots).
   */
  startLocalLobby(playerName) {
    this.disconnect();
    this.mode = 'local';
    this.isHost = true;
    this.roomCode = null;
    this.connected = true;
    this.setMyName(playerName || 'Gracz 1');

    this.state = createInitialState();
    addPlayerToLobby(this.state, { id: this.myId, name: this.myName || 'Gracz 1', isBot: false });
    // Pre-populate 1 AI bot so user can immediately play or add more players/bots
    addPlayerToLobby(this.state, { id: generateId('bot'), name: 'Bot Marek', isBot: true });

    this._emitStatus('local', 'Tryb lokalny (offline)');
    this._broadcastState();
  }

  /**
   * Creates an online multiplayer room as host.
   */
  async createOnlineRoom(playerName) {
    this.disconnect();
    this.mode = 'online';
    this.isHost = true;
    this.roomCode = generateRoomCode(6);
    this.setMyName(playerName || 'Host');
    this.state = createInitialState();
    addPlayerToLobby(this.state, { id: this.myId, name: this.myName || 'Host', isBot: false });

    this._emitStatus('connecting', 'Tworzenie pokoju online...');

    const connected = await this._connectWithFailover();
    if (!connected) {
      this._emitStatus('error', 'Nie udało się połączyć z serwerem przekaźnikowym.');
      this.onError?.('Brak połączenia z serwerem online. Sprawdź internet lub spróbuj ponownie.');
      return false;
    }

    const toHostTopic = this._topic('to_host');
    this.client.subscribe(toHostTopic, { qos: 1 });

    // Periodic heartbeat & presence check
    this._intervals.push(
      setInterval(() => {
        if (!this.connected) return;
        const now = Date.now();
        let changed = false;
        for (const p of this.state.players) {
          if (p.id === this.myId || p.isBot) continue;
          const seen = this._lastSeen.get(p.id) || now;
          const isOnline = now - seen < 22000;
          if (p.connected !== isOnline) {
            p.connected = isOnline;
            changed = true;
          }
        }
        if (changed) {
          this._broadcastState();
        } else {
          this._publishFromHost({ type: 'HOST_HEARTBEAT', seq: this.state.seq, ts: now });
        }
      }, 5000)
    );

    this._emitStatus('connected', `Pokój ${this.roomCode} aktywny`);
    this._broadcastState();
    return true;
  }

  /**
   * Joins an existing online multiplayer room via room code & optional broker index.
   */
  async joinOnlineRoom(roomCode, playerName, brokerIndex = 0) {
    const normalized = (roomCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!normalized || normalized.length < 4) {
      this.onError?.('Nieprawidłowy kod pokoju.');
      return false;
    }

    this.disconnect();
    this.mode = 'online';
    this.isHost = false;
    this.roomCode = normalized;
    this.brokerIndex = BROKERS[brokerIndex] ? brokerIndex : 0;
    this._hasReceivedSync = false;
    this.setMyName(playerName || 'Gracz');

    this._emitStatus('connecting', `Łączenie z pokojem ${this.roomCode}...`);

    const ok = await this._connectSingleBroker(BROKERS[this.brokerIndex]);
    if (!ok) {
      this._emitStatus('error', 'Nie udało się połączyć z pokojem.');
      this.onError?.('Błąd połączenia z serwerem. Spróbuj ponownie za chwilę.');
      return false;
    }

    const fromHostTopic = this._topic('from_host');
    this.client.subscribe(fromHostTopic, { qos: 1 }, () => {
      this._sendJoinRequest();
    });

    // Retry JOIN until host responds with state sync
    let joinAttempts = 0;
    this._joinRetryTimer = setInterval(() => {
      if (this._hasReceivedSync || !this.connected) {
        clearInterval(this._joinRetryTimer);
        this._joinRetryTimer = null;
        return;
      }
      joinAttempts += 1;
      if (joinAttempts > 8) {
        clearInterval(this._joinRetryTimer);
        this._joinRetryTimer = null;
        this._emitStatus('error', 'Pokój nie odpowiada (host mógł go zamknąć).');
        this.onError?.('Host pokoju nie odpowiada. Upewnij się, że znajomy ma otwartą grę i poprawny link.');
        return;
      }
      this._sendJoinRequest();
    }, 2000);

    // Client heartbeat
    this._intervals.push(
      setInterval(() => {
        if (this.connected && this._hasReceivedSync) {
          this._publishToHost({ type: 'PING', playerId: this.myId });
        }
      }, 6000)
    );

    return true;
  }

  _sendJoinRequest() {
    this._publishToHost({
      type: 'JOIN',
      playerId: this.myId,
      name: this.myName || 'Gracz',
    });
  }

  async _connectWithFailover() {
    for (let i = 0; i < BROKERS.length; i++) {
      this.brokerIndex = i;
      const ok = await this._connectSingleBroker(BROKERS[i]);
      if (ok) return true;
    }
    return false;
  }

  _connectSingleBroker(broker) {
    return new Promise((resolve) => {
      let settled = false;
      const clientId = `chinczyk_${this.myId}_${Math.random().toString(16).slice(2, 6)}`;
      const client = mqtt.connect(broker.url, {
        clientId,
        clean: true,
        connectTimeout: 7000,
        reconnectPeriod: 3000,
        keepalive: 30,
      });

      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          try {
            client.end(true);
          } catch {
            // ignore
          }
          resolve(false);
        }
      }, 7500);

      client.on('connect', () => {
        this.connected = true;
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          this.client = client;
          resolve(true);
        } else {
          // Reconnected after drop
          const subTopic = this.isHost ? this._topic('to_host') : this._topic('from_host');
          client.subscribe(subTopic, { qos: 1 });
          if (!this.isHost) {
            this._sendJoinRequest();
          }
          this._emitStatus('connected', `Połączono ponownie (${this.roomCode})`);
        }
      });

      client.on('message', (topic, payloadBuf) => {
        try {
          const msg = JSON.parse(payloadBuf.toString());
          if (this.isHost && topic === this._topic('to_host')) {
            this._handleHostInbound(msg);
          } else if (!this.isHost && topic === this._topic('from_host')) {
            this._handleGuestInbound(msg);
          }
        } catch (err) {
          console.warn('Invalid network message', err);
        }
      });

      client.on('offline', () => {
        this.connected = false;
        if (settled && !this._destroyed) {
          this._emitStatus('connecting', 'Ponowne łączenie...');
        }
      });

      client.on('error', () => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          try {
            client.end(true);
          } catch {
            // ignore
          }
          resolve(false);
        }
      });
    });
  }

  _topic(channel) {
    return `${TOPIC_PREFIX}/${this.roomCode}/${channel}`;
  }

  _publishToHost(payload) {
    if (!this.client || !this.connected) return;
    this.client.publish(this._topic('to_host'), JSON.stringify(payload), { qos: 1 });
  }

  _publishFromHost(payload) {
    if (!this.client || !this.connected) return;
    this.client.publish(this._topic('from_host'), JSON.stringify(payload), { qos: 1 });
  }

  _handleHostInbound(msg) {
    if (!msg || !msg.type) return;
    const senderId = msg.playerId;
    if (senderId) {
      this._lastSeen.set(senderId, Date.now());
      const p = this.state.players.find((pl) => pl.id === senderId);
      if (p && !p.connected) {
        p.connected = true;
      }
    }

    switch (msg.type) {
      case 'JOIN': {
        addPlayerToLobby(this.state, {
          id: senderId,
          name: msg.name || 'Gracz',
          isBot: false,
        });
        this.state.seq += 1;
        this._broadcastState();
        break;
      }
      case 'PING':
        // Presence already updated above
        break;
      case 'UPDATE_NAME': {
        const target =
          this.state.players.find((p) => p.id === senderId) ||
          this.state.spectators.find((s) => s.id === senderId);
        if (target && msg.name) {
          target.name = msg.name.trim().slice(0, 18) || target.name;
          this.state.seq += 1;
          this._broadcastState();
        }
        break;
      }
      case 'SELECT_COLOR': {
        if (selectLobbyColor(this.state, senderId, msg.color)) {
          this.state.seq += 1;
          this._broadcastState();
        }
        break;
      }
      case 'ROLL_DICE': {
        const res = performRoll(this.state, senderId);
        if (res.ok) {
          this._broadcastState(res.event);
          this._scheduleBotIfNeeded();
        }
        break;
      }
      case 'MOVE_PAWN': {
        const res = performMove(this.state, senderId, msg.pawnIndex);
        if (res.ok) {
          this._broadcastState(res.event);
          this._scheduleBotIfNeeded();
        }
        break;
      }
      case 'REACTION': {
        const sender =
          this.state.players.find((p) => p.id === senderId) ||
          this.state.spectators.find((s) => s.id === senderId);
        const reaction = {
          type: 'REACTION',
          playerId: senderId,
          name: sender?.name || 'Gracz',
          emoji: msg.emoji,
          ts: Date.now(),
        };
        this._publishFromHost(reaction);
        this.onReaction?.(reaction);
        break;
      }
      case 'LEAVE': {
        if (this.state.phase === 'lobby') {
          this.state.players = this.state.players.filter((p) => p.id !== senderId);
          this.state.spectators = this.state.spectators.filter((s) => s.id !== senderId);
          this.state.seq += 1;
          this._broadcastState();
        } else {
          const p = this.state.players.find((pl) => pl.id === senderId);
          if (p) {
            p.connected = false;
            this.state.seq += 1;
            this._broadcastState();
          }
        }
        break;
      }
    }
  }

  _handleGuestInbound(msg) {
    if (!msg || !msg.type) return;

    if (msg.type === 'STATE_SYNC') {
      if (!this._hasReceivedSync) {
        this._hasReceivedSync = true;
        this._emitStatus('connected', `Połączono z pokojem ${this.roomCode}`);
      }
      this.state = msg.state;
      this.onStateChange?.(this.state, msg.event || null);
    } else if (msg.type === 'REACTION') {
      this.onReaction?.(msg);
    }
  }

  _broadcastState(event = null) {
    if (this.mode === 'online' && this.isHost && this.connected) {
      this._publishFromHost({
        type: 'STATE_SYNC',
        state: this.state,
        event,
      });
    }
    this.onStateChange?.(this.state, event);
  }

  // ---- Public Actions (work identically for Host, Guest, and Local mode) ----

  updateOptions(patch) {
    if (!this.isHost || this.state.phase !== 'lobby') return;
    this.state.options = { ...this.state.options, ...patch };
    this.state.seq += 1;
    this._broadcastState();
  }

  addLocalHuman(name) {
    if (!this.isHost || this.mode !== 'local' || this.state.phase !== 'lobby') return;
    if (this.state.players.length >= 4) return;
    const num = this.state.players.length + 1;
    addPlayerToLobby(this.state, {
      id: generateId('hum'),
      name: (name || `Gracz ${num}`).trim(),
      isBot: false,
    });
    this.state.seq += 1;
    this._broadcastState();
  }

  addBot() {
    if (!this.isHost || this.state.phase !== 'lobby') return;
    if (this.state.players.length >= 4) return;
    const botNames = ['Bot Marek', 'Bot Zosia', 'Bot Kuba', 'Bot Ola'];
    const used = new Set(this.state.players.map((p) => p.name));
    const botName = botNames.find((n) => !used.has(n)) || `Bot ${this.state.players.length + 1}`;
    addPlayerToLobby(this.state, {
      id: generateId('bot'),
      name: botName,
      isBot: true,
    });
    this.state.seq += 1;
    this._broadcastState();
  }

  removePlayer(playerId) {
    if (!this.isHost || this.state.phase !== 'lobby') return;
    if (playerId === this.myId) return;
    this.state.players = this.state.players.filter((p) => p.id !== playerId);
    this.state.seq += 1;
    this._broadcastState();
  }

  renamePlayerLocal(playerId, newName) {
    if (!this.isHost || this.mode !== 'local') return;
    const p = this.state.players.find((pl) => pl.id === playerId);
    if (p && newName.trim()) {
      p.name = newName.trim().slice(0, 18);
      this.state.seq += 1;
      this._broadcastState();
    }
  }

  selectColor(playerId, color) {
    if (this.state.phase !== 'lobby') return;
    if (this.isHost) {
      if (selectLobbyColor(this.state, playerId, color)) {
        this.state.seq += 1;
        this._broadcastState();
      }
    } else if (playerId === this.myId) {
      this._publishToHost({ type: 'SELECT_COLOR', playerId: this.myId, color });
    }
  }

  previewRandomizeLobby() {
    if (!this.isHost || this.state.phase !== 'lobby' || this.state.players.length < 2) return null;
    const res = assignColorsAndOrder(this.state, {
      randomizeColors: true,
      randomizeFirst: true,
    });
    this.state.drawResult = res;
    this.state.seq += 1;
    this._broadcastState({ type: 'LOBBY_SHUFFLED', drawResult: res, seq: this.state.seq });
    return res;
  }

  startMatch() {
    if (!this.isHost) return;
    const res = startGame(this.state);
    if (!res.ok) {
      this.onError?.(res.error);
      return;
    }
    this._broadcastState(res.event);
    // Delay bot first move so players enjoy the start draw animation
    const delay = this.state.options.randomizeStart ? 2400 : 900;
    this._scheduleBotIfNeeded(delay);
  }

  rematch() {
    if (!this.isHost) return;
    this._clearBotTimer();
    const res = startGame(this.state);
    if (res.ok) {
      this._broadcastState(res.event);
      const delay = this.state.options.randomizeStart ? 2400 : 900;
      this._scheduleBotIfNeeded(delay);
    }
  }

  backToLobby() {
    if (!this.isHost) return;
    this._clearBotTimer();
    const ev = resetToLobby(this.state);
    this._broadcastState(ev);
  }

  canIActNow() {
    if (this.state.phase !== 'playing') return false;
    const active = getActivePlayer(this.state);
    if (!active || active.isBot) return false;
    if (this.mode === 'local') return true; // Hot-seat: any human on this screen can act
    return active.id === this.myId;
  }

  rollDice() {
    if (!this.canIActNow() || this.state.turnPhase !== 'awaiting_roll') return;
    const active = getActivePlayer(this.state);
    if (!active) return;

    if (this.isHost) {
      const res = performRoll(this.state, active.id);
      if (res.ok) {
        this._broadcastState(res.event);
        this._scheduleBotIfNeeded();
      }
    } else {
      this._publishToHost({ type: 'ROLL_DICE', playerId: this.myId });
    }
  }

  movePawn(pawnIndex) {
    if (!this.canIActNow() || this.state.turnPhase !== 'awaiting_move') return;
    const active = getActivePlayer(this.state);
    if (!active) return;

    if (this.isHost) {
      const res = performMove(this.state, active.id, pawnIndex);
      if (res.ok) {
        this._broadcastState(res.event);
        this._scheduleBotIfNeeded();
      }
    } else {
      this._publishToHost({ type: 'MOVE_PAWN', playerId: this.myId, pawnIndex });
    }
  }

  sendReaction(emoji) {
    const me =
      this.state.players.find((p) => p.id === this.myId) ||
      this.state.spectators.find((s) => s.id === this.myId);
    const reaction = {
      type: 'REACTION',
      playerId: this.myId,
      name: me?.name || this.myName || 'Gracz',
      emoji,
      ts: Date.now(),
    };
    if (this.mode === 'local') {
      this.onReaction?.(reaction);
    } else if (this.isHost) {
      this._publishFromHost(reaction);
      this.onReaction?.(reaction);
    } else {
      this._publishToHost({ type: 'REACTION', playerId: this.myId, emoji });
    }
  }

  _clearBotTimer() {
    if (this._botTimer) {
      clearTimeout(this._botTimer);
      this._botTimer = null;
    }
  }

  _scheduleBotIfNeeded(customDelay = null) {
    if (!this.isHost || this.state.phase !== 'playing') return;
    this._clearBotTimer();

    const active = getActivePlayer(this.state);
    if (!active || !active.isBot) return;

    if (this.state.turnPhase === 'awaiting_roll') {
      const delay = customDelay ?? 1150;
      this._botTimer = setTimeout(() => {
        if (this.state.phase !== 'playing') return;
        const curr = getActivePlayer(this.state);
        if (!curr || !curr.isBot || this.state.turnPhase !== 'awaiting_roll') return;
        const res = performRoll(this.state, curr.id);
        if (res.ok) {
          this._broadcastState(res.event);
          this._scheduleBotIfNeeded();
        }
      }, delay);
    } else if (this.state.turnPhase === 'awaiting_move') {
      const delay = customDelay ?? 1100;
      this._botTimer = setTimeout(() => {
        if (this.state.phase !== 'playing') return;
        const curr = getActivePlayer(this.state);
        if (!curr || !curr.isBot || this.state.turnPhase !== 'awaiting_move') return;
        const pawnIndex = chooseBotMove(this.state, curr.id, this.state.diceValue);
        if (pawnIndex !== null) {
          const res = performMove(this.state, curr.id, pawnIndex);
          if (res.ok) {
            this._broadcastState(res.event);
            this._scheduleBotIfNeeded();
          }
        }
      }, delay);
    }
  }

  _emitStatus(code, text) {
    this.onStatusChange?.({ code, text, roomCode: this.roomCode, mode: this.mode, isHost: this.isHost });
  }

  disconnect() {
    this._clearBotTimer();
    if (this._joinRetryTimer) {
      clearInterval(this._joinRetryTimer);
      this._joinRetryTimer = null;
    }
    for (const id of this._intervals) {
      clearInterval(id);
    }
    this._intervals = [];

    if (this.client) {
      try {
        if (!this.isHost && this.connected) {
          this._publishToHost({ type: 'LEAVE', playerId: this.myId });
        }
        this.client.end(true);
      } catch {
        // ignore
      }
      this.client = null;
    }
    this.connected = false;
  }

  destroy() {
    this._destroyed = true;
    this.disconnect();
  }
}
