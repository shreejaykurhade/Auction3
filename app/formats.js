'use client';

import { useCallback, useEffect, useState } from 'react';
import { createPublicClient, createWalletClient, custom, http, isAddress, parseAbi, zeroAddress, zeroHash } from 'viem';
import { sepolia } from 'viem/chains';
import { displayLotTitle, isPhysicalLot, physicalLotPrefix } from '../lib/auction';
import { clearBatch, formatIds, formatsAbi, marketPhase, predictionOptions, sealedCommitment } from '../lib/formats';
import Picks from './picks';

const contract = process.env.NEXT_PUBLIC_FORMATS_ADDRESS?.trim();
const configured = Boolean(contract && isAddress(contract));
const reader = createPublicClient({ chain: sepolia, transport: http(process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL?.trim() || undefined) });
const tokenAbi = parseAbi(['function approve(address spender,uint256 tokenId)', 'function ownerOf(uint256 tokenId) view returns (address)', 'function getApproved(uint256 tokenId) view returns (address)', 'function isApprovedForAll(address owner,address operator) view returns (bool)']);
const short = (value) => `${value.slice(0, 6)}…${value.slice(-4)}`;
const same = (a, b) => Boolean(a && b && a.toLowerCase() === b.toLowerCase());
const PHYSICAL = 'Physical item · onchain receipt';
const NFT = 'NFT';

const formats = {
  dutch: {
    name: 'Dutch auction', kind: 0,
    rule: 'The asking price starts high and falls every second toward a floor. The first buyer to accept takes the lot at that price.',
    products: [
      { title: 'Celestial Brass Astrolabe', image: 8, type: PHYSICAL, ceiling: 120, floor: 30, note: 'Hand-engraved plates and a rotating rete. Seller ships insured or offers pickup.' },
      { title: 'Brass Surveyor Compass', image: 6, type: PHYSICAL, ceiling: 100, floor: 20, note: 'Patinated brass case with a working needle. Condition notes are in the receipt.' },
      { title: 'Trilobite Shield', image: 2, type: NFT, ceiling: 80, floor: 15, note: 'Cabinet of Curiosities token #2, delivered to the winner on settlement.' },
      { title: 'Petrified Wood Cross-Section', image: 4, type: NFT, ceiling: 60, floor: 10, note: 'Cabinet of Curiosities token #4, delivered to the winner on settlement.' },
    ],
  },
  sealed: {
    name: 'Sealed-bid auction', kind: 1,
    rule: 'Bidders lock a hidden bid as a hash. After entry closes, each bidder reveals; the highest valid reveal wins.',
    products: [
      { title: 'Enamel Pocket Watch', image: 7, type: PHYSICAL, floor: 25, rival: 65, note: 'Cream enamel dial, keyless wind, waistcoat chain. Serviced movement per seller.' },
      { title: 'Blue Porcelain Apothecary Jar', image: 9, type: PHYSICAL, floor: 15, rival: 48, note: 'Lidded cobalt jar, 24 cm. Fragile, so pickup is preferred.' },
      { title: 'Amber Insect Inclusion', image: 3, type: NFT, floor: 20, rival: 72, note: 'Cabinet of Curiosities token #3.' },
      { title: 'Fossil Fern Impression', image: 5, type: NFT, floor: 10, rival: 34, note: 'Cabinet of Curiosities token #5.' },
    ],
  },
  batch: {
    name: 'Batch auction', kind: 2,
    rule: 'Buy and sell orders collect during the window. Bids are sorted high to low, asks low to high, and every matched pair clears at one uniform price.',
    products: [
      { title: 'Mechanical Typewriter Key Set', image: 10, type: PHYSICAL, bids: [92, 78, 56, 44], asks: [40, 52, 65, 80], note: 'Several sellers each list one boxed key set with a receipt token.' },
      { title: 'Apothecary Jar Series', image: 9, type: PHYSICAL, bids: [70, 61, 33], asks: [30, 58, 64], note: 'Matching cobalt jars from different collectors, one receipt per jar.' },
      { title: 'Ammonite Spiral Editions', image: 1, type: NFT, bids: [95, 88, 60, 41], asks: [35, 50, 70, 90], note: 'Holders of ammonite editions trade against collectors in one clearing.' },
      { title: 'Trilobite Shield Editions', image: 2, type: NFT, bids: [64, 52, 47], asks: [45, 49, 55], note: 'Edition tokens from the same collection clear at one price.' },
    ],
  },
  prediction: {
    name: 'Prediction market', kind: 3,
    rule: 'Free picks on a question about a lot. One pick per wallet, no stake and no payout; the creator posts the outcome after close.',
    products: [
      { title: 'Celestial Brass Astrolabe', image: 8, type: PHYSICAL, question: 'Will the Celestial Brass Astrolabe sell above 60 pts?', options: ['Yes', 'No'], tally: [7, 4], note: 'Tracks the Dutch auction for the astrolabe.' },
      { title: 'Enamel Pocket Watch', image: 7, type: PHYSICAL, question: 'How many sealed bids will the Pocket Watch get?', options: ['0–2', '3–5', '6+'], tally: [2, 6, 3], note: 'Tracks the sealed-bid lot for the watch.' },
      { title: 'Ammonite Spiral Editions', image: 1, type: NFT, question: 'Will Ammonite editions clear at 50 pts or more?', options: ['Yes', 'No'], tally: [5, 5], note: 'Tracks the batch clearing price.' },
      { title: 'Amber Insect Inclusion', image: 3, type: NFT, question: 'Which fossil NFT draws the highest bid?', options: ['Amber', 'Fern', 'Trilobite'], tally: [4, 2, 3], note: 'Compares three Cabinet NFTs.' },
    ],
  },
};

