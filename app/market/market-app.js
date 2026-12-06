'use client';

import { Alert, Anchor, Box, Button, Container, Grid, Group, Image, NumberInput, ScrollArea, Skeleton, Stack, Table, Tabs, Text, Title, UnstyledButton } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { createPublicClient, createWalletClient, custom, http, isAddress, parseAbi, zeroAddress } from 'viem';
import { sepolia } from 'viem/chains';
import { auctionAbi, displayLotTitle, isPhysicalLot, physicalLotPrefix } from '../../lib/auction';
import { governedAccount } from '../../lib/governance';
import AgentDesk from '../agent-desk';
import Formats from '../formats';
import GovernancePanel from '../governance-panel';
import SellerStudio from '../seller-studio';
import { prepareAsset } from '../ui/asset-picker';
import { describeAsset } from '../../lib/assets';
import { AssetArt, assetHref, assetKindLabel, useAssetMeta } from '../ui/asset-view';
import { SiteFooter, SiteHeader } from '../ui/chrome';
import { ROLES, useSession } from '../ui/session';

const address = process.env.NEXT_PUBLIC_AUCTION_ADDRESS?.trim();
const reader = createPublicClient({ chain: sepolia, transport: http(process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL?.trim() || undefined) });
const short = (value) => `${value.slice(0, 6)}…${value.slice(-4)}`;
const same = (a, b) => Boolean(a && b && a.toLowerCase() === b.toLowerCase());
const views = ['auctions', 'seller', 'formats', 'agents'];
const titles = { auctions: 'Auction floor', seller: 'Sell an item', formats: 'Market formats', agents: 'Agent desk' };
function clockText(seconds) {
  const hours = Math.floor(seconds / 3600);
  return `${String(hours).padStart(2, '0')}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}
function lotState(lot, now) {
  if (lot.cancelled) return 'Cancelled';
  if (lot.closed) return lot.high ? 'Sold' : 'Returned';
  if (lot.awaitingStart) return 'Not yet open';
  return lot.end <= now ? 'Closed, awaiting settlement' : 'Open';
}

async function wallet(expected) {
  if (!window.ethereum) throw new Error('Open Auction3 in a browser with a wallet such as MetaMask.');
  const client = createWalletClient({ chain: sepolia, transport: custom(window.ethereum) });
  const [account] = await client.requestAddresses();
  if (!same(account, expected)) throw new Error(`Your wallet is on ${short(account)}, but you signed in as ${short(expected)}. Switch back, or sign in again.`);
  if (await client.getChainId() !== sepolia.id) await client.switchChain({ id: sepolia.id });
  return { client, account };
}

function LotThumb({ lot }) {
  const meta = useAssetMeta(reader, lot.asset);
  return <Box w={52} h={52} style={{ flexShrink: 0 }}><AssetArt asset={lot.asset} meta={meta} title={displayLotTitle(lot.title)} size={52} physical={isPhysicalLot(lot.title)} /></Box>;
}

function Bidder({ value }) {
  const agent = same(value, governedAccount);
  return <Text fz="sm"><span className="chain-address">{short(value)}</span>{agent && <Text span c="gold.4" fz="sm"> · agent</Text>}</Text>;
}

export default function MarketApp() {
  const params = useSearchParams();
  const { account, role, openSignIn } = useSession();
  const [lots, setLots] = useState(null);
  const [selected, select] = useState(null);
  const [busy, setBusy] = useState(false);
  const [amount, setAmount] = useState('');
  const [now, setNow] = useState(0);
  const [view, setView] = useState(views.includes(params.get('view')) ? params.get('view') : 'auctions');
  const [prefill, setPrefill] = useState(null);
  const [history, setHistory] = useState(null);
  const [historyError, setHistoryError] = useState(false);
  const [outdated, setOutdated] = useState(false);
  const configured = Boolean(address && isAddress(address));

  const refresh = useCallback(async () => {
    if (!configured) { setLots([]); return; }
    const count = await reader.readContract({ address, abi: auctionAbi, functionName: 'count' });
    const ids = Array.from({ length: Number(count > 12n ? 12n : count) }, (_, i) => count - BigInt(i));
    const read = (id) => reader.readContract({ address, abi: auctionAbi, functionName: 'getLot', args: [id] });
    try {
      setLots(await Promise.all(ids.map(async (id) => ({ id, ...await read(id) }))));
      setOutdated(false);
    } catch (error) {
      // An older Auction3 (NFT-only lots) answers count() but its getLot layout doesn't decode.
      if (error?.name !== 'ContractFunctionExecutionError' || error.walk?.((e) => ['HttpRequestError', 'TimeoutError', 'RpcRequestError'].includes(e.name))) throw error;
      setOutdated(true);
      setLots([]);
    }
  }, [configured]);
  useEffect(() => {
    const update = () => refresh().catch(() => notifications.show({ id: 'read-error', color: 'red', title: 'Couldn’t reach Sepolia', message: 'Retrying in a few seconds.' }));
    update();
    setNow(Date.now());
    const clock = setInterval(() => setNow(Date.now()), 1000);
    const poll = setInterval(update, 6000);
    return () => { clearInterval(clock); clearInterval(poll); };
  }, [refresh]);
  useEffect(() => {
    const collection = params.get('collection');
    const id = params.get('token');
    if (isAddress(collection ?? '') && /^\d{1,78}$/.test(id ?? '')) {
      setPrefill({ collection, id, title: (params.get('title') || `Collectible #${id}`).slice(0, 100) });
      setView('seller');
    }
  }, [params]);
  useEffect(() => { if (role && !params.get('view') && !params.get('collection')) setView(ROLES[role].view); }, [role, params]);

  const lot = lots?.find((row) => row.id === selected) ?? lots?.[0];
  const chainTime = BigInt(Math.floor(now / 1000));
  const seconds = lot ? Math.max(0, Number(lot.end - chainTime)) : 0;
  const currentState = lot ? lotState(lot, chainTime) : '';
  const seller = same(account, lot?.seller);
  const operator = same(account, lot?.sellerAgent);
  const ownLots = (lots ?? []).filter((entry) => same(account, entry.seller));
  const lotId = lot?.id;
  const highBid = lot?.high;
  const physicalLot = Boolean(lot && isPhysicalLot(lot.title));
  const meta = useAssetMeta(reader, lot?.asset);
  const minimum = lot ? (lot.high ? lot.high + lot.increment : lot.reserve) : 0n;
  useEffect(() => {
    if (lotId === undefined) return;
    let current = true;
    setHistory(null);
    setHistoryError(false);
    if (highBid === 0n) { setHistory([]); return; }
    reader.getBlockNumber().then((block) => reader.getContractEvents({ address, abi: auctionAbi, eventName: 'BidAccepted', args: { id: lotId }, fromBlock: block > 5000n ? block - 5000n : 0n, toBlock: block })).then((events) => {
      if (current) setHistory(events.reverse().slice(0, 10));
    }).catch(() => { if (current) setHistoryError(true); });
    return () => { current = false; };
  }, [lotId, highBid]);

  async function action(fn) {
    if (!account) { openSignIn(); return; }
    setBusy(true);
    try {
      const connection = await wallet(account);
      const write = async (functionName, args, target = address, abi = auctionAbi) => {
        const hash = await connection.client.writeContract({ account: connection.account, address: target, abi, functionName, args, value: 0n });
        notifications.show({ id: hash, loading: true, title: 'Waiting for confirmation', message: 'Submitted to Sepolia.', autoClose: false });
        const receipt = await reader.waitForTransactionReceipt({ hash });
        notifications.hide(hash);
        if (receipt.status !== 'success') throw new Error('The transaction reverted.');
        return hash;
      };
      const hash = await fn(write, connection.account);
      if (hash) notifications.show({ color: 'sage', title: 'Confirmed', message: <Anchor href={`https://sepolia.etherscan.io/tx/${hash}`} target="_blank" fz="sm">View on Etherscan</Anchor> });
      await refresh();
    } catch (error) { notifications.show({ color: 'red', title: 'Not completed', message: error.shortMessage ?? error.message }); }
    finally { setBusy(false); }
  }

  function list(fields, minutes, mode, picked) {
    action(async (write, sender) => {
      if (!picked) throw new Error('Choose what you’re selling first.');
      const name = displayLotTitle(String(fields.get('title')).trim());
      const title = picked.physical ? physicalLotPrefix + name : name;
      const opening = BigInt(fields.get('opening'));
      const increment = BigInt(fields.get('step'));
      const agent = mode === 'agent' ? String(fields.get('agent')).trim() : zeroAddress;
      if (!isAddress(agent) || (mode === 'agent' && (same(agent, zeroAddress) || same(agent, sender)))) throw new Error('Use a separate wallet address for the seller agent.');
      if (!name || new TextEncoder().encode(title).length > 100) throw new Error('Use a shorter title. It has to fit in 100 bytes.');
      const limit = (1n << 128n) - 1n;
      if (opening < 1n || opening > limit || increment < 1n || increment > limit) throw new Error('The opening bid and increment are out of range.');
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > 43200) throw new Error('Choose a duration between 1 minute and 30 days.');
      const window = Number(fields.get('window'));
      const maxExtension = window ? Number(fields.get('maxExtension')) * 60 : 0;
      await prepareAsset({ reader, write, asset: picked.asset, owner: sender, spender: address });
      return write('createManagedLot', [picked.asset, title, BigInt(minutes) * 60n, opening, increment, agent, window, maxExtension]);
    });
  }

  function pick(id) { select(id); setAmount(''); setView('auctions'); }
  const rules = lot ? [['Opening bid', `${lot.reserve} pts`], ['Minimum raise', `${lot.increment} pts`], ['Duration', clockText(Number(lot.duration))], ['Late-bid extension', lot.extensionWindow ? `${lot.extensionWindow}s, up to ${lot.awaitingStart ? Number(lot.hardEnd) : Number(lot.hardEnd - lot.startsAt - lot.duration)}s` : 'Off'], ['Seller', short(lot.seller)], ['Seller agent', lot.sellerAgent === zeroAddress ? 'None' : short(lot.sellerAgent)]] : [];

  return <>
    <SiteHeader />
    <Box component="main" mih="80vh">
      <Container size="xl" pt={{ base: 32, md: 56 }} pb={80}>
        <Title order={1} fz={{ base: 44, md: 72 }} style={{ letterSpacing: '-0.03em' }}>{titles[view]}</Title>
        <Text c="dark.2" mt="sm">{role ? `Signed in as ${ROLES[role].label.toLowerCase()}, ${short(account)}.` : 'Sign in as a buyer, seller or agent operator to take part.'}</Text>
        {configured && outdated && <Alert color="gold" variant="outline" mt="lg">This site still points at an older auction contract that only takes NFTs. <Anchor href="/deploy">Deploy the new Auction3</Anchor> and set NEXT_PUBLIC_AUCTION_ADDRESS to list tokens, vault shares, editions, contracts and physical items.</Alert>}
        {!configured && <Alert color="gold" variant="outline" mt="lg">The auction contract isn’t configured. <Anchor href="/deploy">Deploy it</Anchor> and set NEXT_PUBLIC_AUCTION_ADDRESS.</Alert>}

        <Tabs value={view} onChange={setView} keepMounted={false} mt={40} color="gold" styles={{ list: { '--tab-border-color': 'var(--line)' }, tab: { fontSize: 15, paddingInline: 0, marginRight: 32 } }}>
          <ScrollArea type="never" mb={48}><Tabs.List style={{ flexWrap: 'nowrap' }}>
            <Tabs.Tab value="auctions">Auction floor</Tabs.Tab>
            <Tabs.Tab value="seller">Sell</Tabs.Tab>
            <Tabs.Tab value="formats">Formats</Tabs.Tab>
            <Tabs.Tab value="agents">Agent desk</Tabs.Tab>
          </Tabs.List></ScrollArea>

          <Tabs.Panel value="auctions">
            <Grid gutter={{ base: 40, md: 64 }}>
              <Grid.Col span={{ base: 12, md: 4, lg: 3 }}>
                <Text fz="sm" c="dark.2" mb="sm">Lots</Text>
                {lots === null ? <Stack gap="xs">{[1, 2, 3].map((n) => <Skeleton key={n} h={64} />)}</Stack>
                  : lots.length ? <Stack gap={0}>{lots.map((row) => {
                    const active = lot?.id === row.id;
                    return <UnstyledButton key={String(row.id)} onClick={() => pick(row.id)} py={12} style={{ borderTop: '1px solid var(--line)', opacity: active ? 1 : 0.62, transition: 'opacity .2s' }}>
                      <Group wrap="nowrap" gap="md"><LotThumb lot={row} />
                        <div style={{ minWidth: 0 }}><Text fz="sm" lineClamp={1} c={active ? 'gold.3' : undefined}>{displayLotTitle(row.title)}</Text><Text fz="xs" c="dark.2">{lotState(row, chainTime)}</Text></div></Group>
                    </UnstyledButton>;
                  })}</Stack>
                  : <Stack gap="sm"><Text c="dark.2" fz="sm">Nothing is listed yet.</Text><Anchor component="button" onClick={() => setView('seller')} className="link-quiet" fz="sm" ta="left">List the first item</Anchor></Stack>}
              </Grid.Col>

              <Grid.Col span={{ base: 12, md: 8, lg: 9 }}>
                {lots === null ? <Skeleton h={460} /> : !lot ? null : <Grid gutter={{ base: 32, md: 56 }}>
                  <Grid.Col span={{ base: 12, lg: 6 }}>
                    <AssetArt asset={lot.asset} meta={meta} title={displayLotTitle(lot.title)} physical={physicalLot} />
                    {meta.description && <Text fz="sm" c="dark.1" mt="md" maw={520}>{meta.description}</Text>}
                    {meta.attributes?.filter((a) => a.value).map((a) => <Text key={a.trait_type} fz="sm" c="dark.2" mt={4}>{a.trait_type}: {a.value}</Text>)}
                  </Grid.Col>
                  <Grid.Col span={{ base: 12, lg: 6 }}>
                    <Text className="label">Lot {String(lot.id).padStart(3, '0')} · {assetKindLabel(lot.asset, meta, physicalLot)}</Text>
                    <Title order={2} fz={{ base: 34, md: 44 }} mt={8} style={{ letterSpacing: '-0.02em' }}>{displayLotTitle(lot.title)}</Title>
                    <Text c="dark.2" mt={4}>{describeAsset(lot.asset, meta)}{meta.name ? ` · ${meta.name}` : ''}</Text>

                    <Grid mt={36} gutter={0} className="rule">
                      <Grid.Col span={6} pt="md"><Text className="label">{lot.closed || currentState.startsWith('Closed') ? 'Winning bid' : 'Current bid'}</Text><Text className="serif tabular" fz={40} lh={1.1}>{lot.high ? `${lot.high}` : '—'}<Text span fz="md" c="dark.2"> pts</Text></Text></Grid.Col>
                      <Grid.Col span={6} pt="md"><Text className="label">{currentState === 'Open' ? 'Closes in' : 'Status'}</Text><Text className={currentState === 'Open' ? 'serif tabular' : 'serif'} fz={currentState === 'Open' ? 40 : 24} lh={1.1} mt={currentState === 'Open' ? 0 : 8}>{currentState === 'Open' ? clockText(seconds) : currentState}</Text></Grid.Col>
                    </Grid>
                    {lot.leader !== zeroAddress && <Group justify="space-between" mt="md" pt="md" className="rule"><Text fz="sm" c="dark.2">{lot.closed ? 'Won by' : 'Leading'}</Text><Bidder value={lot.leader} /></Group>}

                    <Stack mt={32} gap="md">
                      {physicalLot && <Text fz="sm" c="dark.2">The seller ships this item or arranges pickup with the winner. Auction3 transfers the receipt only.</Text>}
                      {currentState === 'Open' && !account && <Button size="lg" onClick={openSignIn}>Sign in to bid</Button>}
                      {currentState === 'Open' && account && !seller && !operator && !same(account, lot.leader) && <form onSubmit={(event) => { event.preventDefault(); action((write) => write('bidManually', [lot.id, BigInt(amount)])); }}>
                        <Group align="flex-end" gap="sm" wrap="nowrap"><NumberInput label={`Your bid, at least ${minimum} pts`} min={Number(minimum)} allowDecimal={false} value={amount} onChange={(value) => setAmount(String(value))} required size="lg" style={{ flex: 1 }} />
                          <Button type="submit" size="lg" loading={busy}>Bid</Button></Group></form>}
                      {currentState === 'Open' && (seller || operator) && <Text fz="sm" c="dark.2">This is your lot, so you can watch it but not bid on it.</Text>}
                      {currentState === 'Open' && same(account, lot.leader) && <Text c="sage.4">You’re the highest bidder.</Text>}
                      <Group gap="sm">
                        {currentState === 'Not yet open' && (seller || operator) && <Button loading={busy} onClick={() => action((write) => write('activateLot', [lot.id]))}>Open bidding</Button>}
                        {currentState.startsWith('Closed') && <Button loading={busy} onClick={() => action((write) => write('settle', [lot.id]))}>{lot.high ? 'Settle and deliver' : 'Return to seller'}</Button>}
                        {seller && !lot.closed && !lot.high && <Button variant="outline" color="gray" c="dark.0" loading={busy} onClick={() => action((write) => write('cancelLot', [lot.id]))}>Withdraw lot</Button>}
                      </Group>
                    </Stack>

                    <Text fz="sm" c="dark.2" mt={48} mb={4}>Terms</Text>
                    <Table fz="sm" verticalSpacing={9} styles={{ td: { borderColor: 'var(--line)', paddingInline: 0 } }}><Table.Tbody>
                      {rules.map(([label, value]) => <Table.Tr key={label}><Table.Td c="dark.2">{label}</Table.Td><Table.Td ta="right" className="tabular">{value}</Table.Td></Table.Tr>)}
                    </Table.Tbody></Table>
                    <Anchor href={assetHref(lot.asset)} target="_blank" className="link-quiet" fz="sm" mt="md" display="inline-block">View the asset on Etherscan</Anchor>

                    <Text fz="sm" c="dark.2" mt={48} mb={4}>Bids</Text>
                    {historyError ? <Text fz="sm" c="dark.2">Bid history is unavailable right now.</Text> : !history ? <Skeleton h={80} /> : history.length
                      ? <Table fz="sm" verticalSpacing={9} styles={{ td: { borderColor: 'var(--line)', paddingInline: 0 } }}><Table.Tbody>{history.map((event) => <Table.Tr key={`${event.transactionHash}-${event.logIndex}`}><Table.Td><Bidder value={event.args.bidder} /></Table.Td><Table.Td ta="right"><Anchor href={`https://sepolia.etherscan.io/tx/${event.transactionHash}`} target="_blank" c="dark.0" className="tabular">{String(event.args.amount)} pts</Anchor></Table.Td></Table.Tr>)}</Table.Tbody></Table>
                      : <Text fz="sm" c="dark.2">{lot.high ? 'No bids in the recent block range.' : 'No bids yet.'}</Text>}
                  </Grid.Col>
                </Grid>}
              </Grid.Col>
            </Grid>
          </Tabs.Panel>

          <Tabs.Panel value="seller"><SellerStudio initialItem={prefill} account={account} configured={configured && !outdated} busy={busy} onConnect={openSignIn} onList={list} ownLots={ownLots} onPick={pick} reader={reader} run={action} /></Tabs.Panel>
          <Tabs.Panel value="formats"><Formats /></Tabs.Panel>
          <Tabs.Panel value="agents"><Stack gap={96}><AgentDesk lots={lots ?? []} now={chainTime} /><GovernancePanel wallet={account} /></Stack></Tabs.Panel>
        </Tabs>
      </Container>
    </Box>
    <SiteFooter />
  </>;
}
