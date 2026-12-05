import { encodeAbiParameters, keccak256, parseAbi } from 'viem';
import { assetStruct, escrowFunctions } from './assets.js';

export const formatKinds = ['Dutch', 'Sealed', 'Batch', 'Prediction'];
export const formatIds = ['dutch', 'sealed', 'batch', 'prediction'];

export const formatsAbi = parseAbi([
  assetStruct,
  ...escrowFunctions,
  'struct Market { uint8 kind; address creator; Asset asset; uint64 start; uint64 close; uint64 revealEnd; uint128 ceiling; uint128 floor; address winner; uint128 result; bool settled; string title; }',
  'struct Order { address trader; uint128 points; uint256 tokenId; }',
  'function count() view returns (uint256)',
  'function getMarket(uint256 id) view returns (Market)',
  'function getBook(uint256 id) view returns (Order[] buyOrders, Order[] sellOrders)',
  'function getTally(uint256 id) view returns (uint256[3])',
  'function dutchPrice(uint256 id) view returns (uint128)',
  'function commitments(uint256 id, address bidder) view returns (bytes32)',
  'function ordered(uint256 id, address trader) view returns (bool)',
  'function picks(uint256 id, address voter) view returns (uint8)',
  'function outcomes(uint256 id) view returns (uint8)',
  'function open(uint8 kind,string title,Asset asset,uint64 secondsOpen,uint64 revealSeconds,uint128 ceiling,uint128 floor) returns (uint256)',
  'function takeDutch(uint256 id,uint128 maxPoints)',
  'function commit(uint256 id,bytes32 hash)',
  'function reveal(uint256 id,uint128 points,bytes32 salt)',
  'function order(uint256 id,bool sell,uint128 points,uint256 tokenId)',
  'function closeAuction(uint256 id)',
  'function pick(uint256 id,uint8 outcome)',
  'function resolve(uint256 id,uint8 outcome)',
  'event Opened(uint256 indexed id,uint8 kind,address indexed creator)',
  'event Finalized(uint256 indexed id,address winner,uint128 points,uint256 paymentWei)',
  'event Revealed(uint256 indexed id,address indexed bidder,uint128 points)',
  'event Picked(uint256 indexed id,address indexed voter,uint8 outcome)',
  'event BatchFill(uint256 indexed id,address seller,address buyer,uint256 tokenId,uint128 points)',
]);

/** Must match MarketFormats.reveal: keccak256(abi.encode(chainid, contract, id, bidder, points, salt)). */
export function sealedCommitment({ chainId, contract, id, bidder, points, salt }) {
  return keccak256(encodeAbiParameters(
    [{ type: 'uint256' }, { type: 'address' }, { type: 'uint256' }, { type: 'address' }, { type: 'uint128' }, { type: 'bytes32' }],
    [BigInt(chainId), contract, BigInt(id), bidder, BigInt(points), salt],
  ));
}

/** Prediction titles carry their outcome labels: "Question? | Yes | No". */
export function predictionOptions(title) {
  const [question, ...options] = title.split(' | ');
  return { question, options: options.length >= 2 ? options.slice(0, 3) : ['Yes', 'No'] };
}

export function marketPhase(market, now) {
  if (market.settled) return 'Settled';
  if (now < market.close) return market.kind === 1 ? 'Bidding (sealed)' : 'Open';
  if (market.kind === 1 && now < market.revealEnd) return 'Reveal window';
  return market.kind === 3 ? 'Awaiting resolution' : 'Ready to close';
}

/** Off-chain mirror of the batch clearing rule, used by the UI preview and the agent. */
export function clearBatch(buyPoints, sellPoints) {
  const bids = [...buyPoints].sort((a, b) => Number(b) - Number(a));
  const asks = [...sellPoints].sort((a, b) => Number(a) - Number(b));
  let matched = 0;
  while (matched < bids.length && matched < asks.length && bids[matched] >= asks[matched]) matched++;
  return { matched, price: matched ? asks[matched - 1] : null };
}
