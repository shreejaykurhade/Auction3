'use client';

import { Box, Image, Stack, Text } from '@mantine/core';
import { useEffect, useState } from 'react';
import { parseAbi } from 'viem';
import { describeAsset, STANDARD, standardLabel } from '../../lib/assets';
import { pieceArtwork } from './catalogue';

const abi = parseAbi([
  'function tokenURI(uint256) view returns (string)',
  'function uri(uint256) view returns (string)',
  'function symbol() view returns (string)',
  'function name() view returns (string)',
  'function decimals() view returns (uint8)',
  'function asset() view returns (address)',
]);
const gateway = (url) => url?.startsWith('ipfs://') ? `https://ipfs.io/ipfs/${url.slice(7)}` : url;
const cache = new Map();

async function load(reader, asset) {
  const key = `${asset.token}-${asset.standard}-${asset.id}`;
  if (cache.has(key)) return cache.get(key);
  const read = (functionName, args = []) => reader.readContract({ address: asset.token, abi, functionName, args }).catch(() => undefined);
  const standard = Number(asset.standard);
  const result = { name: await read('name'), symbol: await read('symbol') };
  if (standard === STANDARD.ERC20) {
    result.decimals = await read('decimals');
    result.vault = Boolean(await read('asset'));
  }
  if (standard === STANDARD.ERC721 || standard === STANDARD.ERC1155) {
    try {
      let uri = await read(standard === STANDARD.ERC1155 ? 'uri' : 'tokenURI', [asset.id]);
      uri = uri?.replace('{id}', BigInt(asset.id).toString(16).padStart(64, '0'));
      const json = !uri ? null : uri.startsWith('data:application/json;base64,') ? JSON.parse(atob(uri.split(',')[1]))
        : await fetch(gateway(uri), { signal: AbortSignal.timeout(6000) }).then((r) => r.json());
      if (json) Object.assign(result, { itemName: json.name, description: json.description, image: gateway(json.image), attributes: json.attributes });
    } catch {}
  }
  cache.set(key, result);
  return result;
}

export function useAssetMeta(reader, asset) {
  const [meta, setMeta] = useState({});
  const key = asset ? `${asset.token}-${asset.standard}-${asset.id}` : '';
  useEffect(() => {
    if (!asset?.token || /^0x0+$/.test(asset.token)) return;
    let live = true;
    setMeta({});
    load(reader, asset).then((value) => live && setMeta(value));
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return meta;
}

export const assetHref = (asset) => Number(asset.standard) === STANDARD.ERC721 || Number(asset.standard) === STANDARD.ERC1155
  ? `https://sepolia.etherscan.io/token/${asset.token}?a=${asset.id}` : Number(asset.standard) === STANDARD.ERC20
    ? `https://sepolia.etherscan.io/token/${asset.token}` : `https://sepolia.etherscan.io/address/${asset.token}`;

export function assetKindLabel(asset, meta, physical) {
  if (physical) return 'Physical item, with onchain receipt';
  if (Number(asset.standard) === STANDARD.ERC20 && meta.vault) return 'Vault shares';
  return standardLabel(asset.standard);
}

function placard(asset, meta, title, physical) {
  const standard = Number(asset.standard);
  if (physical) return { label: 'Physical item', big: meta.itemName ?? title, small: 'Item' };
  if (standard === STANDARD.ERC20) return { label: meta.vault ? 'Vault shares' : 'Tokens', big: describeAsset(asset, meta), small: meta.symbol ?? 'ERC-20' };
  if (standard === STANDARD.ERC1155) return { label: 'Editions', big: `${asset.amount} × ${meta.itemName ?? `#${asset.id}`}`, small: `×${asset.amount}` };
  if (standard === STANDARD.Ownership) return { label: 'Smart contract', big: title, small: 'Owner' };
  return { label: meta.name ?? 'NFT', big: meta.itemName ?? title, small: `#${asset.id}` };
}

/** The lot's own picture when it has one; otherwise a plain placard naming what is for sale. */
export function AssetArt({ asset, meta, title, size, physical = false }) {
  const fallback = pieceArtwork(title);
  const image = meta.image || fallback?.url;
  if (image) return <Image src={image} alt={title} className="lot-image" w={size} h={size} />;
  const card = placard(asset, meta, title, physical);
  return <Box className="lot-image" w={size} h={size} bg="var(--paper-deep)" style={{ border: '1px solid var(--line)' }}>
    <Stack h="100%" justify="center" align="center" gap={size ? 0 : 10} p={size ? 4 : 'xl'} ta="center">
      {!size && <Text fz="xs" c="dark.2">{card.label}</Text>}
      <Text className="serif" fz={size ? 12 : 'clamp(14px, 2.2vw, 32px)'} lh={1.15} lineClamp={size ? 2 : 4} c={size ? 'dark.1' : 'dark.0'} maw={420}>{size ? card.small : card.big}</Text>
    </Stack>
  </Box>;
}
