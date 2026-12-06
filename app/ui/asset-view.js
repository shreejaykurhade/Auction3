'use client';

import { Box, Image, Stack, Text } from '@mantine/core';
import { IconBuildingBank, IconCode, IconCoins, IconPackage, IconPhoto, IconTicket } from '@tabler/icons-react';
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

// Generated art for lots without a picture: a gradient and an icon per asset kind.
const KIND_ART = {
  'Physical item': { icon: IconPackage, from: '#d7aa55', to: '#6b3f12' },
  Tokens: { icon: IconCoins, from: '#34d399', to: '#0b4d3a' },
  'Vault shares': { icon: IconBuildingBank, from: '#60a5fa', to: '#1e2a6b' },
  Editions: { icon: IconTicket, from: '#f472b6', to: '#5b1a4a' },
  'Smart contract': { icon: IconCode, from: '#9d8cff', to: '#2a1f6b' },
};
const artFor = (label) => KIND_ART[label] ?? { icon: IconPhoto, from: '#9d8cff', to: '#3b1d5e' };

/** The lot's own picture when it has one; otherwise generated art naming what is for sale. */
export function AssetArt({ asset, meta, title, size, physical = false }) {
  const fallback = pieceArtwork(title);
  const image = meta.image || fallback?.url;
  if (image) return <Image src={image} alt={title} className="lot-image" w={size} h={size} radius={size ? 10 : 14} />;
  const card = placard(asset, meta, title, physical);
  const art = artFor(card.label);
  const Icon = art.icon;
  const background = `radial-gradient(120% 90% at 0% 0%, ${art.from}55, transparent 55%), radial-gradient(120% 90% at 100% 100%, ${art.to}, transparent 70%), linear-gradient(160deg, #15151e, #0c0c12)`;
  if (size) return <Box w={size} h={size} style={{ borderRadius: 10, background, border: '1px solid var(--line)', display: 'grid', placeItems: 'center', flex: 'none' }}>
    <Icon size={Math.round(size * 0.42)} stroke={1.6} color={art.from} />
  </Box>;
  // Sized from its own width (container query units), so it reads the same as a hero card or a small thumbnail.
  return <Box className="lot-image" pos="relative" style={{ background, border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden', containerType: 'inline-size' }}>
    <Box className="grid-bg" pos="absolute" inset={0} style={{ opacity: 0.7 }} />
    <Stack h="100%" justify="space-between" gap={0} pos="relative" style={{ padding: 'clamp(10px, 7cqw, 28px)' }}>
      <span className="chip" style={{ alignSelf: 'flex-start', color: art.from, borderColor: `${art.from}55`, background: `${art.from}14`, fontSize: 'clamp(10px, 4.2cqw, 12px)' }}>{card.label}</span>
      <Box style={{ width: 'clamp(34px, 20cqw, 64px)', height: 'clamp(34px, 20cqw, 64px)', borderRadius: '28%', display: 'grid', placeItems: 'center', background: 'rgba(255,255,255,.06)', border: '1px solid rgba(255,255,255,.12)', backdropFilter: 'blur(6px)', alignSelf: 'center' }}>
        <Icon style={{ width: '50%', height: '50%' }} stroke={1.5} color={art.from} />
      </Box>
      <div>
        <Text className="serif" lh={1.1} lineClamp={2} c="dark.0" style={{ fontSize: 'clamp(13px, 9cqw, 28px)' }}>{card.big}</Text>
        <Text className="mono" c="dark.2" mt={4} style={{ fontSize: 'clamp(10px, 4cqw, 12px)' }}>{card.small}</Text>
      </div>
    </Stack>
  </Box>;
}
