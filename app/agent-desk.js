'use client';

import { Anchor, Box, Button, Grid, Group, NumberInput, Select, SegmentedControl, Stack, Table, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPublicClient, createWalletClient, custom, http } from 'viem';
import { sepolia } from 'viem/chains';
import { auctionAbi, displayLotTitle } from '../lib/auction';
import { agentAccounts, agentLabel } from '../lib/governance';
import { fromJson, toJson } from '../lib/json';
import { useSession } from './ui/session';

const address = process.env.NEXT_PUBLIC_AUCTION_ADDRESS?.trim();
const reader = createPublicClient({ chain: sepolia, transport: http(process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL?.trim() || undefined) });
const STORAGE = 'auction3.agent.runs';
const AGENT_ID = process.env.NEXT_PUBLIC_AGENT_8004_ID?.trim();
const IDENTITY_REGISTRY = '0x8004A818BFB912233c491871b3d84c89A494BD9e';
const TICK_MS = 12_000;
const short = (value) => `${value.slice(0, 6)}…${value.slice(-4)}`;
const same = (a, b) => Boolean(a && b && a.toLowerCase() === b.toLowerCase());
const strategies = [
  { value: 'steady', label: 'Steady', text: 'Outbids by the minimum step every time it is outbid.' },
  { value: 'patient', label: 'Patient', text: 'Waits for the closing seconds, then bids the minimum.' },
  { value: 'competitive', label: 'Competitive', text: 'Adds an extra step when three or more bidders are active.' },
];

async function api(path, payload) {
  const response = await fetch(path, payload ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: toJson(payload) } : { cache: 'no-store' });
  const body = fromJson(await response.text());
  if (!body.ok) throw new Error(body.reason ?? 'The agent server did not answer.');
  return body;
}

const loadRuns = () => { try { return JSON.parse(localStorage.getItem(STORAGE) ?? '{}'); } catch { return {}; } };

