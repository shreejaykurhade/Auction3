'use client';

import { Anchor, Box, Button, Checkbox, Grid, Group, Image, NumberInput, SimpleGrid, Stack, Table, Tabs, Text, TextInput, UnstyledButton } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useCallback, useEffect, useState } from 'react';
import { createPublicClient, createWalletClient, custom, http, isAddress, parseAbi, zeroAddress, zeroHash } from 'viem';
import { sepolia } from 'viem/chains';
import { displayLotTitle, isPhysicalLot, physicalLotPrefix } from '../lib/auction';
import { clearBatch, formatIds, formatsAbi, marketPhase, predictionOptions, sealedCommitment } from '../lib/formats';
import Picks from './picks';
import { useSession } from './ui/session';

const contract = process.env.NEXT_PUBLIC_FORMATS_ADDRESS?.trim();
const configured = Boolean(contract && isAddress(contract));
const reader = createPublicClient({ chain: sepolia, transport: http(process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL?.trim() || undefined) });
const tokenAbi = parseAbi(['function approve(address spender,uint256 tokenId)', 'function ownerOf(uint256 tokenId) view returns (address)', 'function getApproved(uint256 tokenId) view returns (address)', 'function isApprovedForAll(address owner,address operator) view returns (bool)']);
const short = (value) => `${value.slice(0, 6)}…${value.slice(-4)}`;
const same = (a, b) => Boolean(a && b && a.toLowerCase() === b.toLowerCase());
const PHYSICAL = 'Physical, with receipt';
const NFT = 'Digital';
const tableStyles = { td: { borderColor: 'var(--line)', paddingInline: 0 } };