async function connect() {
  if (!window.ethereum) throw new Error('Open Auction3 with a browser wallet.');
  const client = createWalletClient({ chain: sepolia, transport: custom(window.ethereum) });
  const [account] = await client.requestAddresses();
  if (await client.getChainId() !== sepolia.id) await client.switchChain({ id: sepolia.id });
  return { client, account };
}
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
    return <><p>Starts at {product.ceiling} pts and steps down to a floor of {product.floor} pts.</p><p className="format-price"><strong>{accepted ?? price} pts</strong></p>
      <div className="pick-options"><button disabled={accepted !== null || price === product.floor} onClick={() => setStep(step + 1)}>Let the price fall</button><button disabled={accepted !== null} onClick={() => setAccepted(price)}>Accept {price} pts</button><button onClick={() => { setStep(0); setAccepted(null); }}>Restart</button></div>
      {accepted !== null && <p role="status">You take the {product.title} at {accepted} pts.</p>}</>;
  }
  if (id === 'sealed') {
    return <><p>Reserve {product.floor} pts. A hidden rival bid is already sealed.</p>
      <form className="bid-entry" onSubmit={(event) => { event.preventDefault(); setLocked(Number(bid)); }}><label>Your sealed bid (points)<input type="number" min={product.floor} step="1" value={bid} required disabled={locked !== null} onChange={(event) => setBid(event.target.value)} /></label><button disabled={locked !== null}>Seal bid</button></form>
      {locked !== null && <div className="pick-options"><button disabled={revealed} onClick={() => setRevealed(true)}>Close entry and reveal</button><button onClick={() => { setLocked(null); setRevealed(false); setBid(''); }}>Restart</button></div>}
      {revealed && <p role="status">You: {locked} pts · Rival: {product.rival} pts. {locked > product.rival ? 'You win the lot.' : locked === product.rival ? 'Tie: the first reveal wins.' : 'The rival wins.'}</p>}</>;
  }
  if (id === 'batch') {
    const { matched, price } = clearBatch(product.bids, product.asks);
    return <><p>Bids: {product.bids.join(', ')} pts<br />Asks: {product.asks.join(', ')} pts</p>
      <button onClick={() => setCleared(!cleared)}>{cleared ? 'Reset preview' : 'Run the clearing'}</button>
      {cleared && <p role="status">{matched ? `${matched} units clear at ${price} pts each, the highest matched ask. Unmatched orders are returned.` : 'No bid covers an ask, so nothing clears.'}</p>}</>;
  }
  const total = product.tally.reduce((a, b) => a + b, 0) + (pick === null ? 0 : 1);
  return <><p>{product.question}</p><div className="pick-options" role="group" aria-label={product.question}>{product.options.map((option, index) => {
    const votes = product.tally[index] + (pick === index ? 1 : 0);
    return <button key={option} aria-pressed={pick === index} disabled={pick !== null} onClick={() => setPick(index)}>{option} · {Math.round(votes * 100 / total)}%</button>;
  })}</div>{pick !== null && <p role="status">Your pick: {product.options[pick]}.</p>}</>;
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
  return <article className="prediction-card live-market">
    <div className="section-top"><div><p className="eyebrow">#{String(market.id)} · {market.kind === 3 ? 'Prediction' : physical ? PHYSICAL : NFT}</p><h3>{title}</h3></div><span className="auction-state" data-live={phase === 'Open' || phase.startsWith('Bidding')}>{phase}</span></div>
    {physical && <p className="muted">The seller arranges delivery or pickup with the winner. Auction3 settles the receipt token only.</p>}

    {market.kind === 0 && <>
      <p className="format-price"><strong>{market.settled ? `${market.result} pts` : `${dutchQuote(market, now)} pts`}</strong> {market.settled ? (market.winner === zeroAddress ? '· returned to seller' : `· bought by ${short(market.winner)}`) : `· falling from ${market.ceiling} to ${market.floor}`}</p>
      {phase === 'Open' && !creator && <button className="primary" disabled={busy} onClick={() => run((write) => write('takeDutch', [market.id, dutchQuote(market, BigInt(Math.floor(Date.now() / 1000)))]))}>Buy now at the current price</button>}
    </>}

    {market.kind === 1 && <>
      <p>Reserve {String(market.floor)} pts. {market.settled ? (market.winner === zeroAddress ? 'No valid reveals; returned to seller.' : `Won by ${short(market.winner)} at ${market.result} pts.`) : market.result ? `Highest reveal so far: ${market.result} pts.` : 'No reveals yet.'}</p>
      {phase.startsWith('Bidding') && !creator && <form className="bid-entry" onSubmit={(event) => { event.preventDefault(); run(async (write, sender) => {
        const salt = randomSalt();
        const value = BigInt(points);
        if (value < market.floor) throw new Error(`Bid at least the ${market.floor}-point reserve.`);
        localStorage.setItem(saltKey(market.id, sender), JSON.stringify({ points: value.toString(), salt }));
        return write('commit', [market.id, sealedCommitment({ chainId: sepolia.id, contract, id: market.id, bidder: sender, points: value, salt })]);
      }); }}><label>{mine.committed ? 'Replace your sealed bid' : 'Sealed bid (points)'}<input type="number" min={String(market.floor)} step="1" value={points} onChange={(event) => setPoints(event.target.value)} required /></label><button className="primary" disabled={busy}>Seal bid</button></form>}
      {mine.committed && phase.startsWith('Bidding') && <p className="muted">Your bid is sealed. Keep this browser: the reveal key is stored here.</p>}
      {phase === 'Reveal window' && mine.committed && <button className="primary" disabled={busy} onClick={() => run((write, sender) => {
        const saved = JSON.parse(localStorage.getItem(saltKey(market.id, sender)) ?? 'null');
        if (!saved) throw new Error('This browser does not have the reveal key for your bid.');
        return write('reveal', [market.id, BigInt(saved.points), saved.salt]);
      })}>Reveal my bid</button>}
    </>}

    {market.kind === 2 && <>
      {book && (() => {
        const preview = clearBatch(book.buyOrders.map((o) => o.points), book.sellOrders.map((o) => o.points));
        return <><p>Bids: {book.buyOrders.map((o) => String(o.points)).join(', ') || 'none'} pts<br />Asks: {book.sellOrders.map((o) => `${o.points} (#${o.tokenId})`).join(', ') || 'none'}</p>
          <p>{market.settled ? `Cleared at ${market.result} pts.` : preview.matched ? `If it closed now: ${preview.matched} units at ${preview.price} pts.` : 'No crossing orders yet.'}</p></>;
      })()}
      {phase === 'Open' && !mine.ordered && <form className="fields" onSubmit={(event) => { event.preventDefault(); const sell = event.nativeEvent.submitter?.value === 'sell'; run(async (write, sender) => {
        const value = BigInt(points);
        if (!sell) return write('order', [market.id, false, value, 0n]);
        const id = BigInt(tokenId);
        const token = { address: market.collection, abi: tokenAbi };
        if (!same(await reader.readContract({ ...token, functionName: 'ownerOf', args: [id] }), sender)) throw new Error('Your wallet does not own that token.');
        const [approved, all] = await Promise.all([reader.readContract({ ...token, functionName: 'getApproved', args: [id] }), reader.readContract({ ...token, functionName: 'isApprovedForAll', args: [sender, contract] })]);
        if (!same(approved, contract) && !all) await write('approve', [contract, id], market.collection, tokenAbi);
        return write('order', [market.id, true, value, id]);
      }); }}><label>Points<input type="number" min="1" step="1" value={points} onChange={(event) => setPoints(event.target.value)} required /></label><label>Token ID (sell only)<input inputMode="numeric" value={tokenId} onChange={(event) => setTokenId(event.target.value)} placeholder="for sell orders" /></label><div className="pick-options"><button value="buy" disabled={busy}>Place buy order</button><button value="sell" disabled={busy || !tokenId}>Escrow and sell</button></div></form>}
      {mine.ordered && !market.settled && <p className="muted">Your order is in this batch.</p>}
    </>}

    {market.kind === 3 && <>
      <div className="pick-options" role="group" aria-label={question}>{options.map((option, index) => {
        const total = tally ? Number(tally[0] + tally[1] + tally[2]) : 0;
        const votes = tally ? Number(tally[index]) : 0;
        const won = market.settled && Number(market.result) === index + 1;
        return <button key={option} aria-pressed={mine.pick === index + 1 || won} disabled={busy || phase !== 'Open' || mine.pick !== 0} onClick={() => run((write) => write('pick', [market.id, index + 1]))}>{option} · {votes}{total ? ` (${Math.round(votes * 100 / total)}%)` : ''}{won ? ' ✓' : ''}</button>;
      })}</div>
      {mine.pick !== 0 && <p className="muted">You picked {options[mine.pick - 1]}.</p>}
      {phase === 'Awaiting resolution' && creator && <div className="pick-options">{options.map((option, index) => <button key={option} disabled={busy} onClick={() => run((write) => write('resolve', [market.id, index + 1]))}>Resolve: {option}</button>)}</div>}
    </>}

    {phase === 'Ready to close' && <button disabled={busy} onClick={() => run((write) => write('closeAuction', [market.id]))}>{market.kind === 2 ? 'Run the batch clearing' : 'Close and settle'}</button>}
    <p className="muted">Closes {new Date(Number(market.close) * 1000).toLocaleString()}{market.kind === 1 ? ` · reveals until ${new Date(Number(market.revealEnd) * 1000).toLocaleString()}` : ''} · creator {short(market.creator)} · 0 ETH value</p>
  </article>;
}

