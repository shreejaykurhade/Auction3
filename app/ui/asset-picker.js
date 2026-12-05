'use client';

import { Anchor, Box, Button, Chip, Grid, Group, Image, NumberInput, Skeleton, Stack, Text, Textarea, TextInput, UnstyledButton } from '@mantine/core';
import { useEffect, useMemo, useState } from 'react';
import { formatUnits, isAddress, parseAbi, parseEventLogs, parseUnits } from 'viem';
import { ASSET_KINDS, detectAsset, holding, STANDARD } from '../../lib/assets';

export const receiptsAddress = process.env.NEXT_PUBLIC_RECEIPTS_ADDRESS?.trim();
const receiptsReady = Boolean(receiptsAddress && isAddress(receiptsAddress));
const receiptsAbi = parseAbi(['function issue(string name,string description,string image,string condition,string delivery) returns (uint256)', 'event Issued(uint256 indexed id,address indexed issuer)']);
const metaAbi = parseAbi(['function tokenURI(uint256) view returns (string)', 'function uri(uint256) view returns (string)']);
const approvalAbi = parseAbi([
  'function approve(address spender,uint256 value) returns (bool)',
  'function allowance(address owner,address spender) view returns (uint256)',
  'function getApproved(uint256 id) view returns (address)',
  'function isApprovedForAll(address owner,address operator) view returns (bool)',
  'function setApprovalForAll(address operator,bool approved)',
  'function owner() view returns (address)',
  'function transferOwnership(address newOwner)',
  'function reserveOwnership(address target)',
  'function ownershipReservedBy(address target) view returns (address)',
]);
const same = (a, b) => Boolean(a && b && a.toLowerCase() === b.toLowerCase());
const gateway = (url) => url?.startsWith('ipfs://') ? `https://ipfs.io/ipfs/${url.slice(7)}` : url;
const cleanField = (value) => value.replace(/["\\\u0000-\u001f]/g, '');

async function readMetadata(reader, token, id, standard) {
  try {
    let uri = await reader.readContract({ address: token, abi: metaAbi, functionName: standard === STANDARD.ERC1155 ? 'uri' : 'tokenURI', args: [BigInt(id)] });
    uri = uri.replace('{id}', BigInt(id).toString(16).padStart(64, '0'));
    const json = uri.startsWith('data:application/json;base64,') ? JSON.parse(atob(uri.split(',')[1])) : uri.startsWith('data:application/json,') ? JSON.parse(decodeURIComponent(uri.split(',')[1])) : await fetch(gateway(uri), { signal: AbortSignal.timeout(6000) }).then((r) => r.json());
    return { name: json.name, image: gateway(json.image) };
  } catch { return {}; }
}

/** Approvals so `spender` (an auction contract) can pull the asset when the sale opens. */
export async function prepareAsset({ reader, write, asset, owner, spender }) {
  const at = { address: asset.token, abi: approvalAbi };
  if (asset.standard === STANDARD.ERC721) {
    const [approved, all] = await Promise.all([reader.readContract({ ...at, functionName: 'getApproved', args: [asset.id] }), reader.readContract({ ...at, functionName: 'isApprovedForAll', args: [owner, spender] })]);
    if (!same(approved, spender) && !all) await write('approve', [spender, asset.id], asset.token, approvalAbi);
  } else if (asset.standard === STANDARD.ERC20) {
    const allowance = await reader.readContract({ ...at, functionName: 'allowance', args: [owner, spender] });
    if (allowance < asset.amount) await write('approve', [spender, asset.amount], asset.token, approvalAbi);
  } else if (asset.standard === STANDARD.ERC1155) {
    if (!await reader.readContract({ ...at, functionName: 'isApprovedForAll', args: [owner, spender] })) await write('setApprovalForAll', [spender, true], asset.token, approvalAbi);
  } else {
    const current = await reader.readContract({ ...at, functionName: 'owner' });
    if (same(current, spender)) return;
    if (!same(current, owner)) throw new Error('Your wallet isn’t the owner of that contract.');
    if (!same(await reader.readContract({ address: spender, abi: approvalAbi, functionName: 'ownershipReservedBy', args: [asset.token] }), owner)) await write('reserveOwnership', [asset.token], spender, approvalAbi);
    await write('transferOwnership', [spender], asset.token, approvalAbi);
  }
}

function Preview({ image, lines }) {
  return <Group gap="md" wrap="nowrap" align="flex-start" py="sm" className="rule">
    {image && <Box w={72} h={72} bg="var(--paper-deep)" style={{ flexShrink: 0 }}><Image src={image} alt="" w={72} h={72} fit="cover" /></Box>}
    <Stack gap={2}>{lines.filter(Boolean).map((line, index) => <Text key={index} fz="sm" c={index ? 'dark.2' : 'dark.0'}>{line}</Text>)}</Stack>
  </Group>;
}

/**
 * Lets a seller choose anything they own: an NFT, a physical item (minted as a receipt), tokens,
 * vault shares, ERC-1155 editions or a contract they own.
 * template: describe the batch market (which collection or token, and how many per order) instead of one owned item.
 */
export default function AssetPicker({ account, reader, run, busy, template = false, kinds = ASSET_KINDS.map((k) => k.id), initial, onChange }) {
  const [kind, setKind] = useState(initial?.kind ?? kinds[0]);
  const [token, setToken] = useState(initial?.token ?? '');
  const [id, setId] = useState(initial?.id ?? '');
  const [amount, setAmount] = useState('');
  const [info, setInfo] = useState(null);
  const [owned, setOwned] = useState(null);
  const [meta, setMeta] = useState({});
  const [inventory, setInventory] = useState(null);
  const [item, setItem] = useState({ name: '', description: '', image: '', condition: '', delivery: '' });
  useEffect(() => { if (initial) { setKind(initial.kind ?? 'nft'); setToken(initial.token); setId(initial.id ?? ''); } }, [initial]);
  const spec = ASSET_KINDS.find((entry) => entry.id === kind);
  const physical = kind === 'physical';

  useEffect(() => {
    if (!account || template) return;
    const controller = new AbortController();
    fetch(`/api/inventory?account=${account}`, { signal: controller.signal }).then((r) => r.json()).then((result) => setInventory(result)).catch(() => {});
    return () => controller.abort();
  }, [account, template]);

  // Detect the contract type as soon as a valid address is entered.
  useEffect(() => {
    setInfo(null); setMeta({});
    if (!isAddress(token)) return;
    let live = true;
    detectAsset(reader, token).then((result) => { if (live) setInfo(result); }).catch(() => live && setInfo({ kind: null, error: 'Couldn’t read that contract.' }));
    return () => { live = false; };
  }, [token, reader]);

  const standard = physical ? STANDARD.ERC721 : spec.standard;
  const mismatch = info?.kind && !physical && (info.standard !== standard || (kind === 'vault' && info.kind !== 'vault'));
  const needsId = standard === STANDARD.ERC1155 || (standard === STANDARD.ERC721 && !template);
  const fungible = standard === STANDARD.ERC20 || standard === STANDARD.ERC1155;

  useEffect(() => {
    setOwned(null);
    if (template || !info?.kind || mismatch || !account || (needsId && !/^\d+$/.test(id))) return;
    let live = true;
    holding(reader, token, info, account, id).then((value) => live && setOwned(value));
    if (needsId) readMetadata(reader, token, id, standard).then((value) => live && setMeta(value));
    return () => { live = false; };
  }, [info, id, account, token, template, mismatch, needsId, standard, reader]);

  const asset = useMemo(() => {
    if (!info?.kind || mismatch) return null;
    try {
      const units = fungible ? (standard === STANDARD.ERC20 ? parseUnits(String(amount || '0'), info.decimals ?? 18) : BigInt(amount || 0)) : 1n;
      if (fungible && units <= 0n) return null;
      if (needsId && !/^\d+$/.test(id)) return null;
      return { standard, token, id: needsId ? BigInt(id) : 0n, amount: units };
    } catch { return null; }
  }, [info, mismatch, fungible, standard, amount, needsId, id, token]);

  const enough = template || (asset && owned !== null && owned >= asset.amount);
  const suggestedTitle = !asset ? '' : standard === STANDARD.ERC721 ? (meta.name || `${info.name ?? 'Token'} #${asset.id}`)
    : standard === STANDARD.ERC20 ? `${amount} ${info.symbol ?? ''}${kind === 'vault' ? ' vault shares' : ''}`.trim()
    : standard === STANDARD.ERC1155 ? `${amount} × ${meta.name || `${info.name ?? 'Edition'} #${asset.id}`}` : `${info.name ?? 'Contract'}: owner rights`;

  useEffect(() => { onChange?.(asset && enough ? { asset, physical, title: physical ? item.name || suggestedTitle : suggestedTitle, image: meta.image } : null); }, [asset, enough, physical, suggestedTitle, meta.image, item.name]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = (next) => { setKind(next); setToken(''); setId(''); setAmount(''); setInfo(null); };
  const fromWallet = (entry) => {
    setKind(entry.kind); setToken(entry.token); setId(entry.kind === 'token' ? '' : entry.id);
    setAmount(entry.kind === 'token' ? formatUnits(BigInt(entry.balance), entry.decimals) : entry.kind === 'edition' ? entry.balance : '');
  };
  const walletItems = (inventory?.items ?? []).filter((entry) => kinds.includes(entry.kind) || (entry.kind === 'token' && kinds.includes('vault')));

  async function mintReceipt() {
    await run(async (write) => {
      const fields = Object.fromEntries(Object.entries(item).map(([key, value]) => [key, cleanField(value.trim())]));
      if (!fields.name) throw new Error('Give the item a name.');
      const hash = await write('issue', [fields.name, fields.description, fields.image, fields.condition, fields.delivery], receiptsAddress, receiptsAbi);
      const receipt = await reader.getTransactionReceipt({ hash });
      const [issued] = parseEventLogs({ abi: receiptsAbi, logs: receipt.logs, eventName: 'Issued' });
      setToken(receiptsAddress); setId(String(issued.args.id));
      setMeta({ name: fields.name, image: fields.image || undefined });
      return hash;
    });
  }

  return <Stack gap="lg">
    <Group gap={6}>{kinds.map((entry) => { const label = ASSET_KINDS.find((k) => k.id === entry).label; return <UnstyledButton key={entry} onClick={() => choose(entry)} px={14} py={8} fz="sm" c={kind === entry ? 'dark.9' : 'dark.1'} bg={kind === entry ? 'gold.5' : 'transparent'} style={{ border: `1px solid ${kind === entry ? 'var(--gold)' : 'var(--line)'}`, transition: 'all .15s' }}>{label}</UnstyledButton>; })}</Group>
    <Text fz="sm" c="dark.2" mt={-6}>{template && kind === 'nft' ? 'Sellers each put in one token from this collection.' : template && fungible ? 'Each sell order puts in this many units.' : spec.hint}</Text>

    {!template && !physical && walletItems.length > 0 && <Box>
      <Text fz="xs" c="dark.2" mb={6}>In your wallet</Text>
      <Group gap={6}>{walletItems.slice(0, 18).map((entry) => <Chip key={`${entry.token}-${entry.id}`} size="xs" radius={2} variant="outline" checked={same(entry.token, token) && (entry.kind === 'token' || entry.id === id)} onChange={() => fromWallet(entry)}>{entry.kind === 'token' ? `${Number(formatUnits(BigInt(entry.balance), entry.decimals)).toLocaleString(undefined, { maximumFractionDigits: 4 })} ${entry.symbol}` : `${entry.title}${entry.kind === 'edition' ? ` ×${entry.balance}` : ` #${entry.id}`}`}</Chip>)}</Group>
    </Box>}
    {!template && !physical && account && inventory === null && <Skeleton h={22} w={260} />}

    {physical && !(token && id) && (receiptsReady ? <Stack gap="md">
      <TextInput label="What is it?" placeholder="1960s Omega Seamaster, steel, 34 mm" maxLength={80} value={item.name} onChange={(e) => setItem({ ...item, name: e.target.value })} required />
      <Textarea label="Description" placeholder="Provenance, what's included, any flaws" maxLength={600} autosize minRows={2} value={item.description} onChange={(e) => setItem({ ...item, description: e.target.value })} />
      <Grid><Grid.Col span={{ base: 12, sm: 6 }}><TextInput label="Condition" placeholder="Serviced 2025, light wear" maxLength={120} value={item.condition} onChange={(e) => setItem({ ...item, condition: e.target.value })} /></Grid.Col>
        <Grid.Col span={{ base: 12, sm: 6 }}><TextInput label="Delivery" placeholder="Insured post from Berlin, or pickup" maxLength={200} value={item.delivery} onChange={(e) => setItem({ ...item, delivery: e.target.value })} /></Grid.Col></Grid>
      <TextInput label="Photo URL" placeholder="https:// or ipfs://" maxLength={300} value={item.image} onChange={(e) => setItem({ ...item, image: e.target.value })} />
      <Group gap="lg"><Button variant="outline" color="gray" c="dark.0" loading={busy} disabled={!item.name.trim()} onClick={mintReceipt}>Mint the receipt</Button><Text fz="sm" c="dark.2">Stored onchain. You pay gas only.</Text></Group>
    </Stack> : <Text fz="sm" c="dark.1">The receipts contract isn’t deployed for this site yet. <Anchor href="/deploy" fz="sm">Deploy ItemReceipts</Anchor>, or paste an existing receipt below.</Text>)}

    {(!physical || !receiptsReady || (token && id)) && <Grid>
      <Grid.Col span={{ base: 12, sm: needsId || fungible ? 7 : 12 }}><TextInput label={kind === 'contract' ? 'Contract address' : kind === 'token' || kind === 'vault' ? 'Token address' : 'Contract address'} placeholder="0x…" value={token} onChange={(e) => setToken(e.target.value.trim())} classNames={{ input: 'chain-address' }} readOnly={physical && receiptsReady} /></Grid.Col>
      {needsId && <Grid.Col span={{ base: 6, sm: fungible ? 2 : 5 }}><TextInput label="Token ID" inputMode="numeric" value={id} onChange={(e) => setId(e.target.value.replace(/\D/g, ''))} readOnly={physical && receiptsReady} /></Grid.Col>}
      {fungible && <Grid.Col span={{ base: 6, sm: needsId ? 3 : 5 }}><NumberInput label={template ? 'Units per order' : 'Amount'} min={0} allowDecimal={standard === STANDARD.ERC20} value={amount} onChange={(value) => setAmount(String(value))} thousandSeparator="," /></Grid.Col>}
    </Grid>}

    {info?.error && <Text fz="sm" c="red.4">{info.error}</Text>}
    {mismatch && <Text fz="sm" c="gold.4">That address is {ASSET_KINDS.find((k) => k.id === info.kind)?.label.toLowerCase() ?? 'something else'}. <UnstyledButton fz="sm" c="gold.3" td="underline" onClick={() => setKind(info.kind)}>Switch to {ASSET_KINDS.find((k) => k.id === info.kind)?.label}</UnstyledButton></Text>}
    {info?.kind && !mismatch && <Preview image={meta.image} lines={[
      suggestedTitle || info.name || 'Contract found',
      kind === 'vault' && info.underlyingSymbol ? `ERC-4626 vault over ${info.underlyingSymbol}` : info.symbol ? `${info.name ?? ''} (${info.symbol})` : info.name,
      kind === 'contract' && info.owner ? `Current owner ${info.owner.slice(0, 6)}…${info.owner.slice(-4)}${same(info.owner, account) ? ' (you)' : ''}` : null,
      !template && owned !== null && (standard === STANDARD.ERC20 ? `You hold ${formatUnits(owned, info.decimals ?? 18)} ${info.symbol ?? ''}` : standard === STANDARD.ERC1155 ? `You hold ${owned}` : owned ? 'You own it' : 'Your wallet doesn’t own this'),
      !template && asset && owned !== null && owned < asset.amount && standard !== STANDARD.ERC721 && standard !== STANDARD.Ownership ? 'That is more than you hold.' : null,
    ]} />}
  </Stack>;
}
