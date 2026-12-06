'use client';

import { Anchor, Badge, Box, Button, CopyButton, Grid, Group, Skeleton, Spoiler, Stack, Table, Text, ThemeIcon, UnstyledButton } from '@mantine/core';
import { IconAlertTriangle, IconCircleCheckFilled, IconFingerprint, IconHistory, IconKey, IconShieldCheck, IconUserShield } from '@tabler/icons-react';
import { useCallback, useEffect, useState } from 'react';
import { zeroAddress } from 'viem';
import { governanceUrl } from '../lib/governance';

const ROLE_LABELS = { OWNER_ROLE: 'Owner', BROADCASTER_ROLE: 'Broadcaster', RECOVERY_ROLE: 'Recovery', AUCTION3_AGENT: 'Bidding agent', AUCTION3_FORMAT_AGENT: 'Format agent' };
const ROLE_NOTES = {
  OWNER_ROLE: 'Configures roles and whitelists, and signs mandates.',
  BROADCASTER_ROLE: 'Submits requests that others signed, and pays the gas. It cannot change them.',
  RECOVERY_ROLE: 'Can take over ownership, behind the timelock, if the owner key is lost.',
  AUCTION3_AGENT: 'The English-auction bidding agent’s signing key.',
  AUCTION3_FORMAT_AGENT: 'The LangGraph agent’s signing key, for Dutch, sealed, batch and prediction markets.',
};
const AGENT_ROLES = ['AUCTION3_AGENT', 'AUCTION3_FORMAT_AGENT'];
const ACTIONS = {
  EXECUTE_TIME_DELAY_REQUEST: 'request (timelocked)', EXECUTE_TIME_DELAY_APPROVE: 'approve after the timelock', EXECUTE_TIME_DELAY_CANCEL: 'cancel a timelocked request',
  SIGN_META_REQUEST_AND_APPROVE: 'sign a request', SIGN_META_APPROVE: 'sign an approval', SIGN_META_CANCEL: 'sign a cancellation',
  EXECUTE_META_REQUEST_AND_APPROVE: 'submit a signed request', EXECUTE_META_APPROVE: 'submit a signed approval', EXECUTE_META_CANCEL: 'submit a signed cancellation',
};
const STATUS_COLORS = { COMPLETED: 'sage', FAILED: 'red', PENDING: 'gold', CANCELLED: 'gray', EXECUTING: 'gold' };
const HANDLER = 'requestAndApproveExecution';
const short = (value) => `${value.slice(0, 6)}…${value.slice(-4)}`;
const same = (a, b) => Boolean(a && b && a.toLowerCase() === b.toLowerCase());
const fnName = (signature) => signature.split('(')[0];
const roleLabel = (name) => ROLE_LABELS[name] ?? name;
const actionText = (actions) => [...new Set(actions.map((action) => ACTIONS[action] ?? action))].join(', ');
const duration = (seconds) => (seconds % 86400 === 0 ? `${seconds / 86400} ${seconds === 86400 ? 'day' : 'days'}` : seconds % 3600 === 0 ? `${seconds / 3600} h` : `${seconds} s`);
function ago(seconds, now) {
  const delta = Math.max(0, now - seconds);
  return delta < 90 ? `${delta}s ago` : delta < 5400 ? `${Math.round(delta / 60)} min ago` : delta < 172800 ? `${Math.round(delta / 3600)} h ago` : `${Math.round(delta / 86400)} days ago`;
}

function Address({ value, wallet, label }) {
  if (!value || same(value, zeroAddress)) return <Text fz="sm" c="dark.2">Unassigned</Text>;
  return <Group gap={10} wrap="nowrap">
    <Anchor className="chain-address" c="dark.0" href={`https://sepolia.etherscan.io/address/${value}`} target="_blank">{label ?? short(value)}</Anchor>
    <CopyButton value={value}>{({ copied, copy }) => <UnstyledButton fz="xs" c={copied ? 'sage.4' : 'dark.2'} onClick={copy}>{copied ? 'Copied' : 'Copy'}</UnstyledButton>}</CopyButton>
    {same(wallet, value) && <Text fz="xs" c="gold.4">you</Text>}
  </Group>;
}

