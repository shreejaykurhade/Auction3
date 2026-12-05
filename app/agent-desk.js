'use client';

import { Anchor, Box, Button, Code, CopyButton, Grid, Group, NumberInput, Select, SegmentedControl, Stack, Table, Text } from '@mantine/core';
import { useEffect, useState } from 'react';
import { createPublicClient, http } from 'viem';
import { sepolia } from 'viem/chains';
import { auctionAbi, displayLotTitle } from '../lib/auction';
import { governedAccount } from '../lib/governance';
import { useSession } from './ui/session';

const address = process.env.NEXT_PUBLIC_AUCTION_ADDRESS?.trim();
const reader = createPublicClient({ chain: sepolia, transport: http(process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL?.trim() || undefined) });
const strategies = [
  { value: 'patient', label: 'Patient', text: 'Waits for the last minute, then bids the minimum.' },
  { value: 'steady', label: 'Steady', text: 'Bids the minimum whenever it is outbid.' },
  { value: 'competitive', label: 'Competitive', text: 'Raises by an extra step when the room is busy.' },
];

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
  const lot = open.find((entry) => String(entry.id) === lotId) ?? open[0];
  useEffect(() => {
    if (!lot || !address) { setMandate(null); return; }
    let current = true;
    reader.readContract({ address, abi: auctionAbi, functionName: 'mandates', args: [lot.id, governedAccount] })
      .then(([mandateCap, expiry]) => { if (current) setMandate({ cap: mandateCap, expiry }); }).catch(() => { if (current) setMandate(null); });
    return () => { current = false; };
  }, [lot?.id, lot?.high]); // eslint-disable-line react-hooks/exhaustive-deps

  const active = mandate && mandate.cap > 0n && mandate.expiry > now;
  const id = lot ? String(lot.id) : '<lot id>';
  const leading = lot && lot.leader.toLowerCase() === governedAccount.toLowerCase();

  return <Grid gutter={{ base: 40, md: 80 }}>
    <Grid.Col span={{ base: 12, md: 5 }}>
      <Text className="serif" fz={32} lh={1.1}>Give an agent a lot and a limit.</Text>
      <Text c="dark.1" mt="md">The agent bids for the Bloxchain account below. The account owner signs a mandate that sets the highest bid and when it expires. The auction contract enforces it, and the agent’s key can’t do anything except bid.</Text>
      {!account && <Button mt="xl" size="md" onClick={openSignIn}>Sign in as agent operator</Button>}
      {account && role !== 'agent' && <Text fz="sm" c="dark.2" mt="lg">You’re signed in as a {role}. Switch to agent operator from the account menu to run agents.</Text>}
    </Grid.Col>
    <Grid.Col span={{ base: 12, md: 7 }}>
      <Stack gap="lg">
        {open.length ? <Select label="Lot" size="md" allowDeselect={false} value={lot ? String(lot.id) : null} onChange={setLotId} data={open.map((entry) => ({ value: String(entry.id), label: `Lot ${String(entry.id).padStart(3, '0')} · ${displayLotTitle(entry.title)}` }))} />
          : <Text c="dark.2">No lots are open right now. When a seller opens one, you can point the agent at it here.</Text>}
        <Grid><Grid.Col span={6}><NumberInput label="Highest bid (points)" size="md" min={1} allowDecimal={false} value={cap} onChange={(value) => setCap(Number(value) || 1)} /></Grid.Col>
          <Grid.Col span={6}><NumberInput label="Mandate lasts (hours)" size="md" min={1} max={720} allowDecimal={false} value={hours} onChange={(value) => setHours(Number(value) || 1)} /></Grid.Col></Grid>
        <div><Text fz="sm" mb={8}>Strategy</Text><SegmentedControl fullWidth value={strategy} onChange={setStrategy} data={strategies.map(({ value, label }) => ({ value, label }))} styles={{ root: { background: 'var(--paper-deep)' } }} />
          <Text fz="sm" c="dark.2" mt={8}>{strategies.find((entry) => entry.value === strategy).text}</Text></div>

        {lot && <Table fz="sm" verticalSpacing={9} styles={{ td: { borderColor: 'var(--line)', paddingInline: 0 } }}><Table.Tbody>
          <Table.Tr><Table.Td c="dark.2">Mandate onchain</Table.Td><Table.Td ta="right">{mandate === null ? '…' : active ? `${mandate.cap} pts until ${new Date(Number(mandate.expiry) * 1000).toLocaleString()}` : 'None yet'}</Table.Td></Table.Tr>
          <Table.Tr><Table.Td c="dark.2">Current bid</Table.Td><Table.Td ta="right">{lot.high ? `${lot.high} pts${leading ? ', held by the agent' : ''}` : 'No bids'}</Table.Td></Table.Tr>
          <Table.Tr><Table.Td c="dark.2">Agent account</Table.Td><Table.Td ta="right"><Anchor href={`https://sepolia.etherscan.io/address/${governedAccount}`} target="_blank" className="chain-address" c="dark.0">{governedAccount.slice(0, 10)}…{governedAccount.slice(-6)}</Anchor></Table.Td></Table.Tr>
        </Table.Tbody></Table>}

        <div>
          <Text fz="sm" mb={8}>1. As the account owner, sign the mandate</Text>
          <Command>{`AUCTION_ID=${id} AGENT_CAP=${cap} MANDATE_SECONDS=${hours * 3600} \\\n  node --env-file=.env.local scripts/provision-agent.mjs`}</Command>
        </div>
        <div>
          <Text fz="sm" mb={8}>2. Start the agent</Text>
          <Command>{`AUCTION_ID=${id} AGENT_STRATEGY=${strategy} \\\n  node --env-file=.env.local scripts/buyer-agent.mjs --watch`}</Command>
          <Text fz="xs" c="dark.2" mt={8}>The agent runs on your machine. Its keys stay in .env.local and never reach this site. Its bids appear on the auction floor, marked “agent”.</Text>
        </div>
      </Stack>
    </Grid.Col>
  </Grid>;
}
