'use client';

import { useState } from 'react';

const markets = [
  { id: 'football', category: 'Football', title: 'Who will win the next Real Madrid vs. Barcelona match?', options: ['Real Madrid', 'Barcelona', 'Draw'] },
  { id: 'politics', category: 'US elections', title: 'Will Donald Trump win the next U.S. presidential election?', options: ['Yes', 'No'] },
];

export default function Picks() {
  const [picks, setPicks] = useState({});
  return <section className="cabinet pick-section" id="picks" aria-labelledby="picks-title">
    <div className="cabinet-heading"><div><p className="eyebrow">PREDICTION PREVIEW</p><h2 id="picks-title">Make your pick</h2><p>Try a prediction. Picks stay on this page and carry no stake or payout.</p></div></div>
    <div className="prediction-grid">{markets.map(({ id, category, title, options }) => <article className={`prediction-card prediction-${id}`} key={id}>
      <p className="eyebrow">{category}</p><h3>{title}</h3>
      <div className="pick-options" role="group" aria-label={title}>{options.map((option) => <button key={option} type="button" aria-pressed={picks[id] === option} onClick={() => setPicks({ ...picks, [id]: option })}>{option}</button>)}</div>
      {picks[id] && <p className="pick-result" role="status">Your pick: <strong>{picks[id]}</strong></p>}
    </article>)}</div>
  </section>;
}
