'use client';

import { useState } from 'react';

const pieces = [
  ['Ammonite Spiral', 'A ribbed spiral preserved in stone, inspired by ancient marine mollusks.'],
  ['Trilobite Shield', 'A segmented silhouette with a sculptural shell and a distinctly prehistoric look.'],
  ['Amber Insect Inclusion', 'A tiny insect suspended in honey-colored resin, like a moment caught in glass.'],
  ['Petrified Wood Cross-Section', 'Mineral bands trace the grain of an ancient tree in this polished cross-section.'],
  ['Fossil Fern Impression', 'A delicate frond pressed into slate, with leaflets that are still easy to trace.'],
  ['Brass Surveyor Compass', 'Patinated brass and a fine compass dial recall the tools of early mapmakers.'],
  ['Enamel Pocket Watch', 'A cream enamel face, slender hands, and a chain made for a waistcoat pocket.'],
  ['Celestial Brass Astrolabe', 'An intricate brass instrument inspired by the charts sailors used to read the night sky.'],
  ['Blue Porcelain Apothecary Jar', 'Cobalt decoration wraps a lidded jar inspired by old pharmacy cabinets.'],
  ['Mechanical Typewriter Key Set', 'Round black keys with worn edges, arranged like pieces of a tiny printing press.'],
];

export function pieceArtwork(title) {
  const index = pieces.findIndex(([name]) => name === title);
  return index < 0 ? null : { url: `/cabinet/item-${index + 1}.webp`, caption: pieces[index][1] };
}

export default function Cabinet({ showMintLink = true }) {
  const [filter, setFilter] = useState('All pieces');
  return <section className="cabinet" id="cabinet" aria-labelledby="cabinet-title">
    <div className="cabinet-heading"><div><p className="eyebrow">THE COLLECTION</p><h2 id="cabinet-title">Cabinet of Curiosities</h2><p>Ten digital collectibles inspired by fossils and antiques.</p></div>{showMintLink && <a className="cabinet-link" href="/mint">Mint the collection</a>}</div>
    <div className="cabinet-filters" aria-label="Filter collectibles">{['All pieces', 'Fossils', 'Antiques'].map((value) => <button key={value} type="button" aria-pressed={value === filter} onClick={() => setFilter(value)}>{value}</button>)}</div>
    <div className="cabinet-grid">{pieces.map(([title, description], index) => {
      const category = index < 5 ? 'Fossils' : 'Antiques';
      if (filter !== 'All pieces' && filter !== category) return null;
      return <article className="piece" key={title}><div className="piece-picture"><img src={`/cabinet/item-${index + 1}.webp`} alt={title} width="600" height="600" loading="lazy"/><span>{category}</span></div><div className="piece-caption"><h3>{title}</h3><p>{description}</p></div></article>;
    })}</div>
  </section>;
}
