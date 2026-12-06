'use client';

import { Anchor, Button, CopyButton, Grid, Group, Skeleton, Stack, Table, Text, UnstyledButton } from '@mantine/core';
import { useEffect, useState } from 'react';
import { zeroAddress } from 'viem';
import { governanceUrl, governedAccount, readGovernance } from '../lib/governance';

function Address({ value, wallet }) {
  if (!value || value.toLowerCase() === zeroAddress) return <Text fz="sm" c="dark.2">Unassigned</Text>;
  return <Group gap={10} wrap="nowrap" justify="flex-end"><Anchor className="chain-address" c="dark.0" href={`https://sepolia.etherscan.io/address/${value}`} target="_blank">{value.slice(0, 10)}…{value.slice(-6)}</Anchor>
    <CopyButton value={value}>{({ copied, copy }) => <UnstyledButton fz="xs" c={copied ? 'sage.4' : 'dark.2'} onClick={copy}>{copied ? 'Copied' : 'Copy'}</UnstyledButton>}</CopyButton>
    {wallet?.toLowerCase() === value.toLowerCase() && <Text fz="xs" c="gold.4">you</Text>}</Group>;
}

export default function GovernancePanel({ wallet }) {
  const [record, setRecord] = useState(null);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let ignore = false;
    readGovernance().then((result) => { if (!ignore) { setRecord(result); setError(''); } }).catch(() => { if (!ignore) setError('Couldn’t read the account from Sepolia. Try again.'); }).finally(() => { if (!ignore) setLoading(false); });
    return () => { ignore = true; };
  }, [refresh]);
  const rows = record ? [
    ['Account', governedAccount, 'The Bloxchain account the agent bids from.'],
    ['Owner', record.owner, 'Sets permissions and signs mandates.'],
    ...record.broadcasters.map((value) => ['Broadcaster', value, 'Submits signed requests and pays gas.']),
    ['Recovery', record.recovery, 'Can recover the account if keys are lost.'],
  ] : [];

  return <Grid gutter={{ base: 40, md: 80 }} pt={64} className="rule">
    <Grid.Col span={{ base: 12, md: 5 }}>
      <Text className="serif" fz={32} lh={1.1}>The agent’s account</Text>
      <Text c="dark.1" mt="md">A Bloxchain BasicAccount. Each role is held by a separate key, and changes made outside a signed request have to wait out a timelock.</Text>
      <Group mt="xl" gap="xl"><Button variant="outline" color="gray" c="dark.0" loading={loading} onClick={() => { setLoading(true); setRefresh(refresh + 1); }}>Refresh</Button><Anchor href={governanceUrl} target="_blank" className="link-quiet" fz="sm">Manage in Bloxchain</Anchor></Group>
    </Grid.Col>
    <Grid.Col span={{ base: 12, md: 7 }}>
      {error && <Text c="red.4" fz="sm" mb="md">{error}</Text>}
      {!record && loading ? <Stack>{[1, 2, 3, 4].map((n) => <Skeleton key={n} h={44} />)}</Stack> : record && <>
        <Table fz="sm" verticalSpacing={14} styles={{ td: { borderColor: 'var(--line)', paddingInline: 0, verticalAlign: 'top' } }}><Table.Tbody>
          {rows.map(([label, value, text]) => <Table.Tr key={`${label}-${value}`}><Table.Td><Text fz="sm">{label}</Text><Text fz="xs" c="dark.2">{text}</Text></Table.Td><Table.Td><Address value={value} wallet={wallet} /></Table.Td></Table.Tr>)}
          <Table.Tr><Table.Td><Text fz="sm">Timelock</Text></Table.Td><Table.Td ta="right">{record.timelock % 86400n === 0n ? `${record.timelock / 86400n} ${record.timelock === 86400n ? 'day' : 'days'}` : `${record.timelock} seconds`}</Table.Td></Table.Tr>
        </Table.Tbody></Table>
        <Text fz="xs" c="dark.3" mt="sm">Read at Sepolia block {String(record.blockNumber)}</Text>
      </>}
    </Grid.Col>
  </Grid>;
}
