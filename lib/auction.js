import { parseAbi } from 'viem';
import { assetStruct, escrowFunctions } from './assets.js';

export const physicalLotPrefix = '[Physical] ';
export const isPhysicalLot = (title) => title.startsWith(physicalLotPrefix);
export const displayLotTitle = (title) => isPhysicalLot(title) ? title.slice(physicalLotPrefix.length) : title;

export const auctionAbi = parseAbi([
  assetStruct,
  ...escrowFunctions,
  'struct Lot { address seller; Asset asset; uint64 end; uint64 hardEnd; uint128 reserve; uint128 increment; uint128 high; address leader; bool closed; string title; address sellerAgent; uint64 startsAt; uint64 duration; uint32 extensionWindow; bool awaitingStart; bool cancelled; }',
  'function getLot(uint256 id) view returns (Lot)',
  'function count() view returns (uint256)',
  'function createLot(Asset asset,string title,uint64 duration,uint128 reserve,uint128 increment) returns (uint256)',
  'function createManagedLot(Asset asset,string title,uint64 duration,uint128 reserve,uint128 increment,address agent,uint32 window,uint32 maxExtension) returns (uint256)',
  'function activateLot(uint256 id)',
  'function cancelLot(uint256 id)',
  'function setMandate(uint256 id,uint128 cap,uint64 expiry)',
  'function mandates(uint256 id,address account) view returns (uint128 cap,uint64 expiry)',
  'function placeBid(uint256 id,uint128 amount)',
  'function bidManually(uint256 id,uint128 amount)',
  'function settle(uint256 id)',
  'event BidAccepted(uint256 indexed id,address indexed bidder,uint128 amount)',
  'event Listed(uint256 indexed id,address indexed seller)',
  'event AuctionStarted(uint256 indexed id,uint64 end)',
  'event AuctionCancelled(uint256 indexed id)',
  'event Settled(uint256 indexed id,address indexed winner,uint128 displayedBid,uint256 paymentWei)',
  'error InvalidLot()',
  'error InvalidBid()',
  'error OutsideMandate()',
  'error AssetInvalid()',
]);

export function nextAgentAction({ lot, bidder, cap, seconds, activeBidders, strategy }) {
  const minimum = lot.high === 0n ? lot.reserve : lot.high + lot.increment;
  if (lot.awaitingStart) return { reason: 'Waiting for the seller or seller agent to open bidding' };
  if (seconds <= 0 || lot.closed) return { reason: 'Auction closed' };
  if (lot.seller?.toLowerCase() === bidder.toLowerCase()) return { reason: 'Seller cannot bid on this lot' };
  if (lot.sellerAgent?.toLowerCase() === bidder.toLowerCase()) return { reason: 'Seller agent cannot bid on its own lot' };
  if (lot.leader.toLowerCase() === bidder.toLowerCase()) return { reason: 'Already leading' };
  if (minimum > cap) return { reason: 'The next bid exceeds the cap' };
  if (strategy === 'patient' && seconds > (activeBidders > 2 ? 45 : 20)) return { reason: 'Waiting for the closing window' };
  const proposed = strategy === 'competitive' && activeBidders > 2 ? minimum + lot.increment : minimum;
  return { amount: proposed <= cap ? proposed : minimum, reason: 'Bid is within the mandate' };
}
