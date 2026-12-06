'use client';

import { Anchor, Box, Button, Grid, Group, NumberInput, SegmentedControl, Stack, Table, Text, TextInput, UnstyledButton } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useCallback, useEffect, useState } from 'react';
import { createPublicClient, createWalletClient, custom, http, isAddress, zeroAddress, zeroHash } from 'viem';
import { sepolia } from 'viem/chains';
import { emptyAsset, STANDARD, describeAsset } from '../lib/assets';
import { displayLotTitle, isPhysicalLot, physicalLotPrefix } from '../lib/auction';
import { clearBatch, formatIds, formatsAbi, marketPhase, predictionOptions, sealedCommitment } from '../lib/formats';
import AssetPicker, { prepareAsset } from './ui/asset-picker';
import { AssetArt, assetHref, assetKindLabel, useAssetMeta } from './ui/asset-view';
import { useSession } from './ui/session';

const contract = process.env.NEXT_PUBLIC_FORMATS_ADDRESS?.trim();
const configured = Boolean(contract && isAddress(contract));
const reader = createPublicClient({ chain: sepolia, transport: http(process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL?.trim() || undefined) });
const short = (value) => `${value.slice(0, 6)}…${value.slice(-4)}`;
const same = (a, b) => Boolean(a && b && a.toLowerCase() === b.toLowerCase());
const tableStyles = { td: { borderColor: 'var(--line)', paddingInline: 0 } };

const formats = {
  dutch: {
    name: 'Dutch', kind: 0,
    rule: 'The price starts high and falls every second until someone accepts it. The first buyer wins at that moment’s price.',
    steps: ['You set a starting price, a floor and how long the fall takes.', 'Your asset goes into escrow and the price starts dropping.', 'The first buyer to accept takes it at the current price. If nobody does, it comes back to you.'],
    fit: 'Good when you want a quick sale and a price set by demand: a block of tokens, a vault position, a single NFT.',
    kinds: ['nft', 'physical', 'token', 'vault', 'edition', 'contract'],
  },
  sealed: {
    name: 'Sealed bid', kind: 1,
    rule: 'Bidders lock in a hidden bid. When bidding closes everyone reveals, and the highest revealed bid wins.',
    steps: ['You set a reserve, a bidding window and a reveal window.', 'Bidders submit a hash of their bid, so nobody can see or react to it.', 'After the reveal window, the highest valid bid wins and the asset settles.'],
    fit: 'Good for one valuable item where bidders shouldn’t see each other: admin rights to a protocol, a rare watch, a premium domain.',
    kinds: ['nft', 'physical', 'contract', 'token', 'vault', 'edition'],
  },
  batch: {
    name: 'Batch', kind: 2,
    rule: 'Buy and sell orders collect over a window. At the close, every matched buyer and seller trades at one shared price.',
    steps: ['You choose the asset everyone trades: a collection, a token lot size or an edition.', 'Sellers put in units with an asking price; buyers place bids.', 'At the close, matching orders trade at a single price and the rest are returned.'],
    fit: 'Good for many identical units: tickets, editions, token lots, any NFT from one collection.',
    kinds: ['edition', 'token', 'vault', 'nft'],
  },
  prediction: {
    name: 'Prediction', kind: 3,
    rule: 'A question with two or three outcomes. Each wallet makes one free pick. No stake, no payout. The creator posts the result after the close.',
    steps: ['Write a question with an outcome that will be clear by a set time.', 'Anyone can make one pick while it’s open. Picks are public and onchain.', 'After the close you post the result, and the record shows who called it.'],
    fit: 'Use it to gauge interest before a sale, or to ask anything with a clear answer: will a lot clear its reserve, will a vote pass, who wins a match.',
    kinds: [],
  },
};