function OpenForm({ id, product, busy, run }) {
  const format = formats[id];
  const physical = product.type === PHYSICAL;
  return <form className="format-open" onSubmit={(event) => { event.preventDefault(); const fields = new FormData(event.currentTarget); run(async (write, sender) => {
    const minutes = BigInt(fields.get('minutes'));
    if (id === 'prediction') {
      const choices = String(fields.get('options')).split(',').map((value) => value.trim()).filter(Boolean);
      if (choices.length < 2 || choices.length > 3) throw new Error('Give two or three comma-separated outcomes.');
      const title = [String(fields.get('title')).trim(), ...choices].join(' | ');
      if (new TextEncoder().encode(title).length > 160) throw new Error('Shorten the question; it must fit in 160 bytes.');
      return write('open', [3, title, zeroAddress, 0n, minutes * 60n, 0n, 0n, 0n]);
    }
    const collection = String(fields.get('collection')).trim();
    if (!isAddress(collection)) throw new Error('Enter the ERC-721 collection address.');
    const name = String(fields.get('title')).trim();
    const title = fields.get('physical') ? physicalLotPrefix + name : name;
    if (!name || new TextEncoder().encode(title).length > 160) throw new Error('Use a title under 160 bytes.');
    const tokenId = BigInt(fields.get('token') || '0');
    if (id === 'dutch' || id === 'sealed') {
      const token = { address: collection, abi: tokenAbi };
      if (!same(await reader.readContract({ ...token, functionName: 'ownerOf', args: [tokenId] }), sender)) throw new Error('Your wallet does not own that token.');
      const [approved, all] = await Promise.all([reader.readContract({ ...token, functionName: 'getApproved', args: [tokenId] }), reader.readContract({ ...token, functionName: 'isApprovedForAll', args: [sender, contract] })]);
      if (!same(approved, contract) && !all) await write('approve', [contract, tokenId], collection, tokenAbi);
    }
    const reveal = id === 'sealed' ? BigInt(fields.get('reveal')) * 60n : 0n;
    return write('open', [format.kind, title, collection, tokenId, minutes * 60n, reveal, BigInt(fields.get('ceiling') ?? 0), BigInt(fields.get('floor') ?? 0)]);
  }); }}>
    <h3>List on Sepolia as a {format.name.toLowerCase()}</h3>
    <label>{id === 'prediction' ? 'Question' : 'Lot title'}<input name="title" defaultValue={id === 'prediction' ? product.question : product.title} required /></label>
    {id === 'prediction' ? <label>Outcomes (comma separated)<input name="options" defaultValue={product.options.join(', ')} required /></label> : <>
      <label className="check"><input type="checkbox" name="physical" defaultChecked={physical} /> Physical item with an onchain receipt</label>
      <div className="fields collection-fields"><label>ERC-721 collection<input name="collection" placeholder="0x…" required /></label>{id !== 'batch' && <label>Token ID<input name="token" inputMode="numeric" pattern="[0-9]+" required /></label>}</div>
    </>}
    <div className="fields">
      <label>Open for (minutes)<input name="minutes" type="number" min="1" max="43200" defaultValue="30" required /></label>
      {id === 'dutch' && <><label>Start price<input name="ceiling" type="number" min="2" defaultValue={product.ceiling} required /></label><label>Floor<input name="floor" type="number" min="1" defaultValue={product.floor} required /></label></>}
      {id === 'sealed' && <><label>Reserve<input name="floor" type="number" min="1" defaultValue={product.floor} required /></label><label>Reveal window (minutes)<input name="reveal" type="number" min="1" max="10080" defaultValue="15" required /></label></>}
    </div>
    <p className="muted">{id === 'dutch' || id === 'sealed' ? 'The token is escrowed when the market opens.' : id === 'batch' ? 'Sellers escrow their own tokens when they place sell orders.' : 'Picks carry no stake.'} 0 ETH value; network gas applies.</p>
    <button className="primary" disabled={busy || !configured}>Open {format.name.toLowerCase()}</button>
  </form>;
}

