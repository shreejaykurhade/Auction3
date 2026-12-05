import assert from 'node:assert/strict';
import test from 'node:test';
import { nextAgentAction } from '../lib/auction.js';

const lot = { high: 20n, reserve: 10n, increment: 1n, leader: '0xb', seller: '0xc', closed: false };
const state = { lot, bidder: '0xA', cap: 25n, seconds: 10, activeBidders: 3, strategy: 'competitive' };

test('uses the reserve as the first bid', () => {
  assert.equal(nextAgentAction({ ...state, strategy: 'steady', lot: { ...lot, high: 0n } }).amount, 10n);
});

test('reacts to active bidders and respects the cap exactly', () => {
  assert.equal(nextAgentAction(state).amount, 22n);
  assert.equal(nextAgentAction({ ...state, cap: 21n }).amount, 21n);
  assert.equal(nextAgentAction({ ...state, cap: 20n }).amount, undefined);
});

test('waits or declines invalid bids', () => {
  for (const overrides of [
    { seconds: 0 },
    { lot: { ...lot, closed: true } },
    { lot: { ...lot, awaitingStart: true } },
    { lot: { ...lot, sellerAgent: '0xa' } },
    { bidder: '0xB' },
    { bidder: '0xC' },
    { strategy: 'patient', seconds: 60 },
  ]) assert.equal(nextAgentAction({ ...state, ...overrides }).amount, undefined);
});
