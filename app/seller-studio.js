'use client';

import { Anchor, Box, Button, Chip, Grid, Group, NumberInput, Select, SegmentedControl, Skeleton, Stack, Text, TextInput, Title, UnstyledButton } from '@mantine/core';
import Link from 'next/link';
import { useEffect, useState } from 'react';

function Section({ title, note, children }) {
  return <Grid gutter={{ base: 16, md: 48 }} py={40} className="rule">
    <Grid.Col span={{ base: 12, md: 4 }}><Text className="serif" fz={26} lh={1.15}>{title}</Text>{note && <Text fz="sm" c="dark.2" mt="xs" maw={280}>{note}</Text>}</Grid.Col>
    <Grid.Col span={{ base: 12, md: 8 }}><Stack gap="lg">{children}</Stack></Grid.Col>
  </Grid>;
}

export default function SellerStudio({ initialItem, account, busy, configured, onConnect, onList, ownLots, onPick }) {
  const [duration, setDuration] = useState({ days: 0, hours: 0, minutes: 10 });
  const [mode, setMode] = useState('immediate');
  const [kind, setKind] = useState('digital');
  const [extension, setExtension] = useState('20');
  const [item, setItem] = useState(initialItem ?? { title: '', collection: '', id: '' });
  const [inventory, setInventory] = useState({ account: '', items: [] });
  useEffect(() => { if (initialItem) setItem(initialItem); }, [initialItem]);
  useEffect(() => {
    if (!account) return;
    const controller = new AbortController();
    fetch(`/api/inventory?account=${encodeURIComponent(account)}`, { signal: controller.signal })
      .then(async (response) => ({ ok: response.ok, ...await response.json() }))
      .then((result) => { if (!controller.signal.aborted) setInventory({ ...result, account }); })
      .catch(() => { if (!controller.signal.aborted) setInventory({ account, error: 'Your wallet inventory couldn’t be loaded.' }); });
    return () => controller.abort();
  }, [account]);
  const total = Number(duration.days) * 1440 + Number(duration.hours) * 60 + Number(duration.minutes);
  const validDuration = Number.isInteger(total) && total >= 1 && total <= 43200;

  if (!account) return <Stack gap="lg" maw={560} py={40} className="rule">
    <Text className="serif" fz={30} lh={1.15}>Sign in as a seller to list an item.</Text>
    <Text c="dark.2">Use the wallet that holds the token. You can sign out afterwards and sign back in as a buyer or agent operator.</Text>
    <Group><Button size="lg" onClick={onConnect}>Sign in</Button><Anchor component={Link} href="/mint" className="link-quiet">Mint something to sell</Anchor></Group>
  </Stack>;

  return <form onSubmit={(event) => { event.preventDefault(); onList(new FormData(event.currentTarget), total, mode); }}>
    <input type="hidden" name="kind" value={kind} />
    <Section title="The item" note="Ownership is checked onchain before the token goes into escrow.">
      <SegmentedControl value={kind} onChange={setKind} data={[{ value: 'digital', label: 'Digital collectible' }, { value: 'physical', label: 'Physical item' }]} styles={{ root: { background: 'var(--paper-deep)' } }} />
      {kind === 'physical' && <Text fz="sm" c="dark.1">List the item’s ERC-721 receipt. The receipt should describe the object, its condition and how it will be delivered. After the sale, you deliver it to the winner.</Text>}
      <Box>
        <Text fz="sm" c="dark.2" mb={8}>In your wallet</Text>
        {inventory.account !== account ? <Skeleton h={28} /> : inventory.error ? <Text fz="sm" c="dark.2">{inventory.error}</Text> : inventory.items?.length
          ? <Group gap={6}>{inventory.items.map((owned) => <Chip key={`${owned.collection}-${owned.id}`} size="sm" radius={2} variant="outline" checked={item.collection === owned.collection && String(item.id) === String(owned.id)} onChange={() => setItem(owned)}>{owned.title} #{owned.id}</Chip>)}</Group>
          : <Text fz="sm" c="dark.2">No tokens found. Enter one below, or <Anchor component={Link} href="/mint" fz="sm">mint the Cabinet</Anchor>.</Text>}
      </Box>
      <TextInput name="title" label="Title" maxLength={100} placeholder="Celestial Brass Astrolabe" value={item.title} onChange={(event) => setItem({ ...item, title: event.target.value })} required size="md" />
      <Grid><Grid.Col span={{ base: 12, sm: 8 }}><TextInput name="collection" label="Collection address" placeholder="0x…" value={item.collection} onChange={(event) => setItem({ ...item, collection: event.target.value })} required size="md" classNames={{ input: 'chain-address' }} /></Grid.Col>
        <Grid.Col span={{ base: 12, sm: 4 }}><TextInput name="token" label="Token ID" inputMode="numeric" pattern="[0-9]+" placeholder="1" value={item.id} onChange={(event) => setItem({ ...item, id: event.target.value })} required size="md" /></Grid.Col></Grid>
    </Section>

    <Section title="Terms" note="Terms are locked once the item is listed.">
      <Grid><Grid.Col span={6}><NumberInput name="opening" label="Opening bid (points)" min={1} defaultValue={10} allowDecimal={false} required size="md" /></Grid.Col><Grid.Col span={6}><NumberInput name="step" label="Minimum raise (points)" min={1} defaultValue={1} allowDecimal={false} required size="md" /></Grid.Col></Grid>
      <Grid>{Object.keys(duration).map((unit) => <Grid.Col span={4} key={unit}><NumberInput label={unit[0].toUpperCase() + unit.slice(1)} min={0} max={{ days: 30, hours: 23, minutes: 59 }[unit]} allowDecimal={false} value={duration[unit]} onChange={(value) => setDuration({ ...duration, [unit]: Number(value) || 0 })} size="md" /></Grid.Col>)}</Grid>
      <Text fz="sm" c={validDuration ? 'dark.2' : 'red'}>{validDuration ? `Runs ${Math.floor(total / 1440)}d ${Math.floor(total % 1440 / 60)}h ${total % 60}m after bidding opens.` : 'Choose a duration between 1 minute and 30 days.'}</Text>
      <Grid><Grid.Col span={{ base: 12, sm: 6 }}><Select name="window" label="Extend the clock after a late bid" value={extension} onChange={(value) => setExtension(value ?? '0')} allowDeselect={false} size="md" data={[{ value: '0', label: 'Off' }, { value: '20', label: '20 seconds' }, { value: '60', label: '1 minute' }, { value: '120', label: '2 minutes' }]} /></Grid.Col>
        {extension !== '0' && <Grid.Col span={{ base: 12, sm: 6 }}><NumberInput name="maxExtension" label="Most it can add (minutes)" min={Math.ceil(Number(extension) / 60)} max={60} defaultValue={2} allowDecimal={false} required size="md" /></Grid.Col>}</Grid>
    </Section>

    <Section title="Opening" note="Open bidding straight away, or let a seller agent open it later.">
      <SegmentedControl value={mode} onChange={setMode} data={[{ value: 'immediate', label: 'Open when listed' }, { value: 'agent', label: 'A seller agent opens it' }]} styles={{ root: { background: 'var(--paper-deep)' } }} />
      {mode === 'agent' && <TextInput name="agent" label="Seller agent wallet" placeholder="0x…" required size="md" description="This wallet can open the lot. You can also open it yourself." />}
      <Group gap="xl" mt="sm"><Button type="submit" size="lg" loading={busy} disabled={!configured || !validDuration}>{mode === 'agent' ? 'List and assign agent' : 'List and open bidding'}</Button><Text fz="sm" c="dark.2">0 ETH. You pay only gas.</Text></Group>
    </Section>

    {ownLots.length > 0 && <Section title="Your lots">
      <Stack gap={0}>{ownLots.map((lot) => <UnstyledButton key={String(lot.id)} onClick={() => onPick(lot.id)} py="sm" className="rule"><Group justify="space-between"><Text>{lot.title}</Text><Text fz="sm" c="dark.2">Lot {String(lot.id).padStart(3, '0')}</Text></Group></UnstyledButton>)}</Stack>
    </Section>}
  </form>;
}
