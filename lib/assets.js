import { formatUnits, parseAbi, zeroAddress } from 'viem';

/** Mirrors AssetEscrow.Standard. */
export const STANDARD = { ERC721: 0, ERC20: 1, ERC1155: 2, Ownership: 3 };

export const assetStruct = 'struct Asset { uint8 standard; address token; uint256 id; uint256 amount; }';
export const escrowFunctions = [
  'function reserveOwnership(address target)',
  'function returnOwnership(address target)',
  'function ownershipReservedBy(address target) view returns (address)',
  'function parkedFor(address account) view returns (Asset[])',
  'function claimParked(uint256 index,address to)',
];

/** What a seller can put up, in the words a seller would use. */
export const ASSET_KINDS = [
  { id: 'nft', standard: STANDARD.ERC721, label: 'NFT', hint: 'One ERC-721 token: art, a domain name, a game item, a membership pass.' },
  { id: 'physical', standard: STANDARD.ERC721, label: 'Physical item', hint: 'Mint a receipt that describes the object and how it ships. The winner gets the receipt and the item.' },
  { id: 'token', standard: STANDARD.ERC20, label: 'Tokens', hint: 'An amount of any ERC-20: tokenized stocks or funds, stablecoins, governance tokens.' },
  { id: 'vault', standard: STANDARD.ERC20, label: 'Vault shares', hint: 'ERC-4626 shares. The buyer gets the position and can redeem it from the vault.' },
  { id: 'edition', standard: STANDARD.ERC1155, label: 'Editions', hint: 'Some copies of one ERC-1155 token: tickets, prints, in-game items.' },
  { id: 'contract', standard: STANDARD.Ownership, label: 'Smart contract', hint: 'Owner rights over a deployed Ownable contract: a protocol, a token, a vault you run.' },
];

export const emptyAsset = { standard: 0, token: zeroAddress, id: 0n, amount: 0n };

const probeAbi = parseAbi([
  'function supportsInterface(bytes4) view returns (bool)',
  'function name() view returns (string)',
  'function symbol() view returns (string)',
  'function decimals() view returns (uint8)',
  'function totalSupply() view returns (uint256)',
  'function asset() view returns (address)',
  'function owner() view returns (address)',
  'function ownerOf(uint256) view returns (address)',
  'function balanceOf(address) view returns (uint256)',
  'function balanceOf(address,uint256) view returns (uint256)',
  'function tokenURI(uint256) view returns (string)',
  'function uri(uint256) view returns (string)',
]);

const tryRead = (client, address, functionName, args = []) => client.readContract({ address, abi: probeAbi, functionName, args }).catch(() => undefined);

/** Works out what kind of asset lives at `address` from the contract itself. */
export async function detectAsset(client, address) {
  const code = await client.getCode({ address });
  if (!code || code === '0x') return { kind: null, error: 'No contract at that address on Sepolia.' };
  const [is721, is1155, name, symbol, decimals, underlying, owner] = await Promise.all([
    tryRead(client, address, 'supportsInterface', ['0x80ac58cd']),
    tryRead(client, address, 'supportsInterface', ['0xd9b67a26']),
    tryRead(client, address, 'name'),
    tryRead(client, address, 'symbol'),
    tryRead(client, address, 'decimals'),
    tryRead(client, address, 'asset'),
    tryRead(client, address, 'owner'),
  ]);
  const base = { name, symbol, owner };
  if (is721) return { ...base, kind: 'nft', standard: STANDARD.ERC721 };
  if (is1155) return { ...base, kind: 'edition', standard: STANDARD.ERC1155 };
  if (decimals !== undefined) {
    if (underlying) {
      const [assetSymbol] = await Promise.all([tryRead(client, underlying, 'symbol')]);
      return { ...base, kind: 'vault', standard: STANDARD.ERC20, decimals: Number(decimals), underlying, underlyingSymbol: assetSymbol };
    }
    return { ...base, kind: 'token', standard: STANDARD.ERC20, decimals: Number(decimals) };
  }
  if (owner) return { ...base, kind: 'contract', standard: STANDARD.Ownership };
  return { ...base, kind: null, error: 'This contract is not an NFT, token, vault or Ownable contract.' };
}

/** Reads what `account` holds of the detected asset, for the seller's preview. */
export async function holding(client, address, info, account, id) {
  if (info.standard === STANDARD.ERC721) return (await tryRead(client, address, 'ownerOf', [BigInt(id || 0)]))?.toLowerCase() === account.toLowerCase() ? 1n : 0n;
  if (info.standard === STANDARD.ERC20) return (await tryRead(client, address, 'balanceOf', [account])) ?? 0n;
  if (info.standard === STANDARD.ERC1155) return (await client.readContract({ address, abi: probeAbi, functionName: 'balanceOf', args: [account, BigInt(id || 0)] }).catch(() => 0n));
  return info.owner?.toLowerCase() === account.toLowerCase() ? 1n : 0n;
}

/** Short human description of an escrowed asset. */
export function describeAsset(asset, meta = {}) {
  const standard = Number(asset.standard);
  if (standard === STANDARD.ERC721) return `Token #${asset.id}`;
  if (standard === STANDARD.ERC20) return `${meta.decimals !== undefined ? formatUnits(asset.amount, meta.decimals) : String(asset.amount)} ${meta.symbol ?? 'tokens'}`;
  if (standard === STANDARD.ERC1155) return `${asset.amount} × edition #${asset.id}`;
  return 'Contract ownership';
}

export const standardLabel = (standard) => ['NFT', 'Tokens', 'Editions', 'Smart contract'][Number(standard)] ?? 'Asset';
