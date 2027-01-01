import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createStandardDeck,
  createInitialUnoState,
  addUnoPlayerToLobby,
  startUnoGame,
  performUnoPlay,
  performUnoDraw,
  performUnoPass,
  performCallUno,
  performCatchUno,
} from '../src/uno/unoEngine.js';
import { chooseUnoBotAction } from '../src/uno/unoBotAi.js';

test('Standard UNO deck has exactly 108 unique cards', () => {
  const deck = createStandardDeck();
  assert.equal(deck.length, 108);
  const ids = new Set(deck.map((c) => c.id));
  assert.equal(ids.size, 108);
  const wilds = deck.filter((c) => c.color === 'wild');
  assert.equal(wilds.length, 8);
});

test('UNO deals 7 cards per player and starts on a valid number card', () => {
  const state = createInitialUnoState();
  addUnoPlayerToLobby(state, { id: 'p1', name: 'Ala' });
  addUnoPlayerToLobby(state, { id: 'p2', name: 'Bob' });
  const res = startUnoGame(state);

  assert.equal(res.ok, true);
  assert.equal(state.players[0].hand.length, 7);
  assert.equal(state.players[1].hand.length, 7);
  assert.equal(state.discardPile.length, 1);
  assert.equal(state.drawPile.length, 108 - 14 - 1);
});

test('UNO stacking +2 -> +2 -> +4 accumulates penalty and forces draw', () => {
  const state = createInitialUnoState({ stackDraw: true });
  addUnoPlayerToLobby(state, { id: 'p1', name: 'Ala' });
  addUnoPlayerToLobby(state, { id: 'p2', name: 'Bob' });
  addUnoPlayerToLobby(state, { id: 'p3', name: 'Celina' });
  startUnoGame(state);

  state.discardPile = [{ id: 'top', color: 'red', value: '5' }];
  state.activeColor = 'red';
  state.players[0].hand = [{ id: 'c1', color: 'red', value: 'draw2' }, { id: 'x1', color: 'blue', value: '1' }];
  state.players[1].hand = [{ id: 'c2', color: 'green', value: 'draw2' }, { id: 'x2', color: 'yellow', value: '2' }];
  state.players[2].hand = [{ id: 'c3', color: 'yellow', value: '3' }, { id: 'x3', color: 'blue', value: '4' }];

  // p1 plays red +2 -> pendingDraw = 2
  assert.equal(performUnoPlay(state, 'p1', 'c1').ok, true);
  assert.equal(state.pendingDraw, 2);
  assert.equal(state.turnOrder[state.currentTurnIndex], 'p2');

  // p2 stacks green +2 -> pendingDraw = 4
  assert.equal(performUnoPlay(state, 'p2', 'c2').ok, true);
  assert.equal(state.pendingDraw, 4);
  assert.equal(state.turnOrder[state.currentTurnIndex], 'p3');

  // p3 has no +2/+4 so cannot play yellow 3
  assert.equal(performUnoPlay(state, 'p3', 'c3').ok, false);

  // p3 draws 4 penalty cards
  const drawRes = performUnoDraw(state, 'p3');
  assert.equal(drawRes.ok, true);
  assert.equal(drawRes.event.count, 4);
  assert.equal(state.players[2].hand.length, 6);
  assert.equal(state.pendingDraw, 0);
  assert.equal(state.turnOrder[state.currentTurnIndex], 'p1');
});

test('Official 2-player Reverse acts like Skip', () => {
  const state = createInitialUnoState();
  addUnoPlayerToLobby(state, { id: 'p1', name: 'Ala' });
  addUnoPlayerToLobby(state, { id: 'p2', name: 'Bob' });
  startUnoGame(state);

  state.discardPile = [{ id: 'top', color: 'blue', value: '4' }];
  state.activeColor = 'blue';
  state.players[0].hand = [{ id: 'rev', color: 'blue', value: 'reverse' }, { id: 'b9', color: 'blue', value: '9' }];

  const res = performUnoPlay(state, 'p1', 'rev');
  assert.equal(res.ok, true);
  assert.equal(res.event.effect, 'reverse_skip');
  assert.equal(state.turnOrder[state.currentTurnIndex], 'p1');
});

test('UNO shout protects from Catch, while forgetting allows +2 Catch penalty', () => {
  const state = createInitialUnoState({ unoPenalty: true });
  addUnoPlayerToLobby(state, { id: 'p1', name: 'Ala' });
  addUnoPlayerToLobby(state, { id: 'p2', name: 'Bob' });
  startUnoGame(state);

  state.discardPile = [{ id: 'top', color: 'red', value: '2' }];
  state.activeColor = 'red';
  state.players[0].hand = [{ id: 'r5', color: 'red', value: '5' }, { id: 'g8', color: 'green', value: '8' }];

  // p1 plays down to 1 card WITHOUT calling UNO
  performUnoPlay(state, 'p1', 'r5');
  assert.equal(state.players[0].hand.length, 1);
  assert.equal(state.players[0].unoSafe, false);

  // p2 catches p1 -> p1 draws 2 penalty cards!
  const catchRes = performCatchUno(state, 'p2', 'p1');
  assert.equal(catchRes.ok, true);
  assert.equal(state.players[0].hand.length, 3);
  assert.equal(state.players[0].stats.caughtPenalty, 1);

  // Now test pre-arming UNO with 2 cards
  state.currentTurnIndex = 0;
  state.discardPile = [{ id: 'top2', color: 'green', value: '1' }];
  state.activeColor = 'green';
  state.players[0].hand = [{ id: 'g2', color: 'green', value: '2' }, { id: 'y7', color: 'yellow', value: '7' }];

  assert.equal(performCallUno(state, 'p1').ok, true);
  performUnoPlay(state, 'p1', 'g2');
  assert.equal(state.players[0].unoSafe, true);
  assert.equal(performCatchUno(state, 'p2', 'p1').ok, false);
});

test('Drawing a playable card allows immediate play or Pass, and winning finishes game', () => {
  const state = createInitialUnoState({ drawToMatch: false });
  addUnoPlayerToLobby(state, { id: 'p1', name: 'Ala' });
  addUnoPlayerToLobby(state, { id: 'p2', name: 'Bob' });
  startUnoGame(state);

  state.discardPile = [{ id: 'top', color: 'yellow', value: '3' }];
  state.activeColor = 'yellow';
  state.players[0].hand = [{ id: 'b9', color: 'blue', value: '9' }];
  state.drawPile.push({ id: 'drawn_match', color: 'yellow', value: '7' });

  const drawRes = performUnoDraw(state, 'p1');
  assert.equal(drawRes.ok, true);
  assert.equal(drawRes.event.canPlayDrawn, true);
  assert.equal(state.drawnPlayableCardId, 'drawn_match');

  // Pass ends turn
  const passRes = performUnoPass(state, 'p1');
  assert.equal(passRes.ok, true);
  assert.equal(state.turnOrder[state.currentTurnIndex], 'p2');

  // Test Bot AI plays legal card and wins on last card
  state.players[1].hand = [{ id: 'win_card', color: 'wild', value: 'wild' }];
  const botAct = chooseUnoBotAction(state, 'p2');
  assert.equal(botAct.action, 'play');
  assert.equal(botAct.cardId, 'win_card');
  const winRes = performUnoPlay(state, 'p2', botAct.cardId, botAct.chosenColor);
  assert.equal(winRes.ok, true);
  assert.equal(winRes.event.matchFinished, true);
  assert.equal(state.phase, 'finished');
  assert.equal(state.rankings[0], 'p2');
});
