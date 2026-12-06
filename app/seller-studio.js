'use client';

import { Anchor, Box, Button, Grid, Group, NumberInput, Select, SegmentedControl, Stack, Text, TextInput, ThemeIcon, UnstyledButton } from '@mantine/core';
import { IconArrowRight, IconListCheck, IconLock, IconWallet } from '@tabler/icons-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import AssetPicker from './ui/asset-picker';

function Section({ title, note, children, n }) {
  return <Box className="card" p={{ base: 'lg', md: 'xl' }} mb="md">
    <Grid gutter={{ base: 16, md: 48 }}>
      <Grid.Col span={{ base: 12, md: 4 }}>
        {n && <Box w={28} h={28} mb="sm" style={{ borderRadius: '50%', display: 'grid', placeItems: 'center', background: 'rgba(215,170,85,.14)', border: '1px solid rgba(215,170,85,.4)' }}><Text fz={13} fw={700} c="gold.2">{n}</Text></Box>}
        <Text className="serif" fz={22} lh={1.2}>{title}</Text>{note && <Text fz="sm" c="dark.2" mt="xs" maw={300} lh={1.55}>{note}</Text>}
      </Grid.Col>
      <Grid.Col span={{ base: 12, md: 8 }}><Stack gap="lg">{children}</Stack></Grid.Col>
    </Grid>
  </Box>;
}

const SELL_STEPS = [
  [IconWallet, 'gold', 'Sign in with the wallet that holds it', 'Auction3 reads what you own and checks it onchain.'],
  [IconListCheck, 'violet', 'Set the terms', 'Opening bid, minimum raise, duration and a late-bid extension. Locked once listed.'],
  [IconLock, 'blue', 'It goes into escrow', 'The contract holds it until the close, then delivers it to the winner or back to you.'],
];

