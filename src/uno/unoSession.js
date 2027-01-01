/**
 * UNO Local & Online Multiplayer Session (MQTT TLS WebSockets with failover).
 * Mirrors GameSession from src/net/multiplayer.js so UNO has the exact same
 * seamless room codes, invite links (?room=CODE&game=uno), reactions, and bot AI!
 */

import mqtt from 'mqtt';
import { BROKERS } from '../net/multiplayer.js';
import { generateRoomCode, generateId, secureRandomInt } from '../engine/rng.js';
import {
  createInitialUnoState,
  addUnoPlayerToLobby,
  startUnoGame,
  performUnoPlay,
  performUnoDraw,
  performUnoPass,
  performCallUno,
  performCatchUno,
  resetUnoToLobby,
  getActiveUnoPlayer,
} from './unoEngine.js';
import { chooseUnoBotAction } from './unoBotAi.js';

const UNO_TOPIC_PREFIX = 'chinczyk_uno_v1';
const OFFLINE_GRACE_MS = 65000;

export class UnoSession {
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
    this.state = createInitialUnoState();

    this._lastSeen = new Map();
    this._processedActions = [];
    this._processedSet = new Set();
    this._outboundQueue = [];
    this._intervals = [];
    this._botTimer = null;
    this._joinRetryTimer = null;
    this._hasReceivedSync = false;
    this._destroyed = false;

