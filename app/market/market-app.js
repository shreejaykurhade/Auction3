'use client';

import { Alert, Anchor, Box, Button, Container, Grid, Group, NumberInput, Progress, ScrollArea, Skeleton, Stack, Table, Tabs, Text, Title, UnstyledButton } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconBuildingStore, IconGavel, IconLayoutGrid, IconRobot } from '@tabler/icons-react';
import { Identicon, StatusChip } from '../ui/kit';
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

function Bidder({ value, hash }) {
  const agent = same(value, governedAccount);
  return <Text fz="sm"><span className="chain-address">{short(value)}</span>{agent && <Anchor href={`/market?view=agents#audit${hash ? `-${hash}` : ''}`} c="gold.4" fz="sm" title="A governed bid: see the Bloxchain account’s audit trail"> · agent</Anchor>}</Text>;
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
      <Container size="xl" pt={{ base: 28, md: 48 }} pb={80}>
        <Group justify="space-between" align="flex-end" wrap="wrap" gap="md">
          <div>
            <Title order={1} fz={{ base: 40, md: 60 }}>{titles[view]}</Title>
            <Group gap={8} mt="sm">{role ? <><span className={`chip ${role === 'agent' ? 'chip-violet' : role === 'seller' ? 'chip-gold' : 'chip-live'}`}>{ROLES[role].label}</span><Text c="dark.2" fz="sm" className="mono">{short(account)}</Text></> : <Text c="dark.2">Sign in as a buyer, seller or agent operator to take part.</Text>}</Group>
          </div>
        </Group>
        {configured && outdated && <Alert color="gold" variant="light" radius="lg" mt="lg">This site still points at an older auction contract that only takes NFTs. <Anchor href="/deploy">Deploy the new Auction3</Anchor> and set NEXT_PUBLIC_AUCTION_ADDRESS to list tokens, vault shares, editions, contracts and physical items.</Alert>}
        {!configured && <Alert color="gold" variant="light" radius="lg" mt="lg">The auction contract isn’t configured. <Anchor href="/deploy">Deploy it</Anchor> and set NEXT_PUBLIC_AUCTION_ADDRESS.</Alert>}

        <Tabs value={view} onChange={setView} keepMounted={false} mt={32} variant="pills" radius="xl" color="gold">
          <ScrollArea type="never" mb={40}><Tabs.List className="card-solid" p={5} style={{ flexWrap: 'nowrap', display: 'inline-flex', borderRadius: 999, background: 'rgba(255,255,255,.02)' }}>
            <Tabs.Tab value="auctions" leftSection={<IconGavel size={16} />}>Auction floor</Tabs.Tab>
            <Tabs.Tab value="seller" leftSection={<IconBuildingStore size={16} />}>Sell</Tabs.Tab>
            <Tabs.Tab value="formats" leftSection={<IconLayoutGrid size={16} />}>Formats</Tabs.Tab>
            <Tabs.Tab value="agents" leftSection={<IconRobot size={16} />}>Agent desk</Tabs.Tab>
          </Tabs.List></ScrollArea>

          <Tabs.Panel value="auctions">
            <Grid gutter={{ base: 40, md: 64 }}>
              <Grid.Col span={{ base: 12, md: 4, lg: 3 }}>
                <Group justify="space-between" mb="sm"><Text className="label">Lots</Text>{lots?.length ? <Text fz="xs" c="dark.3">{lots.filter((row) => lotState(row, chainTime) === 'Open').length} live</Text> : null}</Group>
                {lots === null ? <Stack gap="xs">{[1, 2, 3].map((n) => <Skeleton key={n} h={72} radius="lg" />)}</Stack>
                  : lots.length ? <Stack gap={8}>{lots.map((row) => {
                    const active = lot?.id === row.id;
                    return <UnstyledButton key={String(row.id)} onClick={() => pick(row.id)} p={10} className={active ? 'card' : 'card-hover'} style={{ borderRadius: 14, border: `1px solid ${active ? 'rgba(215,170,85,.45)' : 'transparent'}`, background: active ? 'linear-gradient(180deg, rgba(215,170,85,.10), rgba(215,170,85,.03))' : undefined }}>
                      <Group wrap="nowrap" gap="md"><LotThumb lot={row} />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <Text fz="sm" fw={500} lineClamp={1} c={active ? 'gold.2' : 'dark.0'}>{displayLotTitle(row.title)}</Text>
                          <Group gap={8} mt={4} wrap="nowrap"><StatusChip state={lotState(row, chainTime)} /><Text fz="xs" c="dark.2" className="mono tabular">{row.high ? `${row.high} pts` : `from ${row.reserve}`}</Text></Group>
                        </div></Group>
                    </UnstyledButton>;
                  })}</Stack>
                  : <Box className="card" p="lg"><Text c="dark.2" fz="sm">Nothing is listed yet.</Text><Anchor component="button" onClick={() => setView('seller')} className="link-quiet" fz="sm" ta="left" mt="sm">List the first item</Anchor></Box>}
              </Grid.Col>

              <Grid.Col span={{ base: 12, md: 8, lg: 9 }}>
                {lots === null ? <Skeleton h={460} radius="lg" /> : !lot ? null : <Grid gutter={{ base: 32, md: 48 }}>
                  <Grid.Col span={{ base: 12, lg: 6 }}>
                    <Box className="card" p={10}><AssetArt asset={lot.asset} meta={meta} title={displayLotTitle(lot.title)} physical={physicalLot} /></Box>
                    {meta.description && <Text fz="sm" c="dark.1" mt="md" maw={520}>{meta.description}</Text>}
                    {meta.attributes?.filter((a) => a.value).length > 0 && <Group gap={6} mt="sm">{meta.attributes.filter((a) => a.value).map((a) => <span key={a.trait_type} className="chip">{a.trait_type}: {a.value}</span>)}</Group>}
                  </Grid.Col>
                  <Grid.Col span={{ base: 12, lg: 6 }}>
                    <Group gap={8}><span className="chip mono">Lot {String(lot.id).padStart(3, '0')}</span><span className="chip">{assetKindLabel(lot.asset, meta, physicalLot)}</span><StatusChip state={currentState} /></Group>
                    <Title order={2} fz={{ base: 32, md: 42 }} mt={14}>{displayLotTitle(lot.title)}</Title>
                    <Text c="dark.2" mt={6}>{describeAsset(lot.asset, meta)}{meta.name ? ` · ${meta.name}` : ''}</Text>

                    <Box className="card glow-gold" p="lg" mt={28}>
                      <Grid gutter="md">
                        <Grid.Col span={6}><Text className="label">{lot.closed || currentState.startsWith('Closed') ? 'Winning bid' : 'Current bid'}</Text><Text className="mono tabular" fz={38} fw={600} lh={1.15} mt={4}>{lot.high ? `${lot.high}` : '—'}<Text span fz="md" c="dark.2"> pts</Text></Text></Grid.Col>
                        <Grid.Col span={6}><Text className="label">{currentState === 'Open' ? 'Closes in' : 'Status'}</Text>{currentState === 'Open' ? <Text className="mono tabular" fz={38} fw={600} lh={1.15} mt={4}>{clockText(seconds)}</Text> : <Text fz={22} fw={600} mt={10}>{currentState}</Text>}</Grid.Col>
                      </Grid>
                      {currentState === 'Open' && Number(lot.end - lot.startsAt) > 0 && <Progress mt="md" size="sm" radius="xl" color="gold" value={Math.min(100, Math.max(2, 100 * (1 - seconds / Number(lot.end - lot.startsAt))))} aria-label="Time elapsed" />}
                      {lot.leader !== zeroAddress && <Group justify="space-between" mt="md" pt="md" className="rule"><Text fz="sm" c="dark.2">{lot.closed ? 'Won by' : 'Leading'}</Text><Group gap={8} wrap="nowrap"><Identicon address={lot.leader} size={20} /><Bidder value={lot.leader} /></Group></Group>}
                      <Text fz="xs" c="dark.3" mt="sm">{lot.high ? `Next bid at least ${minimum} pts.` : `Opening bid ${lot.reserve} pts.`} Bids are points; settlement sends 0 ETH.</Text>
                    </Box>

                    <Stack mt={24} gap="md">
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

                    <Box className="card" p="lg" mt={28}>
                      <Text className="label" mb={6}>Bids</Text>
                      {historyError ? <Text fz="sm" c="dark.2">Bid history is unavailable right now.</Text> : !history ? <Skeleton h={80} radius="md" /> : history.length
                        ? <Stack gap={0}>{history.map((event, index) => <Group key={`${event.transactionHash}-${event.logIndex}`} justify="space-between" py={10} wrap="nowrap" style={{ borderTop: index ? '1px solid var(--line)' : undefined }}>
                          <Group gap={10} wrap="nowrap"><Identicon address={event.args.bidder} size={24} /><Bidder value={event.args.bidder} hash={event.transactionHash} />{index === 0 && <span className="chip chip-gold" style={{ height: 20 }}>Top</span>}</Group>
                          <Anchor href={`https://sepolia.etherscan.io/tx/${event.transactionHash}`} target="_blank" c="dark.0" className="mono tabular" fz="sm" fw={600}>{String(event.args.amount)} pts</Anchor>
                        </Group>)}</Stack>
                        : <Text fz="sm" c="dark.2">{lot.high ? 'No bids in the recent block range.' : 'No bids yet. The opening bid takes the lead.'}</Text>}
                    </Box>

                    <Box className="card" p="lg" mt="md">
                      <Text className="label" mb={2}>Terms</Text>
                      <Table fz="sm" verticalSpacing={9} styles={{ td: { borderColor: 'var(--line)', paddingInline: 0 } }}><Table.Tbody>
                        {rules.map(([label, value]) => <Table.Tr key={label}><Table.Td c="dark.2">{label}</Table.Td><Table.Td ta="right" className="tabular">{value}</Table.Td></Table.Tr>)}
                      </Table.Tbody></Table>
                      <Anchor href={assetHref(lot.asset)} target="_blank" className="link-quiet" fz="sm" mt="md" display="inline-block">View the asset on Etherscan</Anchor>
                    </Box>
                  </Grid.Col>
                </Grid>}
              </Grid.Col>
            </Grid>
          </Tabs.Panel>

          <Tabs.Panel value="seller"><SellerStudio initialItem={prefill} account={account} configured={configured && !outdated} busy={busy} onConnect={openSignIn} onList={list} ownLots={ownLots} onPick={pick} reader={reader} run={action} /></Tabs.Panel>
          <Tabs.Panel value="formats"><Formats /></Tabs.Panel>
          <Tabs.Panel value="agents"><Stack gap={48}><AgentDesk lots={lots ?? []} now={chainTime} /><GovernancePanel wallet={account} /></Stack></Tabs.Panel>
        </Tabs>
      </Container>
    </Box>
    <SiteFooter />
  </>;
}