export default function SellerStudio({ initialItem, account, busy, configured, onConnect, onList, ownLots, onPick, reader, run }) {
  const [duration, setDuration] = useState({ days: 0, hours: 0, minutes: 10 });
  const [mode, setMode] = useState('immediate');
  const [extension, setExtension] = useState('20');
  const initial = useMemo(() => initialItem ? { kind: 'nft', token: initialItem.collection, id: initialItem.id } : undefined, [initialItem]);
  const [picked, setPicked] = useState(null);
  const [title, setTitle] = useState(initialItem?.title ?? '');
  const [touched, setTouched] = useState(Boolean(initialItem?.title));
  useEffect(() => { if (picked && !touched) setTitle(picked.title.slice(0, 100)); }, [picked, touched]);
  const total = Number(duration.days) * 1440 + Number(duration.hours) * 60 + Number(duration.minutes);
  const validDuration = Number.isInteger(total) && total >= 1 && total <= 43200;

  if (!account) return <Grid gutter={{ base: 24, md: 40 }}>
    <Grid.Col span={{ base: 12, md: 6 }}>
      <Stack gap="lg" py={{ base: 0, md: 24 }}>
        <Text className="label" c="gold.3">Seller studio</Text>
        <Text className="serif" fz={{ base: 28, md: 36 }} lh={1.15}>Sign in as a seller to list an item.</Text>
        <Text c="dark.2" lh={1.6}>Use the wallet that holds what you’re selling: an NFT, tokens, vault shares, editions, a contract you own, or a physical item with a receipt. You can sign out afterwards and sign back in as a buyer or agent operator.</Text>
        <Group><Button size="lg" onClick={onConnect} rightSection={<IconArrowRight size={18} />}>Sign in to sell</Button><Anchor component={Link} href="/mint" className="link-quiet" fz="sm">No item? Mint the Cabinet</Anchor></Group>
      </Stack>
    </Grid.Col>
    <Grid.Col span={{ base: 12, md: 6 }}>
      <Box className="card" p={{ base: 'lg', md: 'xl' }}>
        <Text className="label" mb="md">How selling works</Text>
        <Stack gap="lg">{SELL_STEPS.map(([Icon, color, title, text]) => <Group key={title} gap="md" wrap="nowrap" align="flex-start">
          <ThemeIcon size={40} radius="md" variant="light" color={color}><Icon size={20} /></ThemeIcon>
          <div><Text fw={600}>{title}</Text><Text fz="sm" c="dark.2" mt={2}>{text}</Text></div>
        </Group>)}</Stack>
        <Text fz="xs" c="dark.3" mt="lg">Every call sends 0 ETH. You pay only Sepolia gas.</Text>
      </Box>
    </Grid.Col>
  </Grid>;

  return <form onSubmit={(event) => { event.preventDefault(); onList(new FormData(event.currentTarget), total, mode, picked); }}>
    <Section n={1} title="What you’re selling" note="Anything you hold onchain, or a physical item with a receipt. It goes into escrow when bidding opens and goes to the winner at the end.">
      <AssetPicker account={account} reader={reader} run={run} busy={busy} onChange={setPicked} initial={initial} />
      <TextInput name="title" label="Listing title" maxLength={100} value={title} onChange={(event) => { setTitle(event.target.value); setTouched(true); }} required size="md" />
    </Section>

    <Section n={2} title="Terms" note="Terms are locked once the item is listed.">
      <Grid><Grid.Col span={6}><NumberInput name="opening" label="Opening bid (points)" min={1} defaultValue={10} allowDecimal={false} required size="md" /></Grid.Col><Grid.Col span={6}><NumberInput name="step" label="Minimum raise (points)" min={1} defaultValue={1} allowDecimal={false} required size="md" /></Grid.Col></Grid>
      <Grid>{Object.keys(duration).map((unit) => <Grid.Col span={4} key={unit}><NumberInput label={unit[0].toUpperCase() + unit.slice(1)} min={0} max={{ days: 30, hours: 23, minutes: 59 }[unit]} allowDecimal={false} value={duration[unit]} onChange={(value) => setDuration({ ...duration, [unit]: Number(value) || 0 })} size="md" /></Grid.Col>)}</Grid>
      <Text fz="sm" c={validDuration ? 'dark.2' : 'red'}>{validDuration ? `Runs ${Math.floor(total / 1440)}d ${Math.floor(total % 1440 / 60)}h ${total % 60}m after bidding opens.` : 'Choose a duration between 1 minute and 30 days.'}</Text>
      <Grid><Grid.Col span={{ base: 12, sm: 6 }}><Select name="window" label="Extend the clock after a late bid" value={extension} onChange={(value) => setExtension(value ?? '0')} allowDeselect={false} size="md" data={[{ value: '0', label: 'Off' }, { value: '20', label: '20 seconds' }, { value: '60', label: '1 minute' }, { value: '120', label: '2 minutes' }]} /></Grid.Col>
        {extension !== '0' && <Grid.Col span={{ base: 12, sm: 6 }}><NumberInput name="maxExtension" label="Most it can add (minutes)" min={Math.ceil(Number(extension) / 60)} max={60} defaultValue={2} allowDecimal={false} required size="md" /></Grid.Col>}</Grid>
    </Section>

    <Section n={3} title="Opening" note="Open bidding straight away, or let a seller agent open it later.">
      <SegmentedControl value={mode} onChange={setMode} data={[{ value: 'immediate', label: 'Open when listed' }, { value: 'agent', label: 'A seller agent opens it' }]} styles={{ root: { background: 'var(--paper-deep)' } }} />
      {mode === 'agent' && <TextInput name="agent" label="Seller agent wallet" placeholder="0x…" required size="md" description="This wallet can open the lot. You can also open it yourself." />}
      <Group gap="xl" mt="sm"><Button type="submit" size="lg" loading={busy} disabled={!configured || !validDuration || !picked}>{mode === 'agent' ? 'List and assign agent' : 'List and open bidding'}</Button><Text fz="sm" c="dark.2">0 ETH. You pay only gas.</Text></Group>
    </Section>

    {ownLots.length > 0 && <Section title="Your lots">
      <Stack gap={0}>{ownLots.map((lot) => <UnstyledButton key={String(lot.id)} onClick={() => onPick(lot.id)} py="sm" className="rule"><Group justify="space-between"><Text>{lot.title}</Text><Text fz="sm" c="dark.2">Lot {String(lot.id).padStart(3, '0')}</Text></Group></UnstyledButton>)}</Stack>
    </Section>}
  </form>;
}