function Section({ title, text, children, id, icon: Icon, color = 'gold' }) {
  return <Box className="card" p={{ base: 'lg', md: 'xl' }} id={id} style={{ scrollMarginTop: 90 }}>
    <Grid gutter={{ base: 20, md: 48 }}>
      <Grid.Col span={{ base: 12, md: 4 }}>
        {Icon && <ThemeIcon size={40} radius="md" variant="light" color={color} mb="md"><Icon size={20} stroke={1.7} /></ThemeIcon>}
        <Text className="serif" fz={22} lh={1.2}>{title}</Text>
        {text && <Text c="dark.2" fz="sm" mt="sm" lh={1.55}>{text}</Text>}
      </Grid.Col>
      <Grid.Col span={{ base: 12, md: 8 }}>{children}</Grid.Col>
    </Grid>
  </Box>;
}

const tableStyles = { td: { borderColor: 'var(--line)', paddingInline: 0, verticalAlign: 'top', paddingRight: 16 }, th: { borderColor: 'var(--line)', paddingInline: 0, fontWeight: 400, color: 'var(--muted)', fontSize: 12 } };

export default function GovernancePanel({ wallet }) {
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/agent/report', { cache: 'no-store' });
      const body = await response.json();
      setReport(body);
      setError(body.ok ? '' : body.reason);
    } catch { setError('Couldn’t read the account from Sepolia. Try again.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => {
    load();
    const poll = setInterval(load, 20000);
    return () => clearInterval(poll);
  }, [load]);
  // Links from the auction floor point at one audit row; scroll to it once the history has loaded.
  useEffect(() => {
    if (!report?.ok || !window.location.hash.startsWith('#audit')) return;
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [report?.ok]);

  if (!report) return <Stack pt={64} className="rule">{[1, 2, 3, 4].map((n) => <Skeleton key={n} h={48} />)}</Stack>;
  if (!report.ok) return <Section title="The agent’s account" text="A Bloxchain BasicAccount governs the agent.">
    <Text c="dark.1" fz="sm">{error}</Text>
    <Address value={report.account} />
    <Button mt="lg" variant="outline" color="gray" c="dark.0" loading={loading} onClick={load}>Try again</Button>
  </Section>;

  const now = Number(report.readAt);
  const targetName = (address) => (same(address, report.auction) ? 'Auction3' : same(address, report.formats) ? 'MarketFormats' : short(address));
  const custom = report.functions.filter((fn) => !fn.protected);
  const agentRole = report.roles.find((role) => role.name === 'AUCTION3_AGENT');
  const agentCalls = (agentRole?.permissions ?? []).filter((permission) => fnName(permission.signature) !== HANDLER);
  const formatRole = report.roles.find((role) => role.name === 'AUCTION3_FORMAT_AGENT');
  const formatCalls = (formatRole?.permissions ?? []).filter((permission) => fnName(permission.signature) !== HANDLER);
  const agentTargets = (signature) => [...new Set(custom.filter((fn) => fn.signature === signature).flatMap((fn) => fn.targets))].map(targetName);
  const failed = report.history.filter((entry) => entry.status === 'FAILED').length;

  return <Stack gap="md">
    <Section icon={IconShieldCheck} title="The agent’s account" text="A Bloxchain BasicAccount, minted from the official factory. Every bid the agent makes goes through it, and the account checks who signed, what is being called and where, before anything runs.">
      <Stack gap="lg">
        <Address value={report.account} wallet={wallet} label={report.account} />
        <Box p="lg" className="paper-card" style={{ border: '1px solid var(--line)' }}>
          <Text className="label" mb="xs">What the agent can do, as the chain enforces it right now</Text>
          <Stack gap={8}>
            {report.agents.length ? <Text fz="sm">The agent key {report.agents.map((agent) => <Text span key={agent} className="chain-address" c="gold.3">{short(agent)} </Text>)}can sign {agentCalls.length === 1 ? 'one kind of request' : `${agentCalls.length} kinds of request`}: {agentCalls.map((permission, index) => <Text span inherit key={permission.selector}>{index ? ', ' : ''}<Text span inherit fw={600}>{fnName(permission.signature)}</Text> on {agentTargets(permission.signature).join(' and ') || 'no whitelisted contract'}</Text>)}. Nothing else.</Text>
              : <Text fz="sm" c="dark.2">No agent role is set up on this account yet. Run provision-agent.mjs.</Text>}
            {formatRole && <Text fz="sm">The LangGraph format agent {report.formatAgents.map((agent) => <Text span key={agent} className="chain-address" c="gold.3">{short(agent)} </Text>)}has its own role: {formatCalls.map((permission) => fnName(permission.signature)).join(', ')} on {agentTargets(formatCalls[0]?.signature ?? '').join(' and ') || 'MarketFormats'}, and nothing on Auction3. Its proposals from Claude also pass a code guard before they are signed.</Text>}
            <Text fz="sm">Auction3 accepts the account’s bid only up to the cap the owner signed, and only until its expiry.</Text>
            <Text fz="sm">Only the broadcaster {report.broadcasters.map((b) => <Text span key={b} className="chain-address">{short(b)} </Text>)}can submit signed requests, and any change it makes breaks the signature.</Text>
            <Text fz="sm">Ownership and broadcaster changes outside a signed request have to wait out a {duration(Number(report.timelock))} timelock{report.pending.length ? `, and ${report.pending.length} ${report.pending.length === 1 ? 'is' : 'are'} pending now` : ''}.</Text>
          </Stack>
        </Box>
        <div>
          <Text className="label" mb={8}>Flows, checked against the account’s configuration</Text>
          <Stack gap={6}>{report.flows.map((flow) => <Group key={flow.id} justify="space-between" wrap="nowrap" gap="md" px="sm" py={8} style={{ borderRadius: 10, background: 'rgba(255,255,255,.025)', border: '1px solid var(--line)' }}>
            <Group gap={10} wrap="nowrap">{flow.open ? <IconCircleCheckFilled size={18} color="var(--live)" /> : <IconAlertTriangle size={18} color="var(--danger)" />}<Text fz="sm">{flow.label}</Text></Group>
            <Badge color={flow.open ? 'sage' : 'red'} title={[...flow.missing, ...flow.errors].join('\n')}>{flow.open ? 'Open' : 'Not ready'}</Badge>
          </Group>)}</Stack>
          {report.flows.some((flow) => !flow.open) && <Text fz="xs" c="dark.2" mt={6}>{report.flows.flatMap((flow) => [...flow.missing, ...flow.errors]).slice(0, 3).join(' · ')}</Text>}
        </div>
        <Group gap="xl"><Button variant="outline" color="gray" c="dark.0" loading={loading} onClick={load}>Refresh</Button><Anchor href={governanceUrl} target="_blank" className="link-quiet" fz="sm">Manage in Bloxchain</Anchor><Anchor href="/api/agent/report" target="_blank" className="link-quiet" fz="sm">JSON report</Anchor></Group>
      </Stack>
    </Section>

    <Section icon={IconUserShield} color="violet" title="Who holds what" text="Each role is a separate key. A role can only do what its permissions list, and the agent role is limited to bidding.">
      <Table fz="sm" verticalSpacing={12} styles={tableStyles}><Table.Tbody>
        {report.roles.map((role) => {
          const calls = role.permissions.filter((permission) => !AGENT_ROLES.includes(role.name) || fnName(permission.signature) !== HANDLER);
          return <Table.Tr key={role.hash}>
            <Table.Td w="34%"><Text fz="sm">{roleLabel(role.name)}</Text><Text fz="xs" c="dark.2">{ROLE_NOTES[role.name] ?? 'Custom role'}</Text>
              <Stack gap={2} mt={6}>{role.wallets.map((value) => <Address key={value} value={value} wallet={wallet} />)}</Stack></Table.Td>
            <Table.Td>{role.protected
              ? <Spoiler maxHeight={44} showLabel="Show all" hideLabel="Hide" styles={{ control: { fontSize: 12, color: 'var(--muted)' } }}>
                <Text fz="xs" c="dark.2" mb={4}>{calls.length} protected system functions</Text>
                {calls.map((permission) => <Text key={permission.selector} fz="xs"><Text span inherit className="chain-address">{fnName(permission.signature)}</Text> <Text span inherit c="dark.2">· {actionText(permission.actions)}</Text></Text>)}
              </Spoiler>
              : <Stack gap={4}>{calls.map((permission) => <Text key={permission.selector} fz="sm"><Text span inherit fw={500}>{fnName(permission.signature)}</Text> <Text span inherit c="dark.2">· {actionText(permission.actions)}</Text></Text>)}
                {AGENT_ROLES.includes(role.name) && <Text fz="xs" c="dark.2">Its requests travel through {HANDLER}, which it may sign but not submit.</Text>}</Stack>}
            </Table.Td>
          </Table.Tr>;
        })}
      </Table.Tbody></Table>
    </Section>

    <Section icon={IconKey} color="blue" title="Guarded functions" text="Calls the account will make on someone’s behalf. Each has its own operation type and a whitelist of contracts it may reach.">
      {custom.length ? <Table fz="sm" verticalSpacing={10} styles={tableStyles}>
        <Table.Thead><Table.Tr><Table.Th>Function</Table.Th><Table.Th>Operation</Table.Th><Table.Th>May call</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>{custom.map((fn) => <Table.Tr key={fn.selector}>
          <Table.Td><Text className="chain-address">{fn.signature}</Text></Table.Td><Table.Td c="dark.1">{fn.operation}</Table.Td>
          <Table.Td>{fn.targets.length ? fn.targets.map((target) => <Anchor key={target} href={`https://sepolia.etherscan.io/address/${target}`} target="_blank" c="dark.0" fz="sm" display="block">{targetName(target)}</Anchor>) : <Text fz="sm" c="dark.2">Nothing whitelisted</Text>}</Table.Td>
        </Table.Tr>)}</Table.Tbody>
      </Table> : <Text fz="sm" c="dark.2">No guarded functions registered yet.</Text>}
      <Text fz="xs" c="dark.3" mt="sm">Plus {report.functions.length - custom.length} protected system functions that come with every BasicAccount.</Text>
    </Section>

    <Section id="audit" icon={IconHistory} color="teal" title="Audit trail" text={`The account’s own record of every request, newest first.${failed ? ` ${failed} were refused by the target contract and recorded as failed.` : ''}`}>
      {report.history.length ? <Table fz="sm" verticalSpacing={10} styles={tableStyles}>
        <Table.Thead><Table.Tr><Table.Th>#</Table.Th><Table.Th>Request</Table.Th><Table.Th>Signed by</Table.Th><Table.Th>Result</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>{report.history.map((entry) => <Table.Tr key={entry.txId} id={entry.hash ? `audit-${entry.hash}` : undefined}>
          <Table.Td className="tabular" c="dark.2">{entry.txId}</Table.Td>
          <Table.Td><Text fz="sm">{entry.text}</Text>{entry.time && <Text fz="xs" c="dark.2">{ago(Number(entry.time), now)}</Text>}</Table.Td>
          <Table.Td><Text fz="sm">{entry.requesterRoles.map(roleLabel).join(', ') || 'Unknown'}</Text><Text fz="xs" c="dark.2" className="chain-address">{short(entry.requester)}</Text></Table.Td>
          <Table.Td><Badge color={STATUS_COLORS[entry.status] ?? 'gray'}>{entry.status === 'COMPLETED' ? 'Completed' : entry.status === 'FAILED' ? 'Refused' : entry.status.toLowerCase()}</Badge>
            {entry.reason && <Text fz="xs" c="red.3" mt={4}>{entry.reason}</Text>}
            {entry.hash && <Anchor href={`https://sepolia.etherscan.io/tx/${entry.hash}`} target="_blank" fz="xs" c="dark.2" display="block" mt={4}>View tx</Anchor>}</Table.Td>
        </Table.Tr>)}</Table.Tbody>
      </Table> : <Text fz="sm" c="dark.2">No requests yet. The first governed bid will appear here.</Text>}
    </Section>

    <Section icon={IconFingerprint} color="pink" title="Mandates" text="What the owner has authorised, as Auction3 stores it. The contract checks these on every bid from the account.">
      {report.mandates.length ? <Table fz="sm" verticalSpacing={10} styles={tableStyles}>
        <Table.Thead><Table.Tr><Table.Th>Lot</Table.Th><Table.Th>Cap</Table.Th><Table.Th>Expires</Table.Th><Table.Th>Status</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>{report.mandates.map((mandate) => <Table.Tr key={mandate.lot}>
          <Table.Td><Text fz="sm">#{String(mandate.lot).padStart(3, '0')} {mandate.title}</Text></Table.Td>
          <Table.Td className="tabular">{mandate.cap} pts</Table.Td>
          <Table.Td c="dark.1">{Number(mandate.expiry) ? new Date(Number(mandate.expiry) * 1000).toLocaleString() : '—'}</Table.Td>
          <Table.Td>{mandate.leading ? <Text fz="sm" c="sage.4">Leading at {mandate.high} pts</Text> : mandate.live ? <Text fz="sm">Active</Text> : <Text fz="sm" c="dark.2">{mandate.cap === '0' ? 'Stopped' : 'Expired'}</Text>}</Table.Td>
        </Table.Tr>)}</Table.Tbody>
      </Table> : <Text fz="sm" c="dark.2">No mandates on recent lots.</Text>}
      <Text fz="xs" c="dark.3" mt="lg">Read at Sepolia block {report.block}.</Text>
    </Section>
  </Stack>;
}
