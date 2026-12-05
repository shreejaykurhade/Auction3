'use client';

import { useState } from 'react';
import Picks from './picks';

const formats = [
  { id: 'dutch', name: 'Dutch auction', title: 'Brass Surveyor Compass', image: 6, type: 'Physical item example', detail: 'A patinated brass compass. In a real listing, the seller supplies an item receipt and pickup or shipping terms.' },
  { id: 'sealed', name: 'Sealed-bid auction', title: 'Enamel Pocket Watch', image: 7, type: 'Physical item example', detail: 'A cream enamel dial with a pocket chain. In a real listing, condition and fulfillment terms come from the seller.' },
  { id: 'batch', name: 'Batch auction', title: 'Ammonite Spiral', image: 1, type: 'NFT example', detail: 'A digital fossil collectible used to illustrate a uniform clearing price across matching orders.' },
  { id: 'prediction', name: 'Prediction market', title: 'Amber Insect Inclusion', image: 3, type: 'NFT example', detail: 'A digital collectible from the Cabinet. Use the separate event cards below to try prediction picks.' },
];

export default function Formats() {
  const [active, setActive] = useState('dutch');
  const [quote, setQuote] = useState(100);
  const [accepted, setAccepted] = useState(null);
  const [sealedBid, setSealedBid] = useState('');
  const [committed, setCommitted] = useState(null);
  const [revealed, setRevealed] = useState(false);
  const [cleared, setCleared] = useState(false);
  const format = formats.find((entry) => entry.id === active);
  const bids = [92, 78, 56];
  const asks = [40, 65, 80];
  const matches = bids.filter((bid, index) => bid >= asks[index]).length;

  return <section className="cabinet pick-section" aria-labelledby="formats-title">
    <div className="cabinet-heading"><div><p className="eyebrow">FORMAT PREVIEWS</p><h2 id="formats-title">Four ways to run a market</h2><p>Practice with example lots. These controls use local state and send no onchain transactions.</p></div></div>
    <div className="cabinet-filters" role="group" aria-label="Market formats">{formats.map(({ id, name }) => <button key={id} type="button" aria-pressed={active === id} onClick={() => setActive(id)}>{name}</button>)}</div>
    <div className="prediction-grid">
      <article className="piece"><div className="piece-picture"><img src={`/cabinet/item-${format.image}.webp`} alt={format.title} width="600" height="600" loading="lazy" /><span>{format.type}</span></div><div className="piece-caption"><h3>{format.title}</h3><p>{format.detail}</p></div></article>
      <article className="prediction-card"><h3>{format.name}</h3>
        {active === 'dutch' && <><p>The asking price falls from 100 points toward a floor of 20. The first buyer to accept takes the lot.</p><p><strong>{accepted ?? quote} pts</strong></p><div className="pick-options"><button disabled={accepted !== null || quote === 20} onClick={() => setQuote(Math.max(20, quote - 10))}>Advance price step</button><button disabled={accepted !== null} onClick={() => setAccepted(quote)}>Accept this price</button><button onClick={() => { setQuote(100); setAccepted(null); }}>Restart</button></div>{accepted !== null && <p role="status">Example lot accepted at {accepted} points.</p>}</>}
        {active === 'sealed' && <><p>Enter a private practice bid. Reveal it after entry closes to compare it with a simulated 65-point bid.</p><form onSubmit={(event) => { event.preventDefault(); setCommitted(Number(sealedBid)); }}><label>Bid points<input type="number" min="1" max="1000" step="1" value={sealedBid} required disabled={committed !== null} onChange={(event) => setSealedBid(event.target.value)} /></label><button disabled={committed !== null}>Lock practice bid</button></form>{committed !== null && <div className="pick-options"><button disabled={revealed} onClick={() => setRevealed(true)}>Close and reveal</button><button onClick={() => { setCommitted(null); setRevealed(false); setSealedBid(''); }}>Restart</button></div>}{revealed && <p role="status">Your bid: {committed} pts. {committed > 65 ? 'You win.' : committed === 65 ? 'The bids are tied.' : 'The competing bid wins.'}</p>}</>}
        {active === 'batch' && <><p>Sort buy orders high to low and sell orders low to high, then match each pair while the bid covers the ask.</p><p>Buy orders: {bids.join(', ')} points<br />Sell orders: {asks.join(', ')} points</p><button onClick={() => setCleared(!cleared)}>{cleared ? 'Reset preview' : 'Clear the batch'}</button>{cleared && <p role="status">{matches} matched pairs clear at {asks[matches - 1]} points, the highest matched ask.</p>}</>}
        {active === 'prediction' && <p>Choose an outcome on an event below. These picks have no stake, live odds, or payout.</p>}
      </article>
    </div>
    <div hidden={active !== 'prediction'}><Picks /></div>
  </section>;
}
