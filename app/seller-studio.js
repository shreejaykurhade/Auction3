'use client';

import { useEffect, useState } from 'react';

export default function SellerStudio({ initialItem, account, busy, configured, onConnect, onList, ownLots, onPick }) {
  const [duration, setDuration] = useState({ days: '0', hours: '0', minutes: '10' });
  const [mode, setMode] = useState('immediate');
  const [kind, setKind] = useState('digital');
  const [extension, setExtension] = useState('20');
  const [item, setItem] = useState(initialItem ?? { title: '', collection: '', id: '' });
  const [inventory, setInventory] = useState({ account: '', items: [] });
  useEffect(() => {
    if (!account) return;
    const controller = new AbortController();
    fetch(`/api/inventory?account=${encodeURIComponent(account)}`, { signal: controller.signal })
      .then(async (response) => ({ ok: response.ok, ...await response.json() }))
      .then((result) => { if (!controller.signal.aborted) setInventory({ ...result, account }); })
      .catch(() => { if (!controller.signal.aborted) setInventory({ account, error: 'Wallet inventory could not be loaded.' }); });
    return () => controller.abort();
  }, [account]);
  const total = Number(duration.days) * 1440 + Number(duration.hours) * 60 + Number(duration.minutes);
  const validDuration = Number.isInteger(total) && total >= 1 && total <= 43200;
  return <section id="seller" className="panel seller-studio">
    <div className="section-top"><div><p className="eyebrow">SELLER STUDIO</p><h2>List an item</h2><a className="manage-governance" href="/mint">Mint the digital collection</a></div>{!account && <button type="button" onClick={onConnect} disabled={busy}>Connect seller wallet</button>}</div>
    {ownLots.length > 0 && <div className="own-lots"><h3>Your listings in this catalogue</h3><div className="chips">{ownLots.map((lot) => <button type="button" key={String(lot.id)} onClick={() => onPick(lot.id)}>{lot.title}</button>)}</div></div>}
    <form onSubmit={(event) => { event.preventDefault(); onList(new FormData(event.currentTarget), total, mode); }}>
      <fieldset><legend>Item</legend>
      <label>Item type<select name="kind" value={kind} onChange={(event) => setKind(event.target.value)}><option value="digital">Digital collectible</option><option value="physical">Physical item with an onchain receipt</option></select></label>
      {kind === 'physical' && <p>The receipt identifies the item onchain. Use a receipt that describes the item and its delivery or pickup terms. You arrange delivery with the winner.</p>}
      {account && <div className="inventory"><h3>Wallet inventory</h3>{inventory.account !== account ? <p>Looking up Sepolia collectibles…</p> : inventory.error ? <p>{inventory.error}</p> : inventory.items?.length ? <><div className="chips">{inventory.items.map((owned) => <button type="button" key={`${owned.collection}-${owned.id}`} onClick={() => setItem(owned)}>{owned.title} · #{owned.id}</button>)}</div>{inventory.more && <p>Showing the first page. Enter other tokens manually below.</p>}</> : <p>No indexed ERC-721s found. You can enter a collection and token ID below.</p>}</div>}
      <label>Lot title<input name="title" maxLength="100" placeholder="e.g. Founder’s pass" value={item.title} onChange={(event) => setItem({ ...item, title: event.target.value })} required /></label>
      <div className="fields collection-fields"><label>ERC-721 collection<input name="collection" placeholder="0x…" value={item.collection} onChange={(event) => setItem({ ...item, collection: event.target.value })} required /></label><label>Token ID<input name="token" inputMode="numeric" pattern="[0-9]+" placeholder="1" value={item.id} onChange={(event) => setItem({ ...item, id: event.target.value })} required /></label></div><p className="muted">Auction3 checks that the connected wallet owns this token before requesting approval.</p></fieldset>
      <fieldset><legend>Auction rules</legend><div className="fields"><label>Opening bid (points)<input name="opening" type="number" min="1" step="1" defaultValue="10" required /></label><label>Bid increment (points)<input name="step" type="number" min="1" step="1" defaultValue="1" required /></label></div>
      <div className="duration-fields">{Object.keys(duration).map((unit) => <label key={unit}>{unit[0].toUpperCase() + unit.slice(1)}<input type="number" min="0" max={{ days: 30, hours: 23, minutes: 59 }[unit]} step="1" value={duration[unit]} onChange={(event) => setDuration({ ...duration, [unit]: event.target.value })} required /></label>)}</div>
      <p className="muted">{validDuration ? `${Math.floor(total / 1440)}d ${Math.floor(total % 1440 / 60)}h ${total % 60}m from the moment bidding opens.` : 'Choose a duration from 1 minute to 30 days.'}</p>
      <div className="fields"><label>Late bid extension<select name="window" value={extension} onChange={(event) => setExtension(event.target.value)}><option value="0">Off</option><option value="20">20 seconds</option><option value="60">1 minute</option><option value="120">2 minutes</option></select></label>{extension !== '0' && <label>Total extension cap (minutes)<input name="maxExtension" type="number" min={Math.ceil(Number(extension) / 60)} max="60" defaultValue="2" required /></label>}</div></fieldset>
      <fieldset><legend>Launch and seller agent</legend><label>Who opens bidding?<select value={mode} onChange={(event) => setMode(event.target.value)}><option value="immediate">Open when listing confirms</option><option value="agent">Seller or item agent opens bidding</option></select></label>
      {mode === 'agent' && <label>Seller agent wallet<input name="agent" placeholder="0x…" required /><span className="muted">Assign the wallet used by your seller-agent worker. It can open this lot, and the seller can also open it from the auction room.</span></label>}</fieldset>
      <p className="muted">Rules are locked when listed. The {kind === 'physical' ? 'item receipt' : 'collectible'} goes into escrow. Bids and settlement send 0 ETH in value; network gas applies.</p>
      <button className="primary" disabled={!configured || !account || busy || !validDuration}>{busy ? 'Waiting for confirmation…' : mode === 'agent' ? 'Escrow item and assign agent' : 'Escrow item and open bidding'}</button>
    </form>
  </section>;
}
