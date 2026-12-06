// ERC-8004 (Trustless Agents): the buyer agent's onchain identity on Sepolia. The IdentityRegistry is an ERC-721;
// the agent's token points at its registration card (agentURI), which lists what it does and that it pays by x402.
import { parseAbi } from 'viem';

export const IDENTITY_REGISTRY = '0x8004A818BFB912233c491871b3d84c89A494BD9e';
export const REPUTATION_REGISTRY = '0x8004B663056A597Dffe9eCcC1965A193B7388713';
export const CHAIN_ID = 11155111;
export const identityAbi = parseAbi([
  'struct MetadataEntry { string metadataKey; bytes metadataValue; }',
  'function register(string agentURI, MetadataEntry[] metadata) returns (uint256 agentId)',
  'function setAgentURI(uint256 agentId, string newURI)',
  'function tokenURI(uint256 tokenId) view returns (string)',
  'function ownerOf(uint256 tokenId) view returns (address)',
  'function getMetadata(uint256 agentId, string metadataKey) view returns (bytes)',
  'event Registered(uint256 indexed agentId, string agentURI, address indexed owner)',
]);

export const agentId = () => {
  const id = process.env.NEXT_PUBLIC_AGENT_8004_ID?.trim();
  return id && /^\d+$/.test(id) ? id : null;
};

/** The registration card (ERC-8004 registration-v1) for the buyer agent served at `origin`. */
export function registrationCard({ origin, account, auction }) {
  const id = agentId();
  return {
    type: 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1',
    name: 'Auction3 Buyer Agent',
    description: 'Bids on Auction3 lots for its owner, up to an onchain budget in points. It bids the minimum over the high bid when outbid, from a Bloxchain account whose rules the owner sets. Each bid is paid through x402: 0 Sepolia ETH, gas only.',
    services: [
      { name: 'web', endpoint: `${origin}/market?view=agents` },
      { name: 'x402-bid', endpoint: `${origin}/api/x402/bid`, version: '2' },
      { name: 'agent-run', endpoint: `${origin}/api/agent/run` },
    ],
    x402Support: true,
    active: true,
    registrations: id ? [{ agentId: Number(id), agentRegistry: `eip155:${CHAIN_ID}:${IDENTITY_REGISTRY}` }] : [],
    supportedTrust: ['reputation'],
    bloxchainAccount: account,
    auction,
  };
}