const formats = {
  dutch: {
    name: 'Dutch', kind: 0,
    rule: 'The price starts high and drops every second until it reaches the floor. The first buyer to accept wins at that price.',
    products: [
      { title: 'Celestial Brass Astrolabe', image: 8, type: PHYSICAL, ceiling: 120, floor: 30, note: 'Hand-engraved plates and a rotating rete. Shipped insured, or collect in person.' },
      { title: 'Brass Surveyor Compass', image: 6, type: PHYSICAL, ceiling: 100, floor: 20, note: 'Patinated brass case with a working needle. The receipt includes condition notes.' },
      { title: 'Trilobite Shield', image: 2, type: NFT, ceiling: 80, floor: 15, note: 'Cabinet token #2. Goes to the winner automatically.' },
      { title: 'Petrified Wood Cross-Section', image: 4, type: NFT, ceiling: 60, floor: 10, note: 'Cabinet token #4. Goes to the winner automatically.' },
    ],
  },
  sealed: {
    name: 'Sealed bid', kind: 1,
    rule: 'Bidders submit a hash of their bid, so nobody can see it. After entry closes, each bidder reveals their bid, and the highest wins.',
    products: [
      { title: 'Enamel Pocket Watch', image: 7, type: PHYSICAL, floor: 25, rival: 65, note: 'Cream enamel dial, keyless wind, waistcoat chain. The seller has had the movement serviced.' },
      { title: 'Blue Porcelain Apothecary Jar', image: 9, type: PHYSICAL, floor: 15, rival: 48, note: 'Lidded cobalt jar, 24 cm. Fragile, so pickup is preferred.' },
      { title: 'Amber Insect Inclusion', image: 3, type: NFT, floor: 20, rival: 72, note: 'Cabinet token #3.' },
      { title: 'Fossil Fern Impression', image: 5, type: NFT, floor: 10, rival: 34, note: 'Cabinet token #5.' },
    ],
  },
  batch: {
    name: 'Batch', kind: 2,
    rule: 'Buy and sell orders collect over a set window. Every matched buyer and seller then trades at one shared price.',
    products: [
      { title: 'Mechanical Typewriter Key Set', image: 10, type: PHYSICAL, bids: [92, 78, 56, 44], asks: [40, 52, 65, 80], note: 'Several sellers each list one boxed set with a receipt.' },
      { title: 'Apothecary Jar Series', image: 9, type: PHYSICAL, bids: [70, 61, 33], asks: [30, 58, 64], note: 'Matching cobalt jars from different collectors, one receipt per jar.' },
      { title: 'Ammonite Spiral Editions', image: 1, type: NFT, bids: [95, 88, 60, 41], asks: [35, 50, 70, 90], note: 'Holders and collectors trade in one clearing.' },
      { title: 'Trilobite Shield Editions', image: 2, type: NFT, bids: [64, 52, 47], asks: [45, 49, 55], note: 'Editions from one collection clear at one price.' },
    ],
  },
  prediction: {
    name: 'Prediction', kind: 3,
    rule: 'A free pick on a question about a lot. One pick per wallet, with no stake and no payout. The creator posts the result after close.',
    products: [
      { title: 'Celestial Brass Astrolabe', image: 8, type: PHYSICAL, question: 'Will the Astrolabe sell above 60 pts?', options: ['Yes', 'No'], tally: [7, 4], note: 'Follows the Dutch sale of the astrolabe.' },
      { title: 'Enamel Pocket Watch', image: 7, type: PHYSICAL, question: 'How many sealed bids will the watch get?', options: ['0–2', '3–5', '6+'], tally: [2, 6, 3], note: 'Follows the sealed-bid sale of the watch.' },
      { title: 'Ammonite Spiral Editions', image: 1, type: NFT, question: 'Will Ammonite editions clear at 50 pts or more?', options: ['Yes', 'No'], tally: [5, 5], note: 'Follows the batch clearing price.' },
      { title: 'Amber Insect Inclusion', image: 3, type: NFT, question: 'Which fossil draws the highest bid?', options: ['Amber', 'Fern', 'Trilobite'], tally: [4, 2, 3], note: 'Compares three Cabinet pieces.' },
    ],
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
  return <Text className="serif tabular" fz={56} lh={1}>{children}<Text span fz="md" c="dark.2"> {unit}</Text></Text>;
}

function Practice({ id, product }) {
  const [step, setStep] = useState(0);
  const [accepted, setAccepted] = useState(null);
  const [bid, setBid] = useState('');
  const [locked, setLocked] = useState(null);
  const [revealed, setRevealed] = useState(false);
  const [cleared, setCleared] = useState(false);
  const [pick, setPick] = useState(null);
  useEffect(() => { setStep(0); setAccepted(null); setBid(''); setLocked(null); setRevealed(false); setCleared(false); setPick(null); }, [id, product.title]);

  if (id === 'dutch') {
    const price = Math.max(product.floor, product.ceiling - step * Math.ceil((product.ceiling - product.floor) / 8));
    return <Stack gap="lg"><Text c="dark.1">Starts at {product.ceiling} pts and falls to a floor of {product.floor} pts.</Text><Big>{accepted ?? price}</Big>
      <Group gap="sm"><Button variant="outline" color="gray" c="dark.0" disabled={accepted !== null || price === product.floor} onClick={() => setStep(step + 1)}>Let it fall</Button><Button disabled={accepted !== null} onClick={() => setAccepted(price)}>Buy at {price}</Button><UnstyledButton fz="sm" c="dark.2" onClick={() => { setStep(0); setAccepted(null); }}>Reset</UnstyledButton></Group>
      {accepted !== null && <Text c="sage.4">Bought at {accepted} pts.</Text>}</Stack>;
  }
  if (id === 'sealed') {
    return <Stack gap="lg"><Text c="dark.1">Reserve {product.floor} pts. One other bid is already sealed.</Text>
      <form onSubmit={(event) => { event.preventDefault(); setLocked(Number(bid)); }}><Group align="flex-end" gap="sm"><NumberInput label="Your sealed bid (points)" min={product.floor} allowDecimal={false} value={bid} disabled={locked !== null} onChange={(value) => setBid(String(value))} required style={{ flex: 1 }} /><Button type="submit" disabled={locked !== null}>Seal</Button></Group></form>
      {locked !== null && <Group gap="sm"><Button variant="outline" color="gray" c="dark.0" disabled={revealed} onClick={() => setRevealed(true)}>Close and reveal</Button><UnstyledButton fz="sm" c="dark.2" onClick={() => { setLocked(null); setRevealed(false); setBid(''); }}>Reset</UnstyledButton></Group>}
      {revealed && <Text c={locked > product.rival ? 'sage.4' : 'dark.1'}>You bid {locked}, the other bidder {product.rival}. {locked > product.rival ? 'You win.' : locked === product.rival ? 'It’s a tie, so the first to reveal wins.' : 'The other bidder wins.'}</Text>}</Stack>;
  }
  if (id === 'batch') {
    const { matched, price } = clearBatch(product.bids, product.asks);
    return <Stack gap="lg">
      <Table fz="sm" styles={tableStyles}><Table.Tbody><Table.Tr><Table.Td c="dark.2">Buy orders</Table.Td><Table.Td ta="right" className="tabular">{product.bids.join(' · ')}</Table.Td></Table.Tr><Table.Tr><Table.Td c="dark.2">Sell orders</Table.Td><Table.Td ta="right" className="tabular">{product.asks.join(' · ')}</Table.Td></Table.Tr></Table.Tbody></Table>
      {cleared ? <><Big>{price ?? '—'}</Big><Text c="dark.1">{matched ? `${matched} pairs match. Each trades at ${price} pts, the highest matched sell price. The rest are returned.` : 'No buy order meets a sell order, so nothing trades.'}</Text></> : null}
      <Group><Button variant={cleared ? 'outline' : 'filled'} color={cleared ? 'gray' : undefined} c={cleared ? 'dark.0' : undefined} onClick={() => setCleared(!cleared)}>{cleared ? 'Reset' : 'Run the clearing'}</Button></Group></Stack>;
  }
  const total = product.tally.reduce((a, b) => a + b, 0) + (pick === null ? 0 : 1);
  return <Stack gap="lg"><Text className="serif" fz={24} lh={1.2}>{product.question}</Text>
    <Stack gap={0}>{product.options.map((option, index) => {
      const votes = product.tally[index] + (pick === index ? 1 : 0);
      return <UnstyledButton key={option} disabled={pick !== null} onClick={() => setPick(index)} py="sm" className="rule"><Group justify="space-between"><Text c={pick === index ? 'gold.3' : undefined}>{option}</Text><Text className="tabular" c="dark.2">{Math.round(votes * 100 / total)}%</Text></Group></UnstyledButton>;
    })}</Stack>
    {pick !== null && <Text fz="sm" c="dark.2">You picked {product.options[pick]}.</Text>}</Stack>;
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
  useEffect(() => {
    let current = true;
    const load = async () => {
      if (market.kind === 2) { const [buyOrders, sellOrders] = await reader.readContract({ address: contract, abi: formatsAbi, functionName: 'getBook', args: [market.id] }); if (current) setBook({ buyOrders, sellOrders }); }
      if (market.kind === 3) { const result = await reader.readContract({ address: contract, abi: formatsAbi, functionName: 'getTally', args: [market.id] }); if (current) setTally(result); }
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
  }, [market, account]);

  const { question, options } = predictionOptions(market.title);
  const title = market.kind === 3 ? question : displayLotTitle(market.title);
  return <Stack gap="md" py="xl" className="rule">
    <Group justify="space-between" align="flex-start"><div><Text className="label">No. {String(market.id).padStart(3, '0')} · {market.kind === 3 ? 'Prediction' : physical ? PHYSICAL : NFT}</Text><Text className="serif" fz={26} lh={1.2} mt={4}>{title}</Text></div><Text fz="sm" c={phase === 'Open' || phase.startsWith('Bidding') ? 'sage.4' : 'dark.2'}>{phase}</Text></Group>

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
      }); }}><Group align="flex-end" gap="sm"><NumberInput label={mine.committed ? 'Replace your sealed bid' : 'Sealed bid (points)'} min={Number(market.floor)} allowDecimal={false} value={points} onChange={(value) => setPoints(String(value))} required style={{ flex: 1 }} /><Button type="submit" loading={busy}>Seal</Button></Group></form>}
      {mine.committed && phase.startsWith('Bidding') && <Text fz="sm" c="dark.2">Your bid is sealed. The key you need to reveal it is saved in this browser, so reveal from here.</Text>}
      {phase === 'Reveal window' && mine.committed && <Group><Button loading={busy} onClick={() => run((write, sender) => {
        const saved = JSON.parse(localStorage.getItem(saltKey(market.id, sender)) ?? 'null');
        if (!saved) throw new Error('This browser doesn’t have the key to reveal your bid.');
        return write('reveal', [market.id, BigInt(saved.points), saved.salt]);
      })}>Reveal my bid</Button></Group>}
    </>}

    {market.kind === 2 && <>
      {book && (() => {
        const preview = clearBatch(book.buyOrders.map((o) => o.points), book.sellOrders.map((o) => o.points));
        return <Table fz="sm" styles={tableStyles}><Table.Tbody>
          <Table.Tr><Table.Td c="dark.2">Buy orders</Table.Td><Table.Td ta="right" className="tabular">{book.buyOrders.map((o) => String(o.points)).join(' · ') || 'None'}</Table.Td></Table.Tr>
          <Table.Tr><Table.Td c="dark.2">Sell orders</Table.Td><Table.Td ta="right" className="tabular">{book.sellOrders.map((o) => `${o.points} (#${o.tokenId})`).join(' · ') || 'None'}</Table.Td></Table.Tr>
          <Table.Tr><Table.Td c="dark.2">{market.settled ? 'Cleared at' : 'If it cleared now'}</Table.Td><Table.Td ta="right">{market.settled ? `${market.result} pts` : preview.matched ? `${preview.matched} at ${preview.price} pts` : 'Nothing matches yet'}</Table.Td></Table.Tr>
        </Table.Tbody></Table>;
      })()}
      {phase === 'Open' && !mine.ordered && <form onSubmit={(event) => { event.preventDefault(); const sell = event.nativeEvent.submitter?.value === 'sell'; run(async (write, sender) => {
        const value = BigInt(points);
        if (!sell) return write('order', [market.id, false, value, 0n]);
        const id = BigInt(tokenId);
        const token = { address: market.collection, abi: tokenAbi };
        if (!same(await reader.readContract({ ...token, functionName: 'ownerOf', args: [id] }), sender)) throw new Error('Your wallet doesn’t own that token.');
        const [approved, all] = await Promise.all([reader.readContract({ ...token, functionName: 'getApproved', args: [id] }), reader.readContract({ ...token, functionName: 'isApprovedForAll', args: [sender, contract] })]);
        if (!same(approved, contract) && !all) await write('approve', [contract, id], market.collection, tokenAbi);
        return write('order', [market.id, true, value, id]);
      }); }}><Grid align="flex-end"><Grid.Col span={{ base: 6, sm: 3 }}><NumberInput label="Points" min={1} allowDecimal={false} value={points} onChange={(value) => setPoints(String(value))} required /></Grid.Col><Grid.Col span={{ base: 6, sm: 3 }}><TextInput label="Token (to sell)" inputMode="numeric" value={tokenId} onChange={(event) => setTokenId(event.target.value)} placeholder="ID" /></Grid.Col>
        <Grid.Col span={{ base: 12, sm: 6 }}><Group gap="sm"><Button type="submit" value="buy" loading={busy}>Buy</Button><Button type="submit" value="sell" variant="outline" color="gray" c="dark.0" disabled={busy || !tokenId}>Sell</Button></Group></Grid.Col></Grid></form>}
      {mine.ordered && !market.settled && <Text fz="sm" c="dark.2">Your order is in this batch.</Text>}
    </>}

    {market.kind === 3 && <>
      <Stack gap={0}>{options.map((option, index) => {
        const total = tally ? Number(tally[0] + tally[1] + tally[2]) : 0;
        const votes = tally ? Number(tally[index]) : 0;
        const won = market.settled && Number(market.result) === index + 1;
        return <UnstyledButton key={option} disabled={busy || phase !== 'Open' || mine.pick !== 0} onClick={() => run((write) => write('pick', [market.id, index + 1]))} py="sm" className="rule">
          <Group justify="space-between"><Text c={mine.pick === index + 1 || won ? 'gold.3' : undefined}>{option}{won ? ', result' : ''}</Text><Text className="tabular" c="dark.2">{votes}{total ? ` · ${Math.round(votes * 100 / total)}%` : ''}</Text></Group></UnstyledButton>;
      })}</Stack>
      {mine.pick !== 0 && <Text fz="sm" c="dark.2">You picked {options[mine.pick - 1]}.</Text>}
      {phase === 'Awaiting resolution' && creator && <Group gap="sm">{options.map((option, index) => <Button key={option} variant="outline" color="gray" c="dark.0" loading={busy} onClick={() => run((write) => write('resolve', [market.id, index + 1]))}>Result: {option}</Button>)}</Group>}
    </>}

    {phase === 'Ready to close' && <Group><Button variant="outline" color="gray" c="dark.0" loading={busy} onClick={() => run((write) => write('closeAuction', [market.id]))}>{market.kind === 2 ? 'Run the clearing' : 'Close and settle'}</Button></Group>}
    <Text fz="xs" c="dark.3">Closes {new Date(Number(market.close) * 1000).toLocaleString()}{market.kind === 1 ? `. Reveal by ${new Date(Number(market.revealEnd) * 1000).toLocaleString()}` : ''}. Created by {short(market.creator)}.</Text>
  </Stack>;
}