    this._onVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        this._handleWakeup();
      }
    };
    this._onOnline = () => this._handleWakeup();

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this._onVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this._onOnline);
    }
  }

  _loadOrCreatePlayerId() {
    try {
      const saved = localStorage.getItem('chinczyk_pid');
      if (saved) return saved;
      const fresh = generateId('plr');
      localStorage.setItem('chinczyk_pid', fresh);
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

  _handleWakeup() {
    if (this.mode !== 'online' || this._destroyed || !this.client) return;
    if (!this.connected) {
      this._emitStatus('connecting', 'Wznawianie połączenia...');
      try {
        this.client.reconnect();
      } catch {
        // ignore
      }
      return;
    }
    if (this.isHost) {
      this._publishRetainedState();
    } else {
      this._sendAction({ type: 'PING', playerId: this.myId });
      this._sendAction({ type: 'SYNC_REQ', playerId: this.myId });
    }
  }

  setMyName(name) {
    const clean = (name || '').trim().slice(0, 18);
    this.myName = clean;
    try {
      if (clean) localStorage.setItem('chinczyk_name', clean);
    } catch {
      // ignore
    }

    if (this.mode === 'local' || this.isHost) {
      const me = this.state.players.find((p) => p.id === this.myId);
      if (me && clean) {
        me.name = clean;
        this.state.seq += 1;
        this._broadcastState();
      }
    } else if (this.mode === 'online') {
      this._sendAction({ type: 'UPDATE_NAME', playerId: this.myId, name: clean });
    }
  }

  getShareUrl() {
    if (this.mode !== 'online' || !this.roomCode) return '';
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = '';
    url.searchParams.set('game', 'uno');
    url.searchParams.set('room', this.roomCode);
    if (this.brokerIndex !== 0) {
      url.searchParams.set('b', String(this.brokerIndex));
    }
    return url.toString();
  }

  startLocalLobby(playerName) {
    this.disconnect();
    this.mode = 'local';
    this.isHost = true;
    this.roomCode = null;
    this.connected = true;
    this.setMyName(playerName || 'Gracz 1');

    this.state = createInitialUnoState();
    addUnoPlayerToLobby(this.state, { id: this.myId, name: this.myName || 'Gracz 1', isBot: false });
    addUnoPlayerToLobby(this.state, { id: generateId('bot'), name: 'Bot Marek', isBot: true });
    addUnoPlayerToLobby(this.state, { id: generateId('bot'), name: 'Bot Zosia', isBot: true });

    this._emitStatus('local', 'UNO · Lokalnie');
    this._broadcastState();
  }

  async createOnlineRoom(playerName) {
    this.disconnect();
    this.mode = 'online';
    this.isHost = true;
    this.roomCode = generateRoomCode(6);
    this.setMyName(playerName || 'Host');
    this.state = createInitialUnoState();
    addUnoPlayerToLobby(this.state, { id: this.myId, name: this.myName || 'Host', isBot: false });

    this._emitStatus('connecting', 'Tworzenie pokoju UNO...');
    const connected = await this._connectWithFailover();
    if (!connected) {
      this._emitStatus('error', 'Brak połączenia');
      this.onError?.('Nie udało się połączyć z serwerem online. Spróbuj ponownie.');
      return false;
    }

    await this._subscribeTopics([this._topic('actions')]);

    this._intervals.push(
      setInterval(() => {
        if (!this.connected) return;
        const now = Date.now();
        let changed = false;
        for (const p of this.state.players) {
          if (p.id === this.myId || p.isBot) continue;
          const seen = this._lastSeen.get(p.id) || now;
          const isOnline = now - seen < OFFLINE_GRACE_MS;
          if (p.connected !== isOnline) {
            p.connected = isOnline;
            changed = true;
          }
        }
        if (changed) {
          this.state.seq += 1;
          this._broadcastState();
        } else {
          this._publishEvent({ type: 'HOST_PING', seq: this.state.seq, ts: now });
        }
      }, 10000)
    );

    this._emitStatus('connected', `UNO ${this.roomCode}`);
    this._broadcastState();
    return true;
  }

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

    this._emitStatus('connecting', `Łączenie z UNO ${this.roomCode}...`);
    const ok = await this._connectSingleBroker(BROKERS[this.brokerIndex]);
    if (!ok) {
      this._emitStatus('error', 'Błąd połączenia');
      this.onError?.('Nie udało się połączyć z pokojem UNO.');
      return false;
    }

    await this._subscribeTopics([this._topic('state'), this._topic('events')]);
    this._sendJoinRequest();

    let joinAttempts = 0;
    this._joinRetryTimer = setInterval(() => {
      if (this._hasReceivedSync) {
        clearInterval(this._joinRetryTimer);
        this._joinRetryTimer = null;
        return;
      }
      if (!this.connected) return;
      joinAttempts += 1;
      if (joinAttempts > 10) {
        clearInterval(this._joinRetryTimer);
        this._joinRetryTimer = null;
        this._emitStatus('error', 'Pokój nie odpowiada');
        this.onError?.('Host pokoju UNO nie odpowiada.');
        return;
      }
      this._sendJoinRequest();
    }, 1800);

    this._intervals.push(
      setInterval(() => {
        if (this.connected && this._hasReceivedSync) {
          this._sendAction({ type: 'PING', playerId: this.myId });
        }
      }, 12000)
    );

    return true;
  }

  _sendJoinRequest() {
    this._sendAction({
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

  _subscribeTopics(topics) {
    return new Promise((resolve) => {
      if (!this.client) return resolve();
      this.client.subscribe(topics, { qos: 1 }, () => resolve());
    });
  }

  _connectSingleBroker(broker) {
    return new Promise((resolve) => {
      let settled = false;
      const clientId = `un_${this.myId.slice(-8)}_${Math.random().toString(16).slice(2, 7)}`;
      const client = mqtt.connect(broker.url, {
        clientId,
        clean: true,
        connectTimeout: 6000,
        reconnectPeriod: 1500,
        keepalive: 20,
        resubscribe: true,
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
      }, 6500);

      client.on('connect', () => {
        this.connected = true;
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          this.client = client;
          resolve(true);
        } else {
          if (this.isHost) {
            client.subscribe(this._topic('actions'), { qos: 1 });
            this._publishRetainedState();
          } else {
            client.subscribe([this._topic('state'), this._topic('events')], { qos: 1 }, () => {
              this._sendJoinRequest();
              this._flushOutboundQueue();
            });
          }
          this._emitStatus('connected', `UNO ${this.roomCode}`);
        }
      });

      client.on('message', (topic, payloadBuf) => {
        const raw = payloadBuf.toString();
        if (!raw) return;
        try {
          const msg = JSON.parse(raw);
          if (this.isHost && topic === this._topic('actions')) {
            this._handleHostInbound(msg);
          } else if (!this.isHost) {
            if (topic === this._topic('state')) {
              this._handleGuestStateSnapshot(msg);
            } else if (topic === this._topic('events')) {
              this._handleGuestEvent(msg);
            }
          }
        } catch (err) {
          console.warn('Ignored malformed UNO message', err);
        }
      });

      client.on('reconnect', () => {
        if (settled && !this._destroyed) {
          this.connected = false;
          this._emitStatus('connecting', 'Ponowne łączenie...');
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
    return `${UNO_TOPIC_PREFIX}/${this.roomCode}/${channel}`;
  }

  _sendAction(payload) {
    const wrapped = { ...payload, actionId: generateId('uact') };
    if (!this.client || !this.connected) {
      if (payload.type !== 'PING') {
        this._outboundQueue.push(wrapped);
        if (this._outboundQueue.length > 12) this._outboundQueue.shift();
      }
      return;
    }
    this.client.publish(this._topic('actions'), JSON.stringify(wrapped), { qos: 1 });
  }

  _flushOutboundQueue() {
    if (!this.client || !this.connected || !this._outboundQueue.length) return;
    const pending = [...this._outboundQueue];
    this._outboundQueue = [];
    for (const msg of pending) {
      this.client.publish(this._topic('actions'), JSON.stringify(msg), { qos: 1 });
    }
  }

  _publishRetainedState() {
    if (!this.client || !this.connected) return;
    this.client.publish(
      this._topic('state'),
      JSON.stringify({ type: 'STATE_SNAPSHOT', state: this.state }),
      { qos: 1, retain: true }
    );
  }

  _publishEvent(payload) {
    if (!this.client || !this.connected) return;
    this.client.publish(this._topic('events'), JSON.stringify(payload), { qos: 1 });
  }

  _isDuplicateAction(actionId) {
    if (!actionId) return false;
    if (this._processedSet.has(actionId)) return true;
    this._processedSet.add(actionId);
    this._processedActions.push(actionId);
    if (this._processedActions.length > 200) {
      const oldest = this._processedActions.shift();
      this._processedSet.delete(oldest);
    }
    return false;
  }

  _handleHostInbound(msg) {
    if (!msg || !msg.type || this._isDuplicateAction(msg.actionId)) return;

    const senderId = msg.playerId;
    if (senderId) {
      this._lastSeen.set(senderId, Date.now());
      const p = this.state.players.find((pl) => pl.id === senderId);
      if (p && !p.connected) p.connected = true;
    }

    switch (msg.type) {
      case 'JOIN': {
        addUnoPlayerToLobby(this.state, {
          id: senderId,
          name: msg.name || 'Gracz',
          isBot: false,
        });
        this.state.seq += 1;
        this._broadcastState();
        break;
      }
      case 'SYNC_REQ': {
        this._publishRetainedState();
        this._publishEvent({ type: 'STATE_EVENT', state: this.state, event: null });
        break;
      }
      case 'PING':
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
      case 'PLAY_CARD': {
        const res = performUnoPlay(this.state, senderId, msg.cardId, msg.chosenColor);
        if (res.ok) {
          this._broadcastState(res.event);
          this._scheduleBotIfNeeded();
        }
        break;
      }
      case 'DRAW_CARD': {
        const res = performUnoDraw(this.state, senderId);
        if (res.ok) {
          this._broadcastState(res.event);
          this._scheduleBotIfNeeded();
        }
        break;
      }
      case 'PASS_TURN': {
        const res = performUnoPass(this.state, senderId);
        if (res.ok) {
          this._broadcastState(res.event);
          this._scheduleBotIfNeeded();
        }
        break;
      }
      case 'CALL_UNO': {
        const res = performCallUno(this.state, senderId);
        if (res.ok) {
          this._broadcastState(res.event);
        }
        break;
      }
      case 'CATCH_UNO': {
        const res = performCatchUno(this.state, senderId, msg.targetId);
        if (res.ok) {
          this._broadcastState(res.event);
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
        this._publishEvent(reaction);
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

  _handleGuestStateSnapshot(msg) {
    if (!msg || !msg.state) return;
    const isInitialOrCatchup =
      !this._hasReceivedSync ||
      this.state.players.length === 0 ||
      msg.state.seq > this.state.seq + 1;

    if (!this._hasReceivedSync) {
      this._hasReceivedSync = true;
      this._emitStatus('connected', `UNO ${this.roomCode}`);
    }
    if (isInitialOrCatchup) {
      this.state = msg.state;
      this.onStateChange?.(this.state, null);
    }
  }

  _handleGuestEvent(msg) {
    if (!msg || !msg.type) return;
    if (msg.type === 'STATE_EVENT' && msg.state) {
      if (!this._hasReceivedSync) {
        this._hasReceivedSync = true;
        this._emitStatus('connected', `UNO ${this.roomCode}`);
      }
      if (msg.state.seq >= this.state.seq) {
        this.state = msg.state;
        this.onStateChange?.(this.state, msg.event || null);
      }
    } else if (msg.type === 'REACTION') {
      this.onReaction?.(msg);
    } else if (msg.type === 'HOST_PING') {
      if (typeof msg.seq === 'number' && msg.seq > this.state.seq) {
        this._sendAction({ type: 'SYNC_REQ', playerId: this.myId });
      }
    }
  }

  _broadcastState(event = null) {
    if (this.mode === 'online' && this.isHost && this.connected) {
      this._publishEvent({ type: 'STATE_EVENT', state: this.state, event });
      this._publishRetainedState();
    }
    this.onStateChange?.(this.state, event);
  }

  // ==================== PUBLIC ACTIONS ====================

  updateOptions(patch) {
    if (!this.isHost || this.state.phase !== 'lobby') return;
    this.state.options = { ...this.state.options, ...patch };
    this.state.seq += 1;
    this._broadcastState();
  }

  addBot() {
    if (!this.isHost || this.state.phase !== 'lobby' || this.state.players.length >= 4) return;
    const botNames = ['Bot Marek', 'Bot Zosia', 'Bot Kuba', 'Bot Ola'];
    const used = new Set(this.state.players.map((p) => p.name));
    const botName = botNames.find((n) => !used.has(n)) || `Bot ${this.state.players.length + 1}`;
    addUnoPlayerToLobby(this.state, {
      id: generateId('bot'),
      name: botName,
      isBot: true,
    });
    this.state.seq += 1;
    this._broadcastState();
  }

  removePlayer(playerId) {
    if (!this.isHost || this.state.phase !== 'lobby' || playerId === this.myId) return;
    this.state.players = this.state.players.filter((p) => p.id !== playerId);
    this.state.seq += 1;
    this._broadcastState();
  }

  startMatch() {
    if (!this.isHost) return;
    const res = startUnoGame(this.state);
    if (!res.ok) {
      this.onError?.(res.error);
      return;
    }
    this._broadcastState(res.event);
    this._scheduleBotIfNeeded(700);
  }

  rematch() {
    if (!this.isHost) return;
    this._clearBotTimer();
    const res = startUnoGame(this.state);
    if (res.ok) {
      this._broadcastState(res.event);
      this._scheduleBotIfNeeded(700);
    }
  }

  backToLobby() {
    if (!this.isHost) return;
    this._clearBotTimer();
    const ev = resetUnoToLobby(this.state);
    this._broadcastState(ev);
  }

  canIActNow() {
    if (this.state.phase !== 'playing') return false;
    const active = getActiveUnoPlayer(this.state);
    if (!active || active.isBot) return false;
    return active.id === this.myId;
  }

  playCard(cardId, chosenColor = null) {
    if (!this.canIActNow()) return;
    if (this.isHost) {
      const res = performUnoPlay(this.state, this.myId, cardId, chosenColor);
      if (res.ok) {
        this._broadcastState(res.event);
        this._scheduleBotIfNeeded();
      } else {
        this.onError?.(res.error);
      }
    } else {
      this._sendAction({ type: 'PLAY_CARD', playerId: this.myId, cardId, chosenColor });
    }
  }

  drawCard() {
    if (!this.canIActNow()) return;
    if (this.isHost) {
      const res = performUnoDraw(this.state, this.myId);
      if (res.ok) {
        this._broadcastState(res.event);
        this._scheduleBotIfNeeded();
      } else {
        this.onError?.(res.error);
      }
    } else {
      this._sendAction({ type: 'DRAW_CARD', playerId: this.myId });
    }
  }

  passTurn() {
    if (!this.canIActNow()) return;
    if (this.isHost) {
      const res = performUnoPass(this.state, this.myId);
      if (res.ok) {
        this._broadcastState(res.event);
        this._scheduleBotIfNeeded();
      }
    } else {
      this._sendAction({ type: 'PASS_TURN', playerId: this.myId });
    }
  }

  callUno() {
    if (this.state.phase !== 'playing') return;
    if (this.isHost) {
      const res = performCallUno(this.state, this.myId);
      if (res.ok) {
        this._broadcastState(res.event);
      }
    } else {
      this._sendAction({ type: 'CALL_UNO', playerId: this.myId });
    }
  }

  catchUno(targetId) {
    if (this.state.phase !== 'playing') return;
    if (this.isHost) {
      const res = performCatchUno(this.state, this.myId, targetId);
      if (res.ok) {
        this._broadcastState(res.event);
      }
    } else {
      this._sendAction({ type: 'CATCH_UNO', playerId: this.myId, targetId });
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
      this._publishEvent(reaction);
      this.onReaction?.(reaction);
    } else {
      this._sendAction({ type: 'REACTION', playerId: this.myId, emoji });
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

    const active = getActiveUnoPlayer(this.state);
    if (!active || !active.isBot) return;

    const delay = customDelay ?? 760;
    this._botTimer = setTimeout(() => {
      if (this.state.phase !== 'playing') return;
      const curr = getActiveUnoPlayer(this.state);
      if (!curr || !curr.isBot) return;

      // Bot may catch a vulnerable player who forgot UNO (~45% chance per bot turn)
      if (this.state.options.unoPenalty) {
        const vulnerable = this.state.players.find(
          (p) => p.id !== curr.id && p.hand.length === 1 && !p.unoSafe
        );
        if (vulnerable && secureRandomInt(1, 100) <= 45) {
          const catchRes = performCatchUno(this.state, curr.id, vulnerable.id);
          if (catchRes.ok) {
            this._broadcastState(catchRes.event);
            this._scheduleBotIfNeeded(680);
            return;
          }
        }
      }

      const decision = chooseUnoBotAction(this.state, curr.id);
      if (decision.action === 'play') {
        // Bot calls UNO ~82% of the time when playing down to 1 card (occasionally forgets so humans can Catch!)
        if (curr.hand.length === 2 && secureRandomInt(1, 100) <= 82) {
          const shout = performCallUno(this.state, curr.id);
          if (shout.ok) this._broadcastState(shout.event);
        }
        const res = performUnoPlay(this.state, curr.id, decision.cardId, decision.chosenColor);
        if (res.ok) {
          this._broadcastState(res.event);
          this._scheduleBotIfNeeded(820);
        }
      } else {
        const res = performUnoDraw(this.state, curr.id);
        if (res.ok) {
          this._broadcastState(res.event);
          // If bot drew a playable card, schedule another quick beat so it plays it!
          this._scheduleBotIfNeeded(res.event.canPlayDrawn ? 620 : 780);
        }
      }
    }, delay);
  }

  _emitStatus(code, text) {
    this.onStatusChange?.({ code, text });
  }

  disconnect() {
    this._clearBotTimer();
    if (this._joinRetryTimer) {
      clearInterval(this._joinRetryTimer);
      this._joinRetryTimer = null;
    }
    this._intervals.forEach((id) => clearInterval(id));
    this._intervals = [];
    this._outboundQueue = [];
    this._hasReceivedSync = false;

    if (this.client) {
      try {
        if (!this.isHost && this.connected) {
          this._sendAction({ type: 'LEAVE', playerId: this.myId });
        }
        this.client.end(true);
      } catch {
        // ignore
      }
      this.client = null;
    }
    this.connected = false;
  }
}