const saltKey = (id, account) => `auction3-sealed-${contract}-${id}-${account.toLowerCase()}`;
function randomSalt() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return `0x${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}
function dutchQuote(market, now) {
  if (now <= market.start) return market.ceiling;
  if (now >= market.close) return market.floor;
  return market.ceiling - (market.ceiling - market.floor) * (now - market.start) / (market.close - market.start);
}

function Big({ children, unit = 'pts' }) {
  return <Text className="mono tabular" fw={600} fz={40} lh={1}>{children}<Text span fz="md" fw={400} c="dark.2"> {unit}</Text></Text>;
}

function LiveMarket({ market, account, now, busy, run }) {
  const [points, setPoints] = useState('');
  const [tokenId, setTokenId] = useState('');
  const [book, setBook] = useState(null);
  const [tally, setTally] = useState(null);
  const [mine, setMine] = useState({ committed: false, ordered: false, pick: 0 });
  const phase = marketPhase(market, now);
  const creator = same(account, market.creator);
  const physical = isPhysicalLot(market.title);
  const prediction = market.kind === 3;
  const meta = useAssetMeta(reader, prediction ? null : market.asset);
  const nftBatch = market.kind === 2 && Number(market.asset.standard) === STANDARD.ERC721;
  useEffect(() => {
    let current = true;
    const load = async () => {
      if (market.kind === 2) { const [buyOrders, sellOrders] = await reader.readContract({ address: contract, abi: formatsAbi, functionName: 'getBook', args: [market.id] }); if (current) setBook({ buyOrders, sellOrders }); }
      if (prediction) { const result = await reader.readContract({ address: contract, abi: formatsAbi, functionName: 'getTally', args: [market.id] }); if (current) setTally(result); }
      if (account) {
        const [commitment, ordered, pick] = await Promise.all([
          reader.readContract({ address: contract, abi: formatsAbi, functionName: 'commitments', args: [market.id, account] }),
          reader.readContract({ address: contract, abi: formatsAbi, functionName: 'ordered', args: [market.id, account] }),
          reader.readContract({ address: contract, abi: formatsAbi, functionName: 'picks', args: [market.id, account] }),
        ]);
        if (current) setMine({ committed: commitment !== zeroHash, ordered, pick });
      }
    };
    load().catch(() => {});
    return () => { current = false; };
  }, [market, account, prediction]);

  const { question, options } = predictionOptions(market.title);
  const title = prediction ? question : displayLotTitle(market.title);
  const outline = { variant: 'outline', color: 'gray', c: 'dark.0' };
  const phaseChip = phase === 'Open' || phase.startsWith('Bidding') ? 'chip chip-live' : phase === 'Settled' ? 'chip' : phase === 'Reveal window' ? 'chip chip-violet' : 'chip chip-gold';
  return <Grid gutter={{ base: 20, md: 32 }} className="card" p={{ base: 'md', md: 'lg' }} m={0}>
    {!prediction && <Grid.Col span={{ base: 4, md: 2 }}><AssetArt asset={market.asset} meta={meta} title={title} physical={physical} size={undefined} /></Grid.Col>}
    <Grid.Col span={prediction ? 12 : { base: 8, md: 10 }}><Stack gap="md">
      <Group justify="space-between" align="flex-start" wrap="nowrap"><div>
        <Group gap={6}><span className="chip mono">No. {String(market.id).padStart(3, '0')}</span>{!prediction && <span className="chip">{assetKindLabel(market.asset, meta, physical)} · {describeAsset(market.asset, meta)}</span>}</Group>
        <Text className="serif" fz={22} lh={1.2} mt={10}>{title}</Text>
      </div><span className={phaseChip}>{(phase === 'Open' || phase.startsWith('Bidding')) && <span className="live-dot" />}{phase}</span></Group>

      {market.kind === 0 && <>
        <Big>{market.settled ? String(market.result) : String(dutchQuote(market, now))}</Big>
        <Text fz="sm" c="dark.2">{market.settled ? (market.winner === zeroAddress ? 'Not sold. Returned to the seller.' : `Bought by ${short(market.winner)}.`) : `Falling from ${market.ceiling} to ${market.floor}.`}</Text>
        {phase === 'Open' && !creator && <Group><Button loading={busy} onClick={() => run((write) => write('takeDutch', [market.id, dutchQuote(market, BigInt(Math.floor(Date.now() / 1000)))]))}>Buy at this price</Button></Group>}
      </>}

      {market.kind === 1 && <>
        <Text c="dark.1">Reserve {String(market.floor)} pts. {market.settled ? (market.winner === zeroAddress ? 'Nobody revealed a valid bid, so it went back to the seller.' : `Won by ${short(market.winner)} at ${market.result} pts.`) : market.result ? `Highest bid revealed so far: ${market.result} pts.` : 'No bids revealed yet.'}</Text>
        {phase.startsWith('Bidding') && !creator && <form onSubmit={(event) => { event.preventDefault(); run(async (write, sender) => {
          const salt = randomSalt();
          const value = BigInt(points);
          if (value < market.floor) throw new Error(`Bid at least the reserve of ${market.floor} pts.`);
          localStorage.setItem(saltKey(market.id, sender), JSON.stringify({ points: value.toString(), salt }));
          return write('commit', [market.id, sealedCommitment({ chainId: sepolia.id, contract, id: market.id, bidder: sender, points: value, salt })]);
        }); }}><Group align="flex-end" gap="sm"><NumberInput label={mine.committed ? 'Replace your sealed bid' : 'Sealed bid (points)'} min={Number(market.floor)} allowDecimal={false} value={points} onChange={(value) => setPoints(String(value))} required style={{ flex: 1, maxWidth: 280 }} /><Button type="submit" loading={busy}>Seal</Button></Group></form>}
        {mine.committed && phase.startsWith('Bidding') && <Text fz="sm" c="dark.2">Your bid is sealed. The key to reveal it is saved in this browser, so reveal from here.</Text>}
        {phase === 'Reveal window' && mine.committed && <Group><Button loading={busy} onClick={() => run((write, sender) => {
          const saved = JSON.parse(localStorage.getItem(saltKey(market.id, sender)) ?? 'null');
          if (!saved) throw new Error('This browser doesn’t have the key to reveal your bid.');
          return write('reveal', [market.id, BigInt(saved.points), saved.salt]);
        })}>Reveal my bid</Button></Group>}
      </>}

      {market.kind === 2 && <>
        {book && (() => {
          const preview = clearBatch(book.buyOrders.map((o) => o.points), book.sellOrders.map((o) => o.points));
          return <Table fz="sm" styles={tableStyles} maw={560}><Table.Tbody>
            <Table.Tr><Table.Td c="dark.2">Each unit</Table.Td><Table.Td ta="right">{nftBatch ? `One token from ${meta.name ?? short(market.asset.token)}` : describeAsset(market.asset, meta)}</Table.Td></Table.Tr>
            <Table.Tr><Table.Td c="dark.2">Buy orders</Table.Td><Table.Td ta="right" className="tabular">{book.buyOrders.map((o) => String(o.points)).join(' · ') || 'None'}</Table.Td></Table.Tr>
            <Table.Tr><Table.Td c="dark.2">Sell orders</Table.Td><Table.Td ta="right" className="tabular">{book.sellOrders.map((o) => nftBatch ? `${o.points} (#${o.tokenId})` : String(o.points)).join(' · ') || 'None'}</Table.Td></Table.Tr>
            <Table.Tr><Table.Td c="dark.2">{market.settled ? 'Cleared at' : 'If it cleared now'}</Table.Td><Table.Td ta="right">{market.settled ? `${market.result} pts` : preview.matched ? `${preview.matched} at ${preview.price} pts` : 'Nothing matches yet'}</Table.Td></Table.Tr>
          </Table.Tbody></Table>;
        })()}
        {phase === 'Open' && !mine.ordered && <form onSubmit={(event) => { event.preventDefault(); const sell = event.nativeEvent.submitter?.value === 'sell'; run(async (write, sender) => {
          const value = BigInt(points);
          if (!sell) return write('order', [market.id, false, value, 0n]);
          const unit = { ...market.asset, id: nftBatch ? BigInt(tokenId) : market.asset.id, standard: Number(market.asset.standard) };
          await prepareAsset({ reader, write, asset: unit, owner: sender, spender: contract });
          return write('order', [market.id, true, value, nftBatch ? BigInt(tokenId) : 0n]);
        }); }}><Group align="flex-end" gap="sm">
          <NumberInput label="Points" min={1} allowDecimal={false} value={points} onChange={(value) => setPoints(String(value))} required w={140} />
          {nftBatch && <TextInput label="Token to sell" inputMode="numeric" value={tokenId} onChange={(event) => setTokenId(event.target.value.replace(/\D/g, ''))} placeholder="ID" w={120} />}
          <Button type="submit" value="buy" loading={busy}>Buy</Button><Button type="submit" value="sell" {...outline} disabled={busy || (nftBatch && !tokenId)}>Sell</Button></Group></form>}
        {mine.ordered && !market.settled && <Text fz="sm" c="dark.2">Your order is in this batch.</Text>}
      </>}

      {prediction && <>
        <Stack gap={0} maw={640}>{options.map((option, index) => {
          const total = tally ? Number(tally[0] + tally[1] + tally[2]) : 0;
          const votes = tally ? Number(tally[index]) : 0;
          const won = market.settled && Number(market.result) === index + 1;
          return <UnstyledButton key={option} disabled={busy || phase !== 'Open' || mine.pick !== 0} onClick={() => run((write) => write('pick', [market.id, index + 1]))} py="sm" className="rule" style={{ position: 'relative' }}>
            <Box pos="absolute" left={0} top={0} bottom={0} w={`${total ? votes * 100 / total : 0}%`} bg="rgba(200,168,98,.08)" />
            <Group justify="space-between" pos="relative"><Text c={mine.pick === index + 1 || won ? 'gold.3' : undefined}>{option}{won ? ', the result' : ''}</Text><Text className="tabular" c="dark.2">{votes}{total ? ` · ${Math.round(votes * 100 / total)}%` : ''}</Text></Group></UnstyledButton>;
        })}</Stack>
        {mine.pick !== 0 && <Text fz="sm" c="dark.2">You picked {options[mine.pick - 1]}.</Text>}
        {phase === 'Awaiting resolution' && creator && <Group gap="sm">{options.map((option, index) => <Button key={option} {...outline} loading={busy} onClick={() => run((write) => write('resolve', [market.id, index + 1]))}>Result: {option}</Button>)}</Group>}
      </>}

      {phase === 'Ready to close' && <Group><Button {...outline} loading={busy} onClick={() => run((write) => write('closeAuction', [market.id]))}>{market.kind === 2 ? 'Run the clearing' : 'Close and settle'}</Button></Group>}
      <Text fz="xs" c="dark.3">Closes {new Date(Number(market.close) * 1000).toLocaleString()}{market.kind === 1 ? `. Reveal by ${new Date(Number(market.revealEnd) * 1000).toLocaleString()}` : ''}. Created by {short(market.creator)}.{!prediction && <> <Anchor href={assetHref(market.asset)} target="_blank" fz="xs" c="dark.2">Asset on Etherscan</Anchor></>}</Text>
    </Stack></Grid.Col>
  </Grid>;
}

