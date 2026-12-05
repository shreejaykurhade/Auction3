// The Cabinet of Curiosities: shared catalogue copy for the landing page, the market and the formats tab.
export const pieces = [
  { title: 'Ammonite Spiral', category: 'Fossils', era: 'Jurassic · c. 180 Ma', description: 'A ribbed spiral preserved in stone, inspired by ancient marine mollusks.' },
  { title: 'Trilobite Shield', category: 'Fossils', era: 'Cambrian · c. 500 Ma', description: 'A segmented silhouette with a sculptural shell and a distinctly prehistoric look.' },
  { title: 'Amber Insect Inclusion', category: 'Fossils', era: 'Baltic amber · c. 44 Ma', description: 'A tiny insect suspended in honey-colored resin, like a moment caught in glass.' },
  { title: 'Petrified Wood Cross-Section', category: 'Fossils', era: 'Triassic · c. 220 Ma', description: 'Mineral bands trace the grain of an ancient tree in this polished cross-section.' },
  { title: 'Fossil Fern Impression', category: 'Fossils', era: 'Carboniferous · c. 300 Ma', description: 'A delicate frond pressed into slate, with leaflets that are still easy to trace.' },
  { title: 'Brass Surveyor Compass', category: 'Antiques', era: 'Late 19th century', description: 'Patinated brass and a fine compass dial recall the tools of early mapmakers.' },
  { title: 'Enamel Pocket Watch', category: 'Antiques', era: 'Edwardian · c. 1905', description: 'A cream enamel face, slender hands, and a chain made for a waistcoat pocket.' },
  { title: 'Celestial Brass Astrolabe', category: 'Antiques', era: 'Renaissance style', description: 'An intricate brass instrument inspired by the charts sailors used to read the night sky.' },
  { title: 'Blue Porcelain Apothecary Jar', category: 'Antiques', era: '18th-century style', description: 'Cobalt decoration wraps a lidded jar inspired by old pharmacy cabinets.' },
  { title: 'Mechanical Typewriter Key Set', category: 'Antiques', era: 'c. 1920s', description: 'Round black keys with worn edges, arranged like pieces of a tiny printing press.' },
].map((piece, index) => ({ ...piece, id: index + 1, image: `/cabinet/item-${index + 1}.webp` }));

export function pieceArtwork(title) {
  const piece = pieces.find((entry) => entry.title === title);
  return piece ? { url: piece.image, caption: piece.description, era: piece.era } : null;
}