function OpenForm({ id, product, busy, run }) {
  const format = formats[id];
  return <form onSubmit={(event) => { event.preventDefault(); const fields = new FormData(event.currentTarget); run(async (write, sender) => {
    const minutes = BigInt(fields.get('minutes'));
    if (id === 'prediction') {
      const choices = String(fields.get('options')).split(',').map((value) => value.trim()).filter(Boolean);
      if (choices.length < 2 || choices.length > 3) throw new Error('Give two or three outcomes, separated by commas.');
      const title = [String(fields.get('title')).trim(), ...choices].join(' | ');
      if (new TextEncoder().encode(title).length > 160) throw new Error('Shorten the question. It has to fit in 160 bytes.');
      return write('open', [3, title, zeroAddress, 0n, minutes * 60n, 0n, 0n, 0n]);
    }
    const collection = String(fields.get('collection')).trim();
    if (!isAddress(collection)) throw new Error('Enter the collection address.');
    const name = String(fields.get('title')).trim();
    const title = fields.get('physical') ? physicalLotPrefix + name : name;
    if (!name || new TextEncoder().encode(title).length > 160) throw new Error('Use a title under 160 bytes.');
    const tokenId = BigInt(fields.get('token') || '0');
    if (id === 'dutch' || id === 'sealed') {
      const token = { address: collection, abi: tokenAbi };
      if (!same(await reader.readContract({ ...token, functionName: 'ownerOf', args: [tokenId] }), sender)) throw new Error('Your wallet doesn’t own that token.');
      const [approved, all] = await Promise.all([reader.readContract({ ...token, functionName: 'getApproved', args: [tokenId] }), reader.readContract({ ...token, functionName: 'isApprovedForAll', args: [sender, contract] })]);
      if (!same(approved, contract) && !all) await write('approve', [contract, tokenId], collection, tokenAbi);
    }
    const reveal = id === 'sealed' ? BigInt(fields.get('reveal')) * 60n : 0n;
    return write('open', [format.kind, title, collection, tokenId, minutes * 60n, reveal, BigInt(fields.get('ceiling') ?? 0), BigInt(fields.get('floor') ?? 0)]);
  }); }}>
    <Stack gap="md">
      <TextInput name="title" label={id === 'prediction' ? 'Question' : 'Title'} defaultValue={id === 'prediction' ? product.question : product.title} required />
      {id === 'prediction' ? <TextInput name="options" label="Outcomes, separated by commas" defaultValue={product.options.join(', ')} required /> : <>
        <Checkbox name="physical" defaultChecked={product.type === PHYSICAL} label="Physical item, listed with a receipt" color="gold" />
        <Grid><Grid.Col span={{ base: 12, sm: id === 'batch' ? 12 : 8 }}><TextInput name="collection" label="Collection address" placeholder="0x…" required classNames={{ input: 'chain-address' }} /></Grid.Col>{id !== 'batch' && <Grid.Col span={{ base: 12, sm: 4 }}><TextInput name="token" label="Token ID" inputMode="numeric" pattern="[0-9]+" required /></Grid.Col>}</Grid>
      </>}
      <Grid>
        <Grid.Col span={{ base: 12, sm: 4 }}><NumberInput name="minutes" label="Runs for (minutes)" min={1} max={43200} defaultValue={30} allowDecimal={false} required /></Grid.Col>
        {id === 'dutch' && <><Grid.Col span={{ base: 6, sm: 4 }}><NumberInput name="ceiling" label="Start price" min={2} defaultValue={product.ceiling} allowDecimal={false} required /></Grid.Col><Grid.Col span={{ base: 6, sm: 4 }}><NumberInput name="floor" label="Floor" min={1} defaultValue={product.floor} allowDecimal={false} required /></Grid.Col></>}
        {id === 'sealed' && <><Grid.Col span={{ base: 6, sm: 4 }}><NumberInput name="floor" label="Reserve" min={1} defaultValue={product.floor} allowDecimal={false} required /></Grid.Col><Grid.Col span={{ base: 6, sm: 4 }}><NumberInput name="reveal" label="Reveal time (minutes)" min={1} max={10080} defaultValue={15} allowDecimal={false} required /></Grid.Col></>}
      </Grid>
      <Group gap="xl"><Button type="submit" loading={busy} disabled={!configured}>Open on Sepolia</Button><Text fz="sm" c="dark.2">{id === 'dutch' || id === 'sealed' ? 'The token goes into escrow.' : id === 'batch' ? 'Sellers escrow their own tokens.' : 'Picks have no stake.'}</Text></Group>
    </Stack>
  </form>;
}