function OpenForm({ id, account, busy, run }) {
  const format = formats[id];
  const [picked, setPicked] = useState(null);
  const [title, setTitle] = useState('');
  const [touched, setTouched] = useState(false);
  useEffect(() => { if (picked && !touched) setTitle(picked.title.slice(0, 120)); }, [picked, touched]);
  const prediction = id === 'prediction';

  return <form onSubmit={(event) => { event.preventDefault(); const fields = new FormData(event.currentTarget); run(async (write, sender) => {
    const minutes = BigInt(fields.get('minutes'));
    if (prediction) {
      const choices = String(fields.get('options')).split(',').map((value) => value.trim()).filter(Boolean);
      if (choices.length < 2 || choices.length > 3) throw new Error('Give two or three outcomes, separated by commas.');
      const full = [String(fields.get('question')).trim(), ...choices].join(' | ');
      if (new TextEncoder().encode(full).length > 160) throw new Error('Shorten the question. It has to fit in 160 bytes.');
      return write('open', [3, full, emptyAsset, minutes * 60n, 0n, 0n, 0n]);
    }
    if (!picked) throw new Error('Choose what you’re selling.');
    const name = title.trim();
    const full = picked.physical ? physicalLotPrefix + name : name;
    if (!name || new TextEncoder().encode(full).length > 160) throw new Error('Use a title under 160 bytes.');
    if (id !== 'batch') await prepareAsset({ reader, write, asset: picked.asset, owner: sender, spender: contract });
    const reveal = id === 'sealed' ? BigInt(fields.get('reveal')) * 60n : 0n;
    return write('open', [format.kind, full, picked.asset, minutes * 60n, reveal, BigInt(fields.get('ceiling') ?? 0), BigInt(fields.get('floor') ?? 0)]);
  }); }}>
    <Stack gap="lg">
      {prediction ? <>
        <TextInput name="question" label="Question" placeholder="Ask something with a clear answer by the close" maxLength={120} required />
        <TextInput name="options" label="Outcomes, separated by commas" placeholder="Yes, No" defaultValue="Yes, No" required />
      </> : <>
        {!account && <Text fz="sm" c="dark.1">Sign in to see what your wallet holds.</Text>}
        <AssetPicker account={account} reader={reader} run={run} busy={busy} template={id === 'batch'} kinds={format.kinds} onChange={setPicked} />
        <TextInput label={id === 'batch' ? 'Market name' : 'Listing title'} value={title} onChange={(event) => { setTitle(event.target.value); setTouched(true); }} maxLength={150} required />
      </>}
      <Grid>
        <Grid.Col span={{ base: 12, sm: 4 }}><NumberInput name="minutes" label={id === 'dutch' ? 'Price falls over (minutes)' : id === 'sealed' ? 'Bidding lasts (minutes)' : 'Open for (minutes)'} min={1} max={43200} defaultValue={id === 'prediction' ? 1440 : 60} allowDecimal={false} required /></Grid.Col>
        {id === 'dutch' && <><Grid.Col span={{ base: 6, sm: 4 }}><NumberInput name="ceiling" label="Starting price (pts)" min={2} defaultValue={100} allowDecimal={false} required /></Grid.Col><Grid.Col span={{ base: 6, sm: 4 }}><NumberInput name="floor" label="Floor (pts)" min={1} defaultValue={10} allowDecimal={false} required /></Grid.Col></>}
        {id === 'sealed' && <><Grid.Col span={{ base: 6, sm: 4 }}><NumberInput name="floor" label="Reserve (pts)" min={1} defaultValue={10} allowDecimal={false} required /></Grid.Col><Grid.Col span={{ base: 6, sm: 4 }}><NumberInput name="reveal" label="Reveal window (minutes)" min={1} max={10080} defaultValue={30} allowDecimal={false} required /></Grid.Col></>}
      </Grid>
      <Group gap="xl"><Button type="submit" size="md" loading={busy} disabled={!configured || (!prediction && !picked)}>{prediction ? 'Post the question' : id === 'batch' ? 'Open the batch' : 'Put it up for sale'}</Button>
        <Text fz="sm" c="dark.2">{id === 'batch' ? 'Sellers escrow their own units when they place sell orders.' : prediction ? 'Free to pick. You pay gas to post.' : 'Goes into escrow when the sale opens.'}</Text></Group>
    </Stack>
  </form>;
}

