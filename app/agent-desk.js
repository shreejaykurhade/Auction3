'use client';

import { Anchor, Box, Button, Code, CopyButton, Grid, Group, NumberInput, Select, SegmentedControl, Spoiler, Stack, Table, Text, ThemeIcon, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconGavel, IconPlayerStop, IconShieldCheck, IconSignature } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { createPublicClient, createWalletClient, custom, http } from 'viem';
import { sepolia } from 'viem/chains';
import { auctionAbi, displayLotTitle } from '../lib/auction';
import { governedAccount } from '../lib/governance';
import { fromJson, toJson } from '../lib/json';
import { useSession } from './ui/session';

const short = (value) => `${value.slice(0, 6)}…${value.slice(-4)}`;
async function relay(payload) {
  const response = await fetch('/api/agent/mandate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: toJson(payload) });
  const body = fromJson(await response.text());
  if (!body.ok) throw new Error(body.reason);
  return body;
}

const address = process.env.NEXT_PUBLIC_AUCTION_ADDRESS?.trim();
const reader = createPublicClient({ chain: sepolia, transport: http(process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL?.trim() || undefined) });
const strategies = [
  { value: 'patient', label: 'Patient', text: 'Waits for the last minute, then bids the minimum.' },
  { value: 'steady', label: 'Steady', text: 'Bids the minimum whenever it is outbid.' },
  { value: 'competitive', label: 'Competitive', text: 'Raises by an extra step when the room is busy.' },
];

function Step({ n, children }) {
  return <Group gap={10} mb={10} wrap="nowrap"><Box w={24} h={24} style={{ borderRadius: '50%', display: 'grid', placeItems: 'center', background: 'rgba(215,170,85,.14)', border: '1px solid rgba(215,170,85,.4)', flex: 'none' }}><Text fz={12} fw={700} c="gold.2">{n}</Text></Box><Text fz="sm" fw={600}>{children}</Text></Group>;
}

function Command({ children }) {
  return <Box pos="relative"><Code block fz={12} bg="var(--paper-deep)" c="dark.0" p="md" style={{ border: '1px solid var(--line)' }}>{children}</Code>
    <CopyButton value={children}>{({ copied, copy }) => <Button size="compact-xs" variant="subtle" color="gray" pos="absolute" top={8} right={8} onClick={copy}>{copied ? 'Copied' : 'Copy'}</Button>}</CopyButton></Box>;
}

export default function AgentDesk({ lots, now }) {
  const { account, role, openSignIn } = useSession();
  const open = lots.filter((lot) => !lot.closed && !lot.awaitingStart && lot.end > now);
  const [lotId, setLotId] = useState(null);
  const [cap, setCap] = useState(25);
  const [hours, setHours] = useState(24);
  const [strategy, setStrategy] = useState('steady');
  const [mandate, setMandate] = useState(null);
  const [busy, setBusy] = useState(null);
  const [version, setVersion] = useState(0);
  const lot = open.find((entry) => String(entry.id) === lotId) ?? open[0];
  useEffect(() => {
    if (!lot || !address) { setMandate(null); return; }
    let current = true;
    reader.readContract({ address, abi: auctionAbi, functionName: 'mandates', args: [lot.id, governedAccount] })
      .then(([mandateCap, expiry]) => { if (current) setMandate({ cap: mandateCap, expiry }); }).catch(() => { if (current) setMandate(null); });
    return () => { current = false; };
  }, [lot?.id, lot?.high, version]); // eslint-disable-line react-hooks/exhaustive-deps

  // The owner signs the mandate in their wallet (EIP-712); the account's broadcaster submits it, so the owner pays no gas.
  async function signMandate(nextCap) {
    if (!account) { openSignIn(); return; }
    setBusy(nextCap === 0 ? 'stop' : 'set');
    try {
      const prepared = await relay({ step: 'prepare', lot: String(lot.id), cap: String(nextCap), hours });
      if (!window.ethereum) throw new Error('Open this page in a browser with MetaMask.');
      const wallet = createWalletClient({ chain: sepolia, transport: custom(window.ethereum) });
      const [signer] = await wallet.requestAddresses();
      if (signer.toLowerCase() !== prepared.owner.toLowerCase()) throw new Error(`Only the account owner can sign mandates. Switch your wallet to ${short(prepared.owner)}.`);
      if (await wallet.getChainId() !== sepolia.id) await wallet.switchChain({ id: sepolia.id });
      const { types, primaryType, domain, message } = prepared.typedData;
      const signature = await wallet.signTypedData({ account: signer, types, primaryType, domain, message });
      notifications.show({ id: 'mandate', loading: true, title: 'Submitting through the account', message: 'The broadcaster is relaying your signed mandate.', autoClose: false });
      const result = await relay({ step: 'submit', unsigned: prepared.unsigned, signature });
      notifications.update({ id: 'mandate', loading: false, color: 'sage', title: nextCap === 0 ? 'Agent stopped' : `Mandate set: up to ${nextCap} pts`, message: <Anchor href={`https://sepolia.etherscan.io/tx/${result.hash}`} target="_blank" fz="sm">View the transaction</Anchor>, autoClose: 10000 });
      setVersion((value) => value + 1);
    } catch (error) {
      notifications.hide('mandate');
      notifications.show({ color: 'red', title: nextCap === 0 ? 'Agent not stopped' : 'Mandate not set', message: error.shortMessage ?? error.message });
    } finally { setBusy(null); }
  }

  const active = mandate && mandate.cap > 0n && mandate.expiry > now;
  const id = lot ? String(lot.id) : '<lot id>';
  const leading = lot && lot.leader.toLowerCase() === governedAccount.toLowerCase();

  return <Grid gutter={{ base: 32, md: 48 }}>
    <Grid.Col span={{ base: 12, md: 5 }}>
      <Text className="label" c="violet.3">Governed agent</Text>
      <Title order={2} fz={{ base: 30, md: 38 }} mt={12}>Give an agent a lot and a limit.</Title>
      <Text c="dark.1" mt="md" lh={1.6}>The agent bids for the Bloxchain account below. The owner signs a mandate with the highest bid and when it expires. The auction contract enforces it, and the agent’s key can’t do anything except bid.</Text>
      {!account && <Button mt="xl" size="md" onClick={openSignIn}>Sign in as agent operator</Button>}
      {account && role !== 'agent' && <Text fz="sm" c="dark.2" mt="lg">You’re signed in as a {role}. Switch to agent operator from the account menu to run agents.</Text>}
      <Box className="card" p="lg" mt="xl">
        <Text className="label" mb="sm">How a bid is checked</Text>
        <Stack gap="sm">{[
          [IconSignature, 'violet', 'You sign the mandate', 'An EIP-712 request from the owner wallet; the broadcaster relays it.'],
          [IconShieldCheck, 'gold', 'The account checks the agent', 'Role, function and target, before anything is called.'],
          [IconGavel, 'teal', 'Auction3 checks the cap', 'Bids above the cap, or after expiry, revert.'],
        ].map(([Icon, color, title, text]) => <Group key={title} gap="md" wrap="nowrap" align="flex-start">
          <ThemeIcon size={34} radius="md" variant="light" color={color}><Icon size={18} /></ThemeIcon>
          <div><Text fz="sm" fw={600}>{title}</Text><Text fz="xs" c="dark.2" mt={2}>{text}</Text></div>
        </Group>)}</Stack>
      </Box>
    </Grid.Col>
    <Grid.Col span={{ base: 12, md: 7 }}>
      <Stack gap="lg" className="card" p={{ base: 'lg', md: 'xl' }}>
        {open.length ? <Select label="Lot" size="md" allowDeselect={false} value={lot ? String(lot.id) : null} onChange={setLotId} data={open.map((entry) => ({ value: String(entry.id), label: `Lot ${String(entry.id).padStart(3, '0')} · ${displayLotTitle(entry.title)}` }))} />
          : <Text c="dark.2">No lots are open right now. When a seller opens one, you can point the agent at it here.</Text>}
        <Grid><Grid.Col span={6}><NumberInput label="Highest bid (points)" size="md" min={1} allowDecimal={false} value={cap} onChange={(value) => setCap(Number(value) || 1)} /></Grid.Col>
          <Grid.Col span={6}><NumberInput label="Mandate lasts (hours)" size="md" min={1} max={720} allowDecimal={false} value={hours} onChange={(value) => setHours(Number(value) || 1)} /></Grid.Col></Grid>
        <div><Text fz="sm" mb={8}>Strategy</Text><SegmentedControl fullWidth value={strategy} onChange={setStrategy} data={strategies.map(({ value, label }) => ({ value, label }))} styles={{ root: { background: 'var(--paper-deep)' } }} />
          <Text fz="sm" c="dark.2" mt={8}>{strategies.find((entry) => entry.value === strategy).text}</Text></div>

        {lot && <Table fz="sm" verticalSpacing={9} styles={{ td: { borderColor: 'var(--line)', paddingInline: 0 } }}><Table.Tbody>
          <Table.Tr><Table.Td c="dark.2">Mandate onchain</Table.Td><Table.Td ta="right">{mandate === null ? '…' : active ? <Group gap={8} justify="flex-end" wrap="nowrap"><span className="chip chip-live">Active</span><Text span fz="sm">{`${mandate.cap} pts until ${new Date(Number(mandate.expiry) * 1000).toLocaleString()}`}</Text></Group> : mandate.cap === 0n && mandate.expiry > now ? <span className="chip chip-danger">Stopped (cap 0)</span> : mandate.expiry ? 'Expired' : 'None yet'}</Table.Td></Table.Tr>
          <Table.Tr><Table.Td c="dark.2">Current bid</Table.Td><Table.Td ta="right">{lot.high ? `${lot.high} pts${leading ? ', held by the agent' : ''}` : 'No bids'}</Table.Td></Table.Tr>
          <Table.Tr><Table.Td c="dark.2">Agent account</Table.Td><Table.Td ta="right"><Anchor href={`https://sepolia.etherscan.io/address/${governedAccount}`} target="_blank" className="chain-address" c="dark.0">{governedAccount.slice(0, 10)}…{governedAccount.slice(-6)}</Anchor></Table.Td></Table.Tr>
        </Table.Tbody></Table>}

        <div>
          <Step n={1}>As the account owner, sign the mandate</Step>
          <Group gap="sm">
            <Button loading={busy === 'set'} disabled={!lot || Boolean(busy)} leftSection={<IconSignature size={16} />} onClick={() => signMandate(cap)}>{account ? `Sign: up to ${cap} pts for ${hours} h` : 'Sign in to sign the mandate'}</Button>
            {active && <Button variant="light" color="red" loading={busy === 'stop'} disabled={Boolean(busy)} leftSection={<IconPlayerStop size={16} />} onClick={() => signMandate(0)}>Stop the agent</Button>}
          </Group>
          <Text fz="xs" c="dark.2" mt={8}>Your wallet signs a typed request for the Bloxchain account. The account’s broadcaster submits it, so you pay no gas, and the agent key never sees it. “Stop the agent” sets the cap to 0, and the contract refuses its next bid.</Text>
          <Spoiler maxHeight={0} showLabel="Or sign from the command line" hideLabel="Hide the command" mt="xs" styles={{ control: { fontSize: 12, color: 'var(--muted)' } }}>
            <Command>{`AUCTION_ID=${id} AGENT_CAP=${cap} MANDATE_SECONDS=${hours * 3600} \\\n  node --env-file=.env.local scripts/provision-agent.mjs`}</Command>
          </Spoiler>
        </div>
        <div>
          <Step n={2}>Start the agent</Step>
          <Command>{`AUCTION_ID=${id} AGENT_STRATEGY=${strategy} \\\n  node --env-file=.env.local scripts/buyer-agent.mjs --watch`}</Command>
          <Text fz="xs" c="dark.2" mt={8}>The agent runs on your machine. Its keys stay in .env.local and never reach this site. Its bids appear on the auction floor, marked “agent”.</Text>
        </div>
      </Stack>
    </Grid.Col>
  </Grid>;
}
