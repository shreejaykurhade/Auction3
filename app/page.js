'use client';

import { useCallback, useEffect, useState } from 'react';
import { createPublicClient, createWalletClient, custom, http, isAddress, parseAbi, zeroAddress } from 'viem';
import { sepolia } from 'viem/chains';
import { auctionAbi, displayLotTitle, isPhysicalLot, physicalLotPrefix } from '../lib/auction';
import GovernancePanel from './governance-panel';
import SellerStudio from './seller-studio';
import Cabinet, { pieceArtwork } from './cabinet';
import Formats from './formats';
import { governedAccount } from '../lib/governance';

const address = process.env.NEXT_PUBLIC_AUCTION_ADDRESS?.trim();
const reader = createPublicClient({ chain: sepolia, transport: http(process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL?.trim() || undefined) });
const collectionAbi = parseAbi(['function approve(address spender,uint256 tokenId)', 'function ownerOf(uint256 tokenId) view returns (address)', 'function getApproved(uint256 tokenId) view returns (address)', 'function isApprovedForAll(address owner,address operator) view returns (bool)']);
const short = (value) => `${value.slice(0, 6)}…${value.slice(-4)}`;
const same = (a, b) => Boolean(a && b && a.toLowerCase() === b.toLowerCase());
function clockText(seconds) {
  const hours = Math.floor(seconds / 3600);
  return `${String(hours).padStart(2, '0')}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}
function lotState(lot, now) {
  if (lot.cancelled) return 'Cancelled';
  if (lot.closed) return lot.high ? 'Settled' : 'Returned';
  if (lot.awaitingStart) return 'Ready to launch';
  return lot.end <= now ? 'Awaiting settlement' : 'Live';
}

async function wallet() {
  if (!window.ethereum) throw new Error('Open Auction3 with a browser wallet.');
  const client = createWalletClient({ chain: sepolia, transport: custom(window.ethereum) });
  const [account] = await client.requestAddresses();
  if (await client.getChainId() !== sepolia.id) await client.switchChain({ id: sepolia.id });
  return { client, account };
}

export default function Market() {
  const [account, setAccount] = useState('');
  const [lots, setLots] = useState([]);
  const [selected, select] = useState(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [amount, setAmount] = useState('');
  const [now, setNow] = useState(0);
  const [view, setView] = useState('auctions');
  const [prefill, setPrefill] = useState(null);
  const [history, setHistory] = useState(null);
  const [historyError, setHistoryError] = useState(false);
  const configured = Boolean(address && isAddress(address));
  const refresh = useCallback(async () => {
    if (!configured) return;
    const count = await reader.readContract({ address, abi: auctionAbi, functionName: 'count' });
    const ids = Array.from({ length: Number(count > 12n ? 12n : count) }, (_, i) => count - BigInt(i));
    const rows = await Promise.all(ids.map(async (id) => ({ id, ...await reader.readContract({ address, abi: auctionAbi, functionName: 'getLot', args: [id] }) })));
    setLots(rows);
  }, [configured]);
  useEffect(() => {
    const update = () => refresh().catch(() => setStatus('Could not read the auction contract. Check the Sepolia connection.'));
    update();
    setNow(Date.now());
    const clock = setInterval(() => setNow(Date.now()), 1000);
    const poll = setInterval(update, 6000);
    return () => { clearInterval(clock); clearInterval(poll); };
  }, [refresh]);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const collection = params.get('collection');
    const id = params.get('token');
    if (isAddress(collection ?? '') && /^\d{1,78}$/.test(id ?? '')) {
      setPrefill({ collection, id, title: (params.get('title') || `Collectible #${id}`).slice(0, 100) });
      setView('seller');
    }
    const provider = window.ethereum;
    if (!provider?.on) return;
    let current = true;
    const update = (accounts) => { if (current) setAccount(accounts[0] ?? ''); };
    provider.request({ method: 'eth_accounts' }).then(update).catch(() => {});
    provider.on('accountsChanged', update);
    return () => { current = false; provider.removeListener?.('accountsChanged', update); };
  }, []);
  const lot = lots.find((row) => row.id === selected) ?? lots[0];
  const chainTime = BigInt(Math.floor(now / 1000));
  const seconds = lot ? Math.max(0, Number(lot.end - chainTime)) : 0;
  const currentState = lot ? lotState(lot, chainTime) : '';
  const seller = same(account, lot?.seller);
  const operator = same(account, lot?.sellerAgent);
  const ownLots = lots.filter((entry) => same(account, entry.seller));
  const lotId = lot?.id;
  const highBid = lot?.high;
  const artwork = lot ? pieceArtwork(lot.title) : null;
  const physicalLot = Boolean(lot && isPhysicalLot(lot.title));
  useEffect(() => {
    if (lotId === undefined) return;
    let current = true;
    setHistory(null);
    setHistoryError(false);
    if (highBid === 0n) { setHistory([]); return; }
    reader.getBlockNumber().then((block) => reader.getContractEvents({ address, abi: auctionAbi, eventName: 'BidAccepted', args: { id: lotId }, fromBlock: block > 700n ? block - 700n : 0n, toBlock: block })).then((events) => {
      if (current) setHistory(events.reverse().slice(0, 10));
    }).catch(() => { if (current) setHistoryError(true); });
    return () => { current = false; };
  }, [lotId, highBid]);

  async function action(fn) {
    setBusy(true); setStatus('');
    try {
      const connection = await wallet();
      setAccount(connection.account);
      const write = async (functionName, args, target = address, abi = auctionAbi) => {
        const hash = await connection.client.writeContract({ account: connection.account, address: target, abi, functionName, args, value: 0n });
        const receipt = await reader.waitForTransactionReceipt({ hash });
        if (receipt.status !== 'success') throw new Error('Transaction reverted.');
        return hash;
      };
      const hash = await fn(write, connection.account);
      if (hash) setStatus(`Confirmed on Sepolia · ${hash}`);
      await refresh();
    } catch (error) { setStatus(error.shortMessage ?? error.message); }
    finally { setBusy(false); }
  }

  function list(fields, minutes, mode) {
    action(async (write, sender) => {
      const collection = fields.get('collection');
      if (!isAddress(collection)) throw new Error('Enter a valid collectible contract address.');
      const id = BigInt(fields.get('token'));
      const name = displayLotTitle(String(fields.get('title')).trim());
      const title = fields.get('kind') === 'physical' ? physicalLotPrefix + name : name;
      const opening = BigInt(fields.get('opening'));
      const increment = BigInt(fields.get('step'));
      const agent = mode === 'agent' ? String(fields.get('agent')).trim() : zeroAddress;
      if (!isAddress(agent) || (mode === 'agent' && (same(agent, zeroAddress) || same(agent, sender)))) throw new Error('Use a separate seller-agent wallet address.');
      if (!name || new TextEncoder().encode(title).length > 100) throw new Error('Use a shorter item title. The onchain title, including the item type, must fit in 100 bytes.');
      const limit = (1n << 128n) - 1n;
      if (opening < 1n || opening > limit || increment < 1n || increment > limit) throw new Error('Opening bid and increment must fit in uint128.');
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > 43200) throw new Error('Choose a valid auction duration.');
      const window = Number(fields.get('window'));
      const maxExtension = window ? Number(fields.get('maxExtension')) * 60 : 0;
      const token = { address: collection, abi: collectionAbi };
      const owner = await reader.readContract({ ...token, functionName: 'ownerOf', args: [id] });
      if (!same(owner, sender)) throw new Error('This collectible is not owned by your connected wallet.');
      const [approved, operator] = await Promise.all([
        reader.readContract({ ...token, functionName: 'getApproved', args: [id] }),
        reader.readContract({ ...token, functionName: 'isApprovedForAll', args: [sender, address] }),
      ]);
      if (!same(approved, address) && !operator) await write('approve', [address, id], collection, collectionAbi);
      return write('createManagedLot', [collection, id, title, BigInt(minutes) * 60n, opening, increment, agent, window, maxExtension]);
    });
  }

  function pick(id) { select(id); setAmount(''); setView('auctions'); }

  return <main>
    <header><a href="/" className="brand">Auction<span>3</span></a><div className="header-actions"><span className="network">Sepolia</span><button disabled={busy} onClick={() => action(async () => {})}>{account ? short(account) : 'Connect wallet'}</button></div></header>
    <section className="auction-hero"><div className="hero-copy"><p className="eyebrow">THE SEPOLIA AUCTION HOUSE</p><h1>Going once.<br/><em>Going twice.</em></h1><p>Explore antiques, curiosities, and digital collectibles. Bid live against collectors and their agents.</p><div className="hero-actions"><a className="primary hero-button" href="#market" onClick={() => setView('auctions')}>Enter auction floor</a><a className="hero-button secondary" href="#cabinet" onClick={() => setView('auctions')}>Explore collection</a></div></div><figure className="hero-art"><img src="/cabinet/item-1.webp" alt="Spiraling ammonite fossil on a museum backdrop" width="600" height="600"/><figcaption>From the Cabinet of Curiosities<br/><strong>Ammonite Spiral</strong></figcaption></figure></section>
    <div id="market" className="market-anchor" />
    <nav className="market-nav" aria-label="Auction workspace">{[['auctions', 'Auction floor'], ['seller', 'Seller studio'], ['formats', 'Market formats'], ['governance', 'Governed accounts']].map(([key, label]) => <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}>{label}</button>)}</nav>
    {!configured && <p role="status" className="notice">The auction contract has not been configured. <a className="manage-governance" href="/deploy">Deploy Auction3 on Sepolia</a></p>}
    {view === 'seller' && <SellerStudio initialItem={prefill} account={account} configured={configured} busy={busy} onConnect={() => action(async () => {})} onList={list} ownLots={ownLots} onPick={pick} />}
    {view === 'governance' && <GovernancePanel wallet={account} />}
    <div hidden={view !== 'formats'}><Formats /></div>
    {view === 'auctions' && <div className="auction-floor">
      <section className="panel catalogue"><h2>Catalogue</h2>{lots.length ? <ul>{lots.map((row) => <li key={String(row.id)}><button aria-pressed={lot?.id === row.id} onClick={() => pick(row.id)}><strong>{displayLotTitle(row.title)}</strong><span>{lotState(row, chainTime)} · {isPhysicalLot(row.title) ? 'Physical item' : 'Digital collectible'}</span></button></li>)}</ul> : <><p>No lots have been listed.</p><button onClick={() => setView('seller')}>Open seller studio</button></>}</section>
      <section className="panel auction-room"><div className="section-top"><div><p className="eyebrow">AUCTION ROOM</p><h2>{lot ? displayLotTitle(lot.title) : 'Waiting for a listing'}</h2></div>{lot && <span className="auction-state" data-live={currentState === 'Live'}>{currentState}</span>}</div>
        {!lot ? <p>Choose a listing to see its rules, countdown, and bids.</p> : <>
          {physicalLot && <p><strong>Physical item.</strong> The seller arranges delivery or pickup with the winner. Auction3 settles the onchain receipt and does not verify authenticity or fulfillment.</p>}
          {artwork && <figure className="lot-art"><img src={artwork.url} width="600" height="600" alt={`Collection illustration for ${lot.title}`} /><figcaption>{artwork.caption}</figcaption></figure>}
          <div className="metrics"><div><small>{lot.closed || currentState === 'Awaiting settlement' ? 'Winning bid' : 'Highest bid'}</small><strong>{lot.high ? `${lot.high} pts` : '—'}</strong></div><div><small>{currentState === 'Live' ? 'Time left' : 'Payment amount'}</small><strong>{currentState === 'Live' ? clockText(seconds) : '0 ETH'}</strong></div></div>
          {lot.leader !== zeroAddress && <p>{currentState === 'Settled' ? 'Winner' : 'Leading bidder'} · {short(lot.leader)}{same(lot.leader, governedAccount) && <strong className="agent-badge"> · Bloxchain governed agent</strong>}</p>}
          {currentState === 'Live' && !seller && !operator && !same(account, lot.leader) && <form className="bid-entry" onSubmit={(event) => { event.preventDefault(); action((write) => write('bidManually', [lot.id, BigInt(amount)])); }}><label>Bid in points<input type="number" min={String(lot.high ? lot.high + lot.increment : lot.reserve)} step="1" placeholder={String(lot.high ? lot.high + lot.increment : lot.reserve)} value={amount} onChange={(event) => setAmount(event.target.value)} required /></label><button className="primary" disabled={busy}>Place bid</button></form>}
          {currentState === 'Live' && (seller || operator) && <p>You can monitor this lot. Seller and seller-agent wallets cannot bid on it.</p>}
          {currentState === 'Live' && same(account, lot.leader) && <p>You’re leading this auction.</p>}
          <div className="lot-controls">{currentState === 'Ready to launch' && (seller || operator) && <button className="primary" disabled={busy} onClick={() => action((write) => write('activateLot', [lot.id]))}>Open bidding</button>}
          {currentState === 'Awaiting settlement' && <button className="primary" disabled={busy} onClick={() => action((write) => write('settle', [lot.id]))}>{physicalLot ? 'Settle item receipt' : lot.high ? 'Settle and deliver collectible' : 'Return collectible to seller'}</button>}
          {seller && !lot.closed && !lot.high && <button disabled={busy} onClick={() => action((write) => write('cancelLot', [lot.id]))}>Cancel and reclaim item</button>}</div>
          <details className="auction-rules" open><summary>Auction rules</summary><dl className="rules-grid"><div><dt>Opening bid</dt><dd>{String(lot.reserve)} pts</dd></div><div><dt>Minimum increment</dt><dd>{String(lot.increment)} pts</dd></div><div><dt>Duration</dt><dd>{clockText(Number(lot.duration))}</dd></div><div><dt>Late bid extension</dt><dd>{lot.extensionWindow ? `${lot.extensionWindow}s · maximum ${lot.awaitingStart ? Number(lot.hardEnd) : Number(lot.hardEnd - lot.startsAt - lot.duration)}s total` : 'Off'}</dd></div><div><dt>Seller</dt><dd>{short(lot.seller)}</dd></div><div><dt>Seller agent</dt><dd>{lot.sellerAgent === zeroAddress ? 'None' : short(lot.sellerAgent)}</dd></div></dl><a className="chain-address" href={`https://sepolia.etherscan.io/token/${lot.collection}?a=${lot.tokenId}`} target="_blank" rel="noreferrer">Collectible #{String(lot.tokenId)}</a><p className="muted">Bids are points. Winning payment is 0 ETH. Network gas applies.</p></details>
          <section className="bid-history"><h3>Recent confirmed bids</h3>{historyError ? <p>Bid history is temporarily unavailable.</p> : !history ? <p>Loading bids…</p> : history.length ? <ol>{history.map((event) => <li key={`${event.transactionHash}-${event.logIndex}`}><span>{short(event.args.bidder)}{same(event.args.bidder, governedAccount) && <strong className="agent-badge"> · Bloxchain agent</strong>}</span><a className="chain-address" href={`https://sepolia.etherscan.io/tx/${event.transactionHash}`} target="_blank" rel="noreferrer">{String(event.args.amount)} pts</a></li>)}</ol> : <p>{lot.high ? 'No bids in the recent block window.' : 'No confirmed bids yet.'}</p>}</section>
        </>}
      </section>
    </div>}
    {view === 'auctions' && <Cabinet />}
    {status && <p role="status" className="notice">{status}</p>}
  </main>;
}