export default function Formats() {
  const { account, openSignIn } = useSession();
  const [active, setActive] = useState('dutch');
  const [markets, setMarkets] = useState([]);
  const [now, setNow] = useState(0n);
  const [busy, setBusy] = useState(false);
  const format = formats[active];

  const refresh = useCallback(async () => {
    if (!configured) return;
    const count = await reader.readContract({ address: contract, abi: formatsAbi, functionName: 'count' });
    const ids = Array.from({ length: Number(count > 40n ? 40n : count) }, (_, i) => count - BigInt(i));
    setMarkets(await Promise.all(ids.map(async (id) => ({ id, ...await reader.readContract({ address: contract, abi: formatsAbi, functionName: 'getMarket', args: [id] }) }))));
  }, []);
  useEffect(() => {
    const update = () => refresh().catch(() => {});
    update();
    const tick = () => setNow(BigInt(Math.floor(Date.now() / 1000)));
    tick();
    const clock = setInterval(tick, 1000);
    const poll = setInterval(update, 8000);
    return () => { clearInterval(clock); clearInterval(poll); };
  }, [refresh]);

  async function run(fn) {
    if (!account) { openSignIn(); return; }
    setBusy(true);
    try {
      if (!window.ethereum) throw new Error('Open Auction3 in a browser with a wallet.');
      const client = createWalletClient({ chain: sepolia, transport: custom(window.ethereum) });
      const [sender] = await client.requestAddresses();
      if (!same(sender, account)) throw new Error('Your wallet switched accounts. Sign in again.');
      if (await client.getChainId() !== sepolia.id) await client.switchChain({ id: sepolia.id });
      const write = async (functionName, args, target = contract, abi = formatsAbi) => {
        const hash = await client.writeContract({ account: sender, address: target, abi, functionName, args, value: 0n });
        notifications.show({ id: hash, loading: true, title: 'Waiting for confirmation', message: 'Submitted to Sepolia.', autoClose: false });
        const receipt = await reader.waitForTransactionReceipt({ hash });
        notifications.hide(hash);
        if (receipt.status !== 'success') throw new Error('The transaction reverted.');
        return hash;
      };
      const hash = await fn(write, sender);
      if (hash) notifications.show({ color: 'sage', title: 'Confirmed', message: <Anchor href={`https://sepolia.etherscan.io/tx/${hash}`} target="_blank" fz="sm">View on Etherscan</Anchor> });
      await refresh();
    } catch (error) { notifications.show({ color: 'red', title: 'Not completed', message: error.shortMessage ?? error.message }); }
    finally { setBusy(false); }
  }

  const live = markets.filter((market) => market.kind === format.kind);
  return <Box>
    <SegmentedControl value={active} onChange={setActive} mb={32} size="md" radius="xl" color="gold" data={formatIds.map((id) => ({ value: id, label: `${formats[id].name} · ${markets.filter((market) => market.kind === formats[id].kind && !market.settled).length}` }))} styles={{ root: { background: 'rgba(255,255,255,.03)', border: '1px solid var(--line)' } }} />

    <Grid gutter={{ base: 24, md: 40 }}>
      <Grid.Col span={{ base: 12, md: 5 }}>
        <Box className="card" p={{ base: 'lg', md: 'xl' }} h="100%">
          <Text className="label" c="gold.3">How it works</Text>
          <Text c="dark.0" fz="lg" lh={1.5} mt="sm">{format.rule}</Text>
          <Stack gap="sm" mt="lg">{format.steps.map((step, index) => <Group key={step} gap="md" wrap="nowrap" align="flex-start">
            <Box w={26} h={26} style={{ borderRadius: '50%', display: 'grid', placeItems: 'center', background: 'rgba(215,170,85,.14)', border: '1px solid rgba(215,170,85,.4)', flex: 'none' }}><Text fz={12} fw={700} c="gold.2">{index + 1}</Text></Box>
            <Text c="dark.1" fz="sm" mt={3}>{step}</Text></Group>)}</Stack>
          <Text c="dark.2" fz="sm" mt="lg">{format.fit}</Text>
        </Box>
      </Grid.Col>
      <Grid.Col span={{ base: 12, md: 7 }}>
        <Box className="card" p={{ base: 'lg', md: 'xl' }}>
          <Text className="serif" fz={26} lh={1.15} mb="lg">{active === 'prediction' ? 'Ask a question' : active === 'batch' ? 'Open a batch market' : `Sell by ${format.name.toLowerCase()} auction`}</Text>
          {configured ? <OpenForm key={active} id={active} account={account} busy={busy} run={run} />
            : <Stack gap="md"><Text c="dark.1">The formats contract isn’t deployed for this site yet. Deploy MarketFormats, then set NEXT_PUBLIC_FORMATS_ADDRESS.</Text><Anchor href="/deploy" className="link-quiet" w="fit-content">Deploy MarketFormats</Anchor></Stack>}
        </Box>
      </Grid.Col>
    </Grid>

    {configured && <Box mt={64}><Text className="serif" fz={30} mb="lg">{active === 'prediction' ? 'Open questions' : `${format.name} sales`}</Text>
      {live.length ? <Stack gap="md">{live.map((market) => <LiveMarket key={String(market.id)} market={market} account={account} now={now} busy={busy} run={run} />)}</Stack> : <Box className="card" p="lg"><Text c="dark.2">{active === 'prediction' ? 'No questions yet.' : 'Nothing listed yet.'}</Text></Box>}</Box>}
  </Box>;
}
