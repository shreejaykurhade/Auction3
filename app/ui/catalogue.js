// The catalogue: the sample items listed on Auction3, shared by the landing page, the market and the mint page.
// Photos are real, freely licensed images from Wikimedia Commons, loaded from Commons and credited below.
const commons = (file, width = 900) => `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file.replace(/ /g, '_'))}?width=${width}`;
const page = (file) => `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replace(/ /g, '_'))}`;

export const pieces = [
  { title: 'Steel Road Bike, 56 cm', category: 'Gear', physical: true, detail: 'Guerciotti steel frame · Rolf Elan wheels',
    description: 'Italian steel road frame on Rolf Elan wheels. Serviced this year, new tyres and bar tape.',
    condition: 'Good: light frame scuffs, serviced 2026', delivery: 'Boxed courier shipping, or pickup',
    file: 'Guerciotti with Rolf Elan Wheelset.jpg', author: 'Glory Cycles', license: 'CC BY 2.0' },
  { title: 'Xiaomi M365 Electric Scooter', category: 'Gear', physical: true, detail: '25 km range · folding frame',
    description: 'Folding commuter e-scooter with charger. Battery holds about 80% of its original range.',
    condition: 'Used: battery at about 80%, new rear tyre', delivery: 'Pickup, or freight courier',
    file: 'Xiaomi M365.jpg', author: 'Baldesteinemanuel326', license: 'CC BY-SA 4.0' },
  { title: 'Canon AE-1 Film Camera, 50mm f/1.8', category: 'Gear', physical: true, detail: '35mm SLR · 1976–1984',
    description: 'Classic 35mm SLR with the FD 50mm f/1.8 lens. Light meter works; new battery and light seals.',
    condition: 'Tested: meter accurate, shutter clean', delivery: 'Insured post',
    file: 'Canon AE-1 front with 50mm lens.jpg', author: 'Cburnett', license: 'CC BY-SA 3.0' },
  { title: 'Fender Stratocaster Deluxe Player', category: 'Gear', physical: true, detail: 'Electric guitar · Noiseless pickups',
    description: 'Candy apple red Strat with gig bag. Fresh strings and a professional set-up.',
    condition: 'Very good: minor buckle wear on the back', delivery: 'Insured courier in a hard case',
    file: 'Fender Stratocaster Deluxe Player Series.JPG', author: 'Stratocaster27', license: 'CC BY-SA 4.0' },
  { title: 'Mechanical Keyboard, Hot-Swap', category: 'Hardware', physical: true, detail: 'Tactile switches · PBT keycaps',
    description: 'Full-size hot-swap board with tactile switches and PBT keycaps. USB-C, detachable cable.',
    condition: 'Like new: all switches tested', delivery: 'Insured post',
    file: 'Beautiful Mechanical Keyboard.jpg', author: 'Anirban Saha', license: 'CC BY-SA 4.0' },
  { title: 'Raspberry Pi 5 Agent Node, 8 GB', category: 'Hardware', physical: true, detail: 'Active cooler · 128 GB microSD',
    description: 'Raspberry Pi 5 with the active cooler and a card set up to run a bidding agent around the clock.',
    condition: 'New: used for testing only', delivery: 'Insured post',
    file: 'Raspberry Pi 5 with active cooler.jpg', author: 'SimonWaldherr', license: 'CC BY 4.0' },
  { title: 'ThinkPad X1 Carbon, Gen 5', category: 'Hardware', physical: true, detail: 'i7 · 16 GB RAM · 512 GB SSD',
    description: 'Lightweight 14-inch laptop, wiped and freshly installed. Charger included.',
    condition: 'Good: battery health 84%, light keyboard shine', delivery: 'Insured courier',
    file: 'ThinkPad X1 Carbon gen5 (34993431802).jpg', author: 'Tinh tế Photo', license: 'CC0' },
  { title: 'Market-Making Bot: Source Code and License', category: 'Software', physical: false, detail: 'TypeScript · repo transfer · MIT',
    description: 'A TypeScript market-making bot with tests and a backtest harness. The winner gets the repository and the license token.',
    file: 'Code on computer monitor (Unsplash).jpg', author: 'Markus Spiske', license: 'CC0' },
  { title: 'Agent README Pack: 12 AGENTS.md Files', category: 'Software', physical: false, detail: 'Markdown · tested with coding agents',
    description: 'Twelve tested AGENTS.md and README files that tell coding agents how to build, test and ship common stacks.',
    file: 'Markdown Syntax in gedit.png', author: 'Giovanny Alfredo Garciliano Diaz', license: 'CC0' },
  { title: 'Ammonite Fossil, Polished', category: 'Collectibles', physical: true, detail: 'Jurassic · 25–45 mm',
    description: 'A small polished ammonite with clear chambers, a nice piece for a desk shelf.',
    condition: 'Polished, no chips', delivery: 'Post in a padded box',
    file: 'Ammonite-fossil-25-45mm.jpg', author: 'Linas Juozėnas', license: 'CC BY-SA 4.0' },
].map((piece, index) => ({ ...piece, id: index + 1, image: commons(piece.file), source: page(piece.file), credit: `Photo: ${piece.author}, ${piece.license}, via Wikimedia Commons` }));