export default function Formats() {
  const { account, openSignIn } = useSession();
  const [active, setActive] = useState('dutch');
  const [chosen, setChosen] = useState(0);
  const [markets, setMarkets] = useState([]);
  const [now, setNow] = useState(0n);
  const [busy, setBusy] = useState(false);
  const format = formats[active];
  const product = format.products[chosen];

  const refresh = useCallback(async () => {
    if (!configured) return;
    const count = await reader.readContract({ address: contract, abi: formatsAbi, functionName: 'count' });
    const ids = Array.from({ length: Number(count > 30n ? 30n : count) }, (_, i) => count - BigInt(i));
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
        const receipt = await reader.waitForTransactionReceipt({ hash });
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
    <Tabs value={active} onChange={(value) => { setActive(value); setChosen(0); }} variant="unstyled">
      <Tabs.List mb={32}><Group gap={40}>{formatIds.map((id) => <Tabs.Tab key={id} value={id} p={0}><Text className="serif" fz={{ base: 24, md: 34 }} c={active === id ? 'dark.0' : 'dark.3'} style={{ transition: 'color .2s' }}>{formats[id].name}</Text></Tabs.Tab>)}</Group></Tabs.List>
    </Tabs>
    <Text c="dark.1" fz="lg" maw={640} mb={48}>{format.rule}</Text>

    <SimpleGrid cols={{ base: 2, md: 4 }} spacing={{ base: 20, md: 28 }} mb={64}>
      {format.products.map((item, index) => <UnstyledButton key={item.title} onClick={() => setChosen(index)} aria-pressed={chosen === index} style={{ opacity: chosen === index ? 1 : 0.55, transition: 'opacity .25s' }}>
        <Box className="zoom" bg="#1a1917" style={{ outline: chosen === index ? '1px solid var(--gold)' : 'none', outlineOffset: 4 }}><Image src={`/cabinet/item-${item.image}.webp`} alt={item.title} className="lot-image" /></Box>
        <Text className="serif" fz={18} mt={12} lh={1.25}>{item.title}</Text><Text fz="sm" c="dark.2">{item.type}</Text>
      </UnstyledButton>)}
    </SimpleGrid>

    <Grid gutter={{ base: 48, md: 80 }} pt={48} className="rule">
      <Grid.Col span={{ base: 12, md: 6 }}>
        <Text fz="sm" c="dark.2" mb={6}>Try it with sample bids</Text>
        <Text className="serif" fz={30} lh={1.15} mb="md">{product.title}</Text>
        <Text fz="sm" c="dark.2" mb="xl">{product.note}</Text>
        <Practice id={active} product={product} />
      </Grid.Col>
      <Grid.Col span={{ base: 12, md: 6 }}>
        <Text fz="sm" c="dark.2" mb={6}>List it for real</Text>
        <Text className="serif" fz={30} lh={1.15} mb="xl">Open a {format.name.toLowerCase()} sale</Text>
        {configured ? <OpenForm key={`${active}-${chosen}`} id={active} product={product} busy={busy} run={run} />
          : <Stack gap="md"><Text c="dark.1">The formats contract hasn’t been deployed for this site yet. After you deploy it, set NEXT_PUBLIC_FORMATS_ADDRESS.</Text><Anchor href="/deploy" className="link-quiet" w="fit-content">Deploy MarketFormats</Anchor></Stack>}
      </Grid.Col>
    </Grid>

    {configured && <Box mt={96}><Text className="serif" fz={34} mb="md">Open {format.name.toLowerCase()} sales</Text>
      {live.length ? live.map((market) => <LiveMarket key={String(market.id)} market={market} account={account} now={now} busy={busy} run={run} />) : <Text c="dark.2" py="xl" className="rule">None open yet. List one of the lots above.</Text>}</Box>}
    {active === 'prediction' && <Box mt={96}><Picks /></Box>}
  </Box>;
}
