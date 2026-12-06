// A looping diagram of one auction: bidders and agents send bids into a lot, the
// mandate cap stops an agent's over-limit bid, the hammer falls and the lot settles.
// Pure SVG + SMIL: no client JavaScript, every element shares one 9-second clock.

const CYCLE = 9;
const DUR = `${CYCLE}s`;
const f = (t) => +(Math.min(Math.max(t / CYCLE, 0), 1)).toFixed(4);

const BIDDERS = [
  { id: 'a', y: 52, label: '0x3f…a1', agent: false },
  { id: 'b', y: 101, label: 'agent · steady', agent: true },
  { id: 'c', y: 150, label: '0xd2…04', agent: false },
  { id: 'd', y: 199, label: '0x91…7c', agent: false },
  { id: 'e', y: 248, label: 'agent · cap 20', agent: true },
];

// Who bids when (seconds into the cycle), and what the high bid becomes on arrival.
const BIDS = [
  { from: 'a', start: 0.3, end: 1.4, points: 12 },
  { from: 'b', start: 1.3, end: 2.4, points: 15 },
  { from: 'c', start: 2.3, end: 3.4, points: 18 },
  { from: 'e', start: 3.3, end: 4.1, points: 21, blocked: true },
  { from: 'b', start: 4.4, end: 5.5, points: 22 },
];
const HAMMER = 6.1;
const SETTLE = { start: 6.4, end: 7.5 };

const EVENTS = [
  { t: 0, text: 'Lot 0428 opens · reserve 10 pts' },
  { t: 1.4, text: '0x3f…a1 bids 12' },
  { t: 2.4, text: 'agent · steady bids 15' },
  { t: 3.4, text: '0xd2…04 bids 18' },
  { t: 4.1, text: 'agent · cap 20 bids 21 · refused by its mandate', gold: true },
  { t: 5.5, text: 'agent · steady bids 22' },
  { t: 6.1, text: 'Hammer · sold for 22 pts' },
  { t: 7.5, text: 'Settled to agent · steady · 0 ETH', gold: true },
];

const LOT_X = 236;
const GATE_X = 214;
const pathFor = (y) => `M 78 ${y} C 150 ${y}, 160 150, ${LOT_X} 150`;

// Opacity that is 1 between t0 and t1 seconds, 0 otherwise.
function visible(t0, t1) {
  const a = f(t0), b = f(t1);
  if (a <= 0) return { values: '1;1;0;0', keyTimes: `0;${b};${f(t1 + 0.03)};1` };
  if (b >= 1) return { values: '0;0;1;1', keyTimes: `0;${a};${f(t0 + 0.03)};1` };
  return { values: '0;0;1;1;0;0', keyTimes: `0;${a};${f(t0 + 0.03)};${b};${f(t1 + 0.03)};1` };
}

// A soft flash that peaks at each given time and fades over `fade` seconds.
function flashes(times, peak, fade) {
  const keys = [[0, 0]];
  for (const t of times) keys.push([f(t - 0.01), 0], [f(t + 0.05), peak], [f(t + fade), 0]);
  keys.push([1, 0]);
  return { values: keys.map((k) => k[1]).join(';'), keyTimes: keys.map((k) => k[0]).join(';') };
}

const loop = { dur: DUR, repeatCount: 'indefinite' };

function Pulse({ pathId, start, end, stopAt = 1 }) {
  const a = f(start), b = f(end);
  return <g className="bidflow-pulse" opacity="0">
    <circle r="9" fill="var(--gold)" opacity=".16" />
    <circle r="3.2" fill="var(--gold)" />
    <animateMotion {...loop} calcMode="linear" keyPoints={`0;0;${stopAt};${stopAt}`} keyTimes={`0;${a};${b};1`}>
      <mpath href={`#${pathId}`} />
    </animateMotion>
    <animate attributeName="opacity" {...loop} values="0;0;1;1;0;0" keyTimes={`0;${a};${f(start + 0.05)};${b};${f(end + (stopAt < 1 ? 0.6 : 0.15))};1`} />
  </g>;
}