export default function AgentDesk({ lots, now }) {
  const { account, role, openSignIn, auth, signIn } = useSession();
  const open = lots.filter((lot) => !lot.closed && !lot.awaitingStart && lot.end > now);
  const [server, setServer] = useState(null);
  const [lotId, setLotId] = useState(null);
  const [budget, setBudget] = useState(25);
  const [strategy, setStrategy] = useState('steady');
  const [mandate, setMandate] = useState(null);
  const [busy, setBusy] = useState(null);
  const [runs, setRuns] = useState({});
  const [log, setLog] = useState([]);
  const [version, setVersion] = useState(0);
  const lot = open.find((entry) => String(entry.id) === lotId) ?? open[0];
  const operator = Boolean(account) && role === 'agent';
  // Each operator runs one agent account, claimed onchain (AgentSeats): first come gets Agent A, the next Agent B.
  // Nobody can take or switch to an agent another operator holds; the server checks the operator's signed sign-in.
  const [seats, setSeats] = useState(null);
  const [seatBusy, setSeatBusy] = useState(false);
  const loadSeats = useCallback(() => api('/api/agent/seat').then((body) => setSeats(body.seats)).catch(() => setSeats([])), []);
  useEffect(() => { loadSeats(); }, [loadSeats, account]);
  const mySeat = seats?.find((seat) => same(seat.operator, account)) ?? null;
  const freeSeat = seats?.find((seat) => !seat.operator) ?? null;
  const agentAccount = mySeat?.agent ?? agentAccounts[0].address;
  async function operatorAuth() {
    if (auth) return auth;
    const next = await signIn('agent');
    if (!next?.signature) throw new Error('Sign in as agent operator to continue.');
    return { account: next.account, signedAt: next.signedAt, signature: next.signature };
  }
  async function seatAction(action) {
    setSeatBusy(true);
    try {
      const body = await api('/api/agent/seat', { action, auth: await operatorAuth() });
      setSeats(body.seats);
      const label = agentLabel(body.agent) ?? 'your agent';
      notifications.show({ color: 'sage', title: action === 'claim' ? `${label} is yours` : 'Agent released', message: action === 'claim' ? 'Recorded onchain. No other operator can take it.' : 'Another operator can claim it now.' });
      if (action === 'release') { const next = { ...loadRuns() }; for (const key of Object.keys(next)) if (mySeat && key.startsWith(mySeat.agent.toLowerCase())) delete next[key]; saveRuns(next); }
    } catch (error) { notifications.show({ color: 'red', title: action === 'claim' ? 'No agent claimed' : 'Not released', message: error.message }); }
    finally { setSeatBusy(false); }
  }
  const myLabel = agentLabel(agentAccount) ?? 'the agent';
  const runKey = (id) => `${agentAccount.toLowerCase()}:${id}`;

  useEffect(() => { setRuns(loadRuns()); api('/api/agent/run').then(setServer).catch((error) => setServer({ ready: false, reason: error.message })); }, []);
  const saveRuns = (next) => { setRuns(next); localStorage.setItem(STORAGE, JSON.stringify(next)); };
  const note = useCallback((entry) => setLog((lines) => [{ at: new Date(), ...entry }, ...lines].slice(0, 30)), []);

  useEffect(() => {
    if (!lot || !address) { setMandate(null); return; }
    let current = true;
    reader.readContract({ address, abi: auctionAbi, functionName: 'mandates', args: [lot.id, agentAccount] })
      .then(([cap, expiry]) => { if (current) setMandate({ cap, expiry }); }).catch(() => { if (current) setMandate(null); });
    return () => { current = false; };
  }, [lot?.id, lot?.high, agentAccount, version]); // eslint-disable-line react-hooks/exhaustive-deps

  // While this page is open, the agent checks each running lot and bids when it has been outbid.
  const ticking = useRef(false);
  useEffect(() => {
    const keys = Object.keys(runs).filter((key) => mySeat && key.startsWith(`${mySeat.agent.toLowerCase()}:`));
    if (!keys.length || !server?.ready || !auth) return undefined;
    async function step() {
      if (ticking.current) return;
      ticking.current = true;
      for (const key of keys) {
        const [agent, id] = key.split(':');
        const who = agentLabel(agent) ?? 'Agent';
        try {
          const { step: result } = await api('/api/agent/run', { action: 'tick', lot: id, auth, strategy: runs[key].strategy });
          if (result.acted) note({ lot: id, text: `${who}: ${result.reason}`, hash: result.hash, tone: 'bid' });
          else if (/closed|expired|No budget|exceeds/i.test(result.reason)) {
            note({ lot: id, text: `${who}: ${result.reason === 'The next bid exceeds the cap' ? `stopped, the next bid would be over the ${result.cap} pt budget` : `stopped, ${result.reason.toLowerCase()}`}`, tone: 'stop' });
            const next = { ...loadRuns() }; delete next[key]; saveRuns(next);
          }
        } catch (error) { note({ lot: id, text: `${who}: ${error.message}`, tone: 'error' }); }
      }
      ticking.current = false;
      setVersion((value) => value + 1);
    }
    step();
    const timer = setInterval(step, TICK_MS);
    return () => clearInterval(timer);
  }, [runs, server?.ready, mySeat?.agent, auth?.signature]); // eslint-disable-line react-hooks/exhaustive-deps

  // The owner key lives on the server for this account; otherwise the owner signs the budget in their wallet.
  async function signInWallet(cap) {
    const prepared = await api('/api/agent/mandate', { step: 'prepare', lot: String(lot.id), cap: String(cap), hours: 24 });
    if (!window.ethereum) throw new Error('Open this page in a browser with MetaMask.');
    const wallet = createWalletClient({ chain: sepolia, transport: custom(window.ethereum) });
    const [signer] = await wallet.requestAddresses();
    if (!same(signer, prepared.owner)) throw new Error(`Only the account owner can set its budget. Switch your wallet to ${short(prepared.owner)}.`);
    if (await wallet.getChainId() !== sepolia.id) await wallet.switchChain({ id: sepolia.id });
    const { types, primaryType, domain, message } = prepared.typedData;
    const signature = await wallet.signTypedData({ account: signer, types, primaryType, domain, message });
    return api('/api/agent/mandate', { step: 'submit', unsigned: prepared.unsigned, signature });
  }

  async function start(cap) {
    if (!operator) { openSignIn(); return; }
    if (!mySeat) { notifications.show({ color: 'gold', title: 'Claim an agent first', message: 'Each operator runs their own agent.' }); return; }
    setBusy(cap === 0 ? 'stop' : 'start');
    notifications.show({ id: 'agent', loading: true, title: cap === 0 ? 'Stopping the agent' : `Setting a ${cap} pt budget`, message: 'The Bloxchain account is recording it on Sepolia.', autoClose: false });
    try {
      const id = String(lot.id);
      if (server?.ownerOnServer) {
        const result = await api('/api/agent/run', { action: 'budget', lot: id, auth: await operatorAuth(), cap, strategy });
        note({ lot: id, text: cap === 0 ? `${myLabel}: budget set to 0, stopped` : `${myLabel}: budget set to ${cap} pts`, hash: result.budget.hash, tone: 'set' });
        if (result.step) note({ lot: id, text: `${myLabel}: ${result.step.reason}`, hash: result.step.hash, tone: result.step.acted ? 'bid' : 'wait' });
      } else {
        const result = await signInWallet(cap);
        note({ lot: id, text: cap === 0 ? 'Budget set to 0: the agent stopped' : `Budget set to ${cap} pts`, hash: result.hash, tone: 'set' });
      }
      const next = { ...loadRuns() };
      if (cap === 0) delete next[runKey(id)]; else next[runKey(id)] = { strategy, cap };
      saveRuns(next);
      notifications.update({ id: 'agent', loading: false, color: 'sage', title: cap === 0 ? 'Agent stopped' : 'Agent running', message: cap === 0 ? 'It will not bid again on this lot.' : `It bids over the highest bid, up to ${cap} pts.`, autoClose: 6000 });
      setVersion((value) => value + 1);
    } catch (error) {
      notifications.update({ id: 'agent', loading: false, color: 'red', title: cap === 0 ? 'Agent not stopped' : 'Agent not started', message: error.message, autoClose: 10000 });
    } finally { setBusy(null); }
  }

  const active = mandate && mandate.cap > 0n && mandate.expiry > now;
  const running = lot && runs[runKey(lot.id)] && active;
  const leading = lot && same(lot.leader, agentAccount);
  const nextBid = lot ? (lot.high === 0n ? lot.reserve : lot.high + lot.increment) : 0n;

  return <Grid gutter={{ base: 40, md: 80 }}>
    <Grid.Col span={{ base: 12, md: 5 }}>
      <Text className="serif" fz={32} lh={1.1}>Give the agent a budget. It does the bidding.</Text>
      <Text c="dark.1" mt="md">Pick a lot and the most you’re willing to spend, in points. Whenever someone outbids it, the agent raises the highest bid by the minimum step, and it stops before going over your budget.</Text>
      {!account && <Button mt="xl" size="md" onClick={openSignIn}>Sign in as agent operator</Button>}
      {account && role !== 'agent' && <Text fz="sm" c="dark.2" mt="lg">You’re signed in as a {role}. Switch to agent operator from the account menu to run the agent.</Text>}
      <Stack gap={0} mt={40}>{[
        ['It bids from its own account', `A Bloxchain account, ${short(agentAccount)}. The agent’s key can only call placeBid on Auction3.`],
        ['Your budget is written onchain', 'The account owner records a mandate for the lot: a cap in points and an expiry.'],
        ['Auction3 enforces it', 'A bid above the budget, or after it expires, is rejected by the contract.'],
        ['It pays for each bid by x402', 'The bid endpoint answers 402 Payment Required; the agent pays by sending the bid itself, 0 Sepolia ETH plus gas, and the server checks it onchain.'],
        ['It has an onchain identity', AGENT_ID ? `ERC-8004 agent #${AGENT_ID} on Sepolia, owned by the account owner, pointing at its registration card.` : 'Its ERC-8004 registration card is published by this site.'],
      ].map(([title, text]) => <Box key={title} py="md" className="rule"><Text fz="sm">{title}</Text><Text fz="sm" c="dark.2" mt={2}>{text}</Text></Box>)}</Stack>
    </Grid.Col>
    <Grid.Col span={{ base: 12, md: 7 }}>
      <Stack gap="lg">
        {server && !server.ready && <Text fz="sm" c="red.4">The agent can’t run on this server: {server.reason}</Text>}
        {seats?.length > 0 && <div>
          <Text fz="sm" mb={4}>Agents</Text>
          <Table fz="sm" verticalSpacing={8} styles={{ td: { borderColor: 'var(--line)', paddingInline: 0 } }}><Table.Tbody>
            {seats.map((seat) => <Table.Tr key={seat.agent}>
              <Table.Td>{seat.label} <Text span className="chain-address" c="dark.2" fz="xs">{short(seat.agent)}</Text></Table.Td>
              <Table.Td ta="right">{!seat.operator ? <Text span fz="sm" c="dark.2">Free</Text> : same(seat.operator, account) ? <Text span fz="sm" c="sage.4">Yours</Text> : <>Run by <span className="chain-address">{short(seat.operator)}</span></>}</Table.Td>
            </Table.Tr>)}
          </Table.Tbody></Table>
          {operator && !mySeat && <Button mt="sm" variant="outline" loading={seatBusy} disabled={!freeSeat} onClick={() => seatAction('claim')}>{freeSeat ? `Claim your agent (${freeSeat.label})` : 'Every agent is taken'}</Button>}
          {operator && mySeat && <Anchor component="button" mt="sm" className="link-quiet" fz="sm" disabled={seatBusy} onClick={() => seatAction('release')}>{`Release ${mySeat.label} so another operator can claim it`}</Anchor>}
          <Text fz="sm" c="dark.2" mt={8}>Each operator runs one agent, its own Bloxchain account with its own budgets. The first operator to claim gets Agent A, the next gets Agent B. Claims are recorded onchain, so nobody can take an agent someone else holds.</Text>
        </div>}
        {open.length ? <Select label="Lot" size="md" allowDeselect={false} value={lot ? String(lot.id) : null} onChange={setLotId} data={open.map((entry) => ({ value: String(entry.id), label: `Lot ${String(entry.id).padStart(3, '0')} · ${displayLotTitle(entry.title)}${runs[runKey(entry.id)] ? ' · agent running' : ''}` }))} />
          : <Text c="dark.2">No lots are open right now. When a seller opens one, you can send the agent after it here.</Text>}
        <Grid>
          <Grid.Col span={6}><NumberInput label="Budget (points)" size="md" min={1} max={1000000} allowDecimal={false} value={budget} onChange={(value) => setBudget(Number(value) || 1)} /></Grid.Col>
          <Grid.Col span={6}><Text fz="sm" fw={500} mb={4}>Next bid</Text><Text className="serif tabular" fz={30} lh={1.3}>{lot ? `${nextBid} pts` : '–'}</Text></Grid.Col>
        </Grid>
        <div><Text fz="sm" mb={8}>Strategy</Text><SegmentedControl fullWidth value={strategy} onChange={setStrategy} data={strategies.map(({ value, label }) => ({ value, label }))} styles={{ root: { background: 'var(--paper-deep)' } }} />
          <Text fz="sm" c="dark.2" mt={8}>{strategies.find((entry) => entry.value === strategy).text}</Text></div>

        {lot && <Table fz="sm" verticalSpacing={9} styles={{ td: { borderColor: 'var(--line)', paddingInline: 0 } }}><Table.Tbody>
          <Table.Tr><Table.Td c="dark.2">Highest bid</Table.Td><Table.Td ta="right">{lot.high ? <>{`${lot.high} pts, `}{leading ? `held by ${myLabel} (yours)` : agentLabel(lot.leader) ? `held by ${agentLabel(lot.leader)}` : <span className="chain-address">{short(lot.leader)}</span>}</> : `No bids (opening bid ${lot.reserve} pts)`}</Table.Td></Table.Tr>
          <Table.Tr><Table.Td c="dark.2">Budget onchain</Table.Td><Table.Td ta="right">{mandate === null ? '…' : active ? `${mandate.cap} pts` : mandate.cap === 0n && mandate.expiry > now ? 'Stopped' : 'None'}</Table.Td></Table.Tr>
          <Table.Tr><Table.Td c="dark.2">Agent</Table.Td><Table.Td ta="right">{running ? <Text span fz="sm" c="sage.4">{`Running, ${runs[runKey(lot.id)].strategy}`}</Text> : active ? 'Budget set, not watched from this browser' : 'Idle'}</Table.Td></Table.Tr>
          <Table.Tr><Table.Td c="dark.2">{`${myLabel} account`}</Table.Td><Table.Td ta="right"><Anchor href={`https://sepolia.etherscan.io/address/${agentAccount}`} target="_blank" className="chain-address" c="dark.0">{agentAccount.slice(0, 10)}…{agentAccount.slice(-6)}</Anchor></Table.Td></Table.Tr>
          <Table.Tr><Table.Td c="dark.2">Payment per bid</Table.Td><Table.Td ta="right">x402, 0 Sepolia ETH (gas only)</Table.Td></Table.Tr>
          <Table.Tr><Table.Td c="dark.2">Identity (ERC-8004)</Table.Td><Table.Td ta="right">{AGENT_ID && <><Anchor href={`https://sepolia.etherscan.io/nft/${IDENTITY_REGISTRY}/${AGENT_ID}`} target="_blank" c="dark.0">{`Agent #${AGENT_ID}`}</Anchor>{' · '}</>}<Anchor href="/api/agent/card" target="_blank" className="link-quiet">Registration card</Anchor></Table.Td></Table.Tr>
        </Table.Tbody></Table>}

        <Group gap="sm">
          <Button size="md" loading={busy === 'start'} disabled={!lot || Boolean(busy) || (server && !server.ready) || (operator && !mySeat)} onClick={() => start(budget)}>{!operator ? 'Sign in as agent operator' : !mySeat ? 'Claim an agent to start' : running ? `Change budget to ${budget} pts` : `Start agent, up to ${budget} pts`}</Button>
          {active && operator && mySeat && <Button size="md" variant="default" loading={busy === 'stop'} disabled={Boolean(busy)} onClick={() => start(0)}>Stop agent</Button>}
          {lot && active && !running && operator && mySeat && <Anchor component="button" className="link-quiet" fz="sm" onClick={() => saveRuns({ ...loadRuns(), [runKey(lot.id)]: { strategy, cap: Number(mandate.cap) } })}>Watch this lot from this browser</Anchor>}
        </Group>
        <Text fz="xs" c="dark.2">{server?.ownerOnServer ? 'Starting records your budget on the agent’s account; no wallet signature needed.' : 'Starting asks the account owner’s wallet to sign the budget.'} The agent checks every few seconds while this page is open, and a scheduled check keeps it bidding when it’s closed. Its bids appear on the auction floor, marked “agent”.</Text>

        {log.length > 0 && <div>
          <Text fz="sm" mb={4}>Agent activity</Text>
          <Table fz="sm" verticalSpacing={7} styles={{ td: { borderColor: 'var(--line)', paddingInline: 0 } }}><Table.Tbody>
            {log.map((line, index) => <Table.Tr key={index}>
              <Table.Td c="dark.2" w={90} className="tabular">{line.at.toLocaleTimeString()}</Table.Td>
              <Table.Td c={line.tone === 'error' ? 'red.4' : line.tone === 'bid' ? 'gold.3' : undefined}>{`Lot ${line.lot}: ${line.text}`}</Table.Td>
              <Table.Td ta="right" w={40}>{line.hash && <Anchor href={`https://sepolia.etherscan.io/tx/${line.hash}`} target="_blank" className="link-quiet" fz="xs">tx</Anchor>}</Table.Td>
            </Table.Tr>)}
          </Table.Tbody></Table>
        </div>}
      </Stack>
    </Grid.Col>
  </Grid>;
}