export default function Formats() {
  const [active, setActive] = useState('dutch');
  const [chosen, setChosen] = useState(0);
  const [account, setAccount] = useState('');
  const [markets, setMarkets] = useState([]);
  const [now, setNow] = useState(0n);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const format = formats[active];
  const product = format.products[chosen];

  const refresh = useCallback(async () => {
    if (!configured) return;
    const count = await reader.readContract({ address: contract, abi: formatsAbi, functionName: 'count' });
    const ids = Array.from({ length: Number(count > 30n ? 30n : count) }, (_, i) => count - BigInt(i));
    setMarkets(await Promise.all(ids.map(async (id) => ({ id, ...await reader.readContract({ address: contract, abi: formatsAbi, functionName: 'getMarket', args: [id] }) }))));
  }, []);
  useEffect(() => {
    const update = () => refresh().catch(() => setStatus('Could not read the MarketFormats contract.'));
    update();
    const tick = () => setNow(BigInt(Math.floor(Date.now() / 1000)));
    tick();
    const clock = setInterval(tick, 1000);
    const poll = setInterval(update, 8000);
    window.ethereum?.request({ method: 'eth_accounts' }).then((accounts) => setAccount(accounts[0] ?? '')).catch(() => {});
    return () => { clearInterval(clock); clearInterval(poll); };
  }, [refresh]);

  async function run(fn) {
    setBusy(true); setStatus('');
    try {
      const { client, account: sender } = await connect();
      setAccount(sender);
      const write = async (functionName, args, target = contract, abi = formatsAbi) => {
        const hash = await client.writeContract({ account: sender, address: target, abi, functionName, args, value: 0n });
        const receipt = await reader.waitForTransactionReceipt({ hash });
        if (receipt.status !== 'success') throw new Error('Transaction reverted.');
        return hash;
      };
      const hash = await fn(write, sender);
      if (hash) setStatus(`Confirmed on Sepolia · ${hash}`);
      await refresh();
    } catch (error) { setStatus(error.shortMessage ?? error.message); }
    finally { setBusy(false); }
  }

  const live = markets.filter((market) => market.kind === format.kind);
  return <section className="cabinet pick-section" aria-labelledby="formats-title">
    <div className="cabinet-heading"><div><p className="eyebrow">MARKET FORMATS</p><h2 id="formats-title">Four ways to sell</h2><p>Antiques with onchain receipts and Cabinet NFTs, each run through a different market. Try any lot in practice mode, or open a real one on Sepolia.</p></div></div>
    <div className="cabinet-filters" role="group" aria-label="Market formats">{formatIds.map((id) => <button key={id} type="button" aria-pressed={active === id} onClick={() => { setActive(id); setChosen(0); }}>{formats[id].name}</button>)}</div>
    <p className="format-rule">{format.rule}</p>
    <div className="cabinet-grid format-products">{format.products.map((item, index) => <button type="button" className="piece format-product" key={item.title} aria-pressed={chosen === index} onClick={() => setChosen(index)}>
      <div className="piece-picture"><img src={`/cabinet/item-${item.image}.webp`} alt={item.title} width="600" height="600" loading="lazy" /><span>{item.type}</span></div>
      <div className="piece-caption"><h3>{item.title}</h3><p>{item.note}</p></div>
    </button>)}</div>
    <div className="prediction-grid">
      <article className="prediction-card"><p className="eyebrow">PRACTICE · {product.type}</p><h3>{product.title}</h3><Practice id={active} product={product} /></article>
      <article className="prediction-card">{configured ? <OpenForm key={`${active}-${chosen}`} id={active} product={product} busy={busy} run={run} /> : <><h3>Run it on Sepolia</h3><p>The MarketFormats contract is not configured for this site yet. Deploy it, then set <code>NEXT_PUBLIC_FORMATS_ADDRESS</code>.</p><a className="manage-governance" href="/deploy">Deploy MarketFormats</a></>}</article>
    </div>
    {configured && <><h3 className="format-live-title">Live {format.name.toLowerCase()}s</h3>{live.length ? <div className="prediction-grid">{live.map((market) => <LiveMarket key={String(market.id)} market={market} account={account} now={now} busy={busy} run={run} />)}</div> : <p>No {format.name.toLowerCase()}s are open yet. List one of the lots above.</p>}</>}
    {status && <p role="status" className="notice">{status}</p>}
    <div hidden={active !== 'prediction'}><Picks /></div>
  </section>;
}