export function BidFlow() {
  const arrivals = BIDS.filter((bid) => !bid.blocked).map((bid) => bid.end);
  const counter = [{ text: '10', sub: 'reserve', from: 0, to: arrivals[0] }, ...BIDS.filter((bid) => !bid.blocked).map((bid, i, list) => ({ text: String(bid.points), sub: 'high bid', from: bid.end, to: list[i + 1]?.end ?? CYCLE }))];
  const blocked = BIDS.find((bid) => bid.blocked);
  const lotFlash = flashes(arrivals, 0.55, 0.7);
  const hammerFlash = flashes([HAMMER], 1, 1.2);
  const winnerGlow = flashes([SETTLE.end], 0.9, 1.4);
  const gateFlash = flashes([blocked.end], 1, 0.9);
  const mono = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' };
  // Each event is the current line until the next one, then the dimmer line below it until the one after.
  const nextT = (i) => (i + 1 < EVENTS.length ? EVENTS[i + 1].t : CYCLE);
  const log = EVENTS.flatMap((e, i) => {
    const current = visible(e.t, nextT(i));
    const prevWindow = i + 1 < EVENTS.length ? visible(nextT(i), nextT(i + 1)) : visible(0, EVENTS[1].t);
    return [{ key: `c${i}`, e, y: -34, ...current, current: true }, { key: `p${i}`, e, y: -12, ...prevWindow, current: false }];
  });

  return <svg viewBox="-50 -96 590 398" width="100%" role="img" aria-label="A live auction: bidders and agents send bids to a lot, the mandate cap stops an agent's bid over its limit, and the lot settles to the winner." style={{ display: 'block', overflow: 'visible' }}>
    <defs>
      {BIDDERS.map((b) => <path key={b.id} id={`bf-path-${b.id}`} d={pathFor(b.y)} />)}
      <path id="bf-settle" d={`M ${LOT_X + 130} 150 L 470 150`} />
    </defs>

    {/* live header and event log */}
    <circle cx="-44" cy="-80" r="3.5" fill="var(--gold)">
      <animate attributeName="opacity" values="1;.25;1" dur="1.6s" repeatCount="indefinite" />
    </circle>
    <circle cx="-44" cy="-80" r="3.5" fill="none" stroke="var(--gold)">
      <animate attributeName="r" values="3.5;10" dur="1.6s" repeatCount="indefinite" />
      <animate attributeName="opacity" values=".6;0" dur="1.6s" repeatCount="indefinite" />
    </circle>
    <text x="-32" y="-76.5" fontSize="10" letterSpacing=".14em" fill="var(--gold)" style={mono}>LIVE</text>
    <text x="536" y="-76.5" textAnchor="end" fontSize="10" fill="var(--muted)" style={mono}>English auction · Sepolia</text>
    <line x1="-50" y1="-62" x2="540" y2="-62" stroke="var(--line)" />
    {log.map(({ key, e, y, values, keyTimes, current }) => <g key={key} opacity="0">
      <text x="-50" y={y} fontSize={current ? 14 : 11.5} fill={current ? (e.gold ? 'var(--gold)' : 'var(--ivory)') : 'var(--muted)'} fillOpacity={current ? 1 : 0.7} style={mono}>
        <tspan fill="var(--gold)">{current ? '› ' : '  '}</tspan>{e.text}
      </text>
      <animate attributeName="opacity" {...loop} values={values} keyTimes={keyTimes} />
    </g>)}
    <line x1="-50" y1="6" x2="540" y2="6" stroke="var(--line)" />

    {/* wires */}
    <g fill="none" stroke="var(--line)" strokeWidth="1">
      {BIDDERS.map((b) => <use key={b.id} href={`#bf-path-${b.id}`} />)}
      <use href="#bf-settle" />
    </g>
    <g fill="none" stroke="var(--gold)" strokeWidth="1" strokeDasharray="2 6" opacity=".35" className="bidflow-drift">
      {BIDDERS.map((b) => <use key={b.id} href={`#bf-path-${b.id}`} />)}
      <use href="#bf-settle" />
    </g>

    {/* bidders */}
    {BIDDERS.map((b) => <g key={b.id}>
      <text x="58" y={b.y + 3.5} textAnchor="end" fontSize="10.5" fill={b.agent ? 'var(--gold)' : 'var(--muted)'} style={mono}>{b.label}</text>
      {b.agent
        ? <rect x={66} y={b.y - 6} width="12" height="12" transform={`rotate(45 72 ${b.y})`} fill="var(--paper)" stroke="var(--gold)" strokeWidth="1.2" />
        : <circle cx="72" cy={b.y} r="6" fill="var(--paper)" stroke="var(--ivory)" strokeOpacity=".7" strokeWidth="1.2" />}
    </g>)}

    {/* mandate cap */}
    <line x1={GATE_X} y1="120" x2={GATE_X} y2="180" stroke="var(--gold)" strokeOpacity=".55" strokeWidth="1" strokeDasharray="3 3" />
    <text x={GATE_X} y="112" textAnchor="middle" fontSize="9" fill="var(--muted)" style={mono}>cap</text>
    <g opacity="0">
      <line x1={GATE_X} y1="120" x2={GATE_X} y2="180" stroke="var(--gold)" strokeWidth="2" />
      <text x={GATE_X} y="99" textAnchor="middle" fontSize="9" fill="var(--gold)" style={mono}>21 &gt; 20 · refused</text>
      <animate attributeName="opacity" {...loop} {...gateFlash} />
    </g>

    {/* the lot */}
    <rect x={LOT_X} y="108" width="130" height="84" rx="10" fill="var(--paper-deep)" stroke="var(--line)" />
    <rect x={LOT_X} y="108" width="130" height="84" rx="10" fill="none" stroke="var(--gold)" strokeWidth="1.2" opacity="0">
      <animate attributeName="opacity" {...loop} {...lotFlash} />
    </rect>
    <text x={LOT_X + 16} y="129" fontSize="9" letterSpacing=".08em" fill="var(--muted)" style={mono}>LOT 0428</text>
    {counter.map((c) => <g key={c.text} opacity={c.from === 0 ? 1 : 0}>
      <text x={LOT_X + 16} y="164" fontSize="30" fill="var(--ivory)" style={{ fontFamily: 'var(--font-fraunces), Georgia, serif' }}>{c.text}<tspan fontSize="11" fill="var(--muted)" dx="5" style={mono}>pts</tspan></text>
      <text x={LOT_X + 16} y="180" fontSize="9" fill="var(--muted)" style={mono}>{c.sub}</text>
      <animate attributeName="opacity" {...loop} {...visible(c.from, c.to)} />
    </g>)}
    <g opacity="0">
      <text x={LOT_X + 114} y="129" textAnchor="end" fontSize="9" letterSpacing=".08em" fill="var(--gold)" style={mono}>SOLD</text>
      <animate attributeName="opacity" {...loop} {...visible(HAMMER, CYCLE - 0.2)} />
    </g>
    <rect x={LOT_X - 6} y="102" width="142" height="96" rx="14" fill="none" stroke="var(--gold)" strokeWidth="1" opacity="0">
      <animate attributeName="opacity" {...loop} {...hammerFlash} />
    </rect>

    {/* winner */}
    <rect x={476} y={144} width="12" height="12" transform="rotate(45 482 150)" fill="var(--paper)" stroke="var(--gold)" strokeWidth="1.2" />
    <rect x={471} y={139} width="22" height="22" transform="rotate(45 482 150)" fill="none" stroke="var(--gold)" strokeWidth="1" opacity="0">
      <animate attributeName="opacity" {...loop} {...winnerGlow} />
    </rect>
    <text x="482" y="180" textAnchor="middle" fontSize="10" fill="var(--gold)" style={mono}>agent · steady</text>
    <text x="482" y="194" textAnchor="middle" fontSize="9" fill="var(--muted)" style={mono}>settles · 0 ETH</text>

    {/* bids in flight */}
    {BIDS.map((bid, i) => <Pulse key={i} pathId={`bf-path-${bid.from}`} start={bid.start} end={bid.end} stopAt={bid.blocked ? 0.86 : 1} />)}
    <Pulse pathId="bf-settle" start={SETTLE.start} end={SETTLE.end} />

    {/* legend */}
    <g fontSize="9" fill="var(--muted)" style={mono}>
      <circle cx="72" cy="290" r="4" fill="none" stroke="var(--ivory)" strokeOpacity=".7" />
      <text x="82" y="293">bidder</text>
      <rect x="138" y="286" width="8" height="8" transform="rotate(45 142 290)" fill="none" stroke="var(--gold)" />
      <text x="152" y="293">agent with a signed mandate</text>
    </g>
  </svg>;
}