export const categories = ['All', ...new Set(pieces.map((piece) => piece.category))];

// Lots from the first catalogue (already sold or closed onchain). They are not listed any more, but their tiles still
// show in the market's history, so they get real photos too instead of a bare placard.
const pastPieces = [
  { title: 'Ammonite Spiral', file: 'Ammonite on Kilve Beach I - geograph.org.uk - 342219.jpg', author: 'Rob Farrow', license: 'CC BY-SA 2.0' },
  { title: 'Trilobite Shield', file: 'Trilobite fossil, Desert Museum.jpg', author: 'Juan Carlos Fonseca Mata', license: 'CC BY-SA 4.0' },
  { title: 'Amber Insect Inclusion', file: 'Chiapas amber containing insects.jpg', author: 'GiveMeMollusks', license: 'CC0' },
  { title: 'Petrified Wood Cross-Section', file: 'Polished slice of petrified wood.jpg', author: 'Michael Gäbler', license: 'CC BY 3.0' },
  { title: 'Fossil Fern Impression', file: 'Pecopteris - Museo de la Minería y el Carbonífero - Puertollano 001.jpg', author: 'PePeEfe', license: 'CC BY-SA 4.0' },
  { title: 'Brass Surveyor Compass', file: "Surveyor's Compass MET 238384.jpg", author: 'The Metropolitan Museum of Art', license: 'CC0' },
  { title: 'Enamel Pocket Watch', file: 'Pocket watch, marked by Thomas Harlan Sr, Norwich, Connecticut, 1787-1798, silver, brass, enamel on copper, iron, glass - Winterthur Museum - DSC01587.JPG', author: 'Daderot', license: 'CC0' },
  { title: 'Celestial Brass Astrolabe', file: 'Astrolabe, Iran, undated, brass - Huntington Museum of Art - DSC04905.JPG', author: 'Daderot', license: 'CC0' },
  { title: 'Blue Porcelain Apothecary Jar', file: 'Jar, drug (AM 1968.117-3).jpg', author: 'Auckland Museum', license: 'CC BY 4.0' },
  { title: 'Mechanical Typewriter Key Set', file: 'Smith-Corona Silent Super keys 4.jpg', author: 'Downtowngal', license: 'CC BY-SA 4.0' },
].map((piece) => ({ ...piece, image: commons(piece.file), source: page(piece.file), credit: `Photo: ${piece.author}, ${piece.license}, via Wikimedia Commons` }));

/** The catalogue photo for a lot title (with or without the "[Physical] " prefix), if it is a catalogue item. */
export function pieceArtwork(title) {
  const name = String(title ?? '').replace(/^\[Physical\] /, '');
  const piece = pieces.find((entry) => entry.title === name) ?? pastPieces.find((entry) => entry.title === name);
  return piece ? { url: piece.image, caption: piece.description, detail: piece.detail, credit: piece.credit, source: piece.source } : null;
}
