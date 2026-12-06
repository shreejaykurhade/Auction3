'use client';

import { Anchor, Box, Burger, Container, Divider, Drawer, Group, SimpleGrid, Stack, Text, UnstyledButton } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LiveDot } from './kit';
import { SessionButton } from './session';

export function Logo() {
  return <Anchor component={Link} href="/" underline="never" c="dark.0" aria-label="Auction3 home">
    <Group gap={10} wrap="nowrap">
      <Box w={28} h={28} style={{ borderRadius: 8, display: 'grid', placeItems: 'center', background: 'linear-gradient(135deg, #f2d394, #b58637)', boxShadow: '0 6px 18px -6px rgba(215,170,85,.6)' }}>
        <Text fz={15} fw={800} c="#1a1408" lh={1}>3</Text>
      </Box>
      <Text fz={19} fw={600} lh={1} style={{ letterSpacing: '-0.03em' }}>Auction<span style={{ color: 'var(--gold)' }}>3</span></Text>
    </Group>
  </Anchor>;
}

const sections = [['/market', 'Auctions'], ['/market?view=formats', 'Formats'], ['/market?view=agents', 'Agent desk'], ['/#collection', 'Collection'], ['/mint', 'Mint']];

function NavLink({ href, label, onClick, active }) {
  return <UnstyledButton component={Link} href={href} onClick={onClick} className="nav-link" style={active ? { color: 'var(--ivory)', background: 'rgba(255,255,255,.06)' } : undefined}>{label}</UnstyledButton>;
}

export function SiteHeader({ links = sections }) {
  const [opened, { toggle, close }] = useDisclosure(false);
  const pathname = usePathname();
  return <Box component="header" pos="sticky" top={0} className="glass" style={{ zIndex: 100, borderBottom: '1px solid var(--line)' }}>
    <Container size="xl" h={68}>
      <Group h="100%" justify="space-between" wrap="nowrap">
        <Logo />
        <Group gap={4} visibleFrom="md" className="card-solid" p={4} style={{ borderRadius: 999, background: 'rgba(255,255,255,.02)' }}>
          {links.map(([href, label]) => <NavLink key={href} href={href} label={label} active={href === pathname} />)}
        </Group>
        <Group gap="sm" wrap="nowrap">
          <Box visibleFrom="sm"><span className="chip chip-live" title="Contracts and agents are live on Sepolia testnet"><LiveDot />Sepolia</span></Box>
          <SessionButton />
          <Burger opened={opened} onClick={toggle} hiddenFrom="md" size="sm" color="var(--ivory)" aria-label="Open navigation" />
        </Group>
      </Group>
    </Container>
    <Drawer opened={opened} onClose={close} title={<Logo />} hiddenFrom="md" position="right" size="xs">
      <Stack gap={4} mt="md">{links.map(([href, label]) => <NavLink key={href} href={href} label={label} onClick={close} />)}</Stack>
    </Drawer>
  </Box>;
}

export function SiteFooter() {
  const columns = [
    ['Buy and sell', [['/market', 'Auction floor'], ['/market?view=seller', 'Sell an item'], ['/market?view=formats', 'Market formats'], ['/market?view=agents', 'Agent desk']]],
    ['Collection', [['/mint', 'Mint the Cabinet'], ['/#collection', 'Browse the pieces']]],
    ['Build', [['/deploy', 'Deploy contracts'], ['/api/agent/report', 'Governance report (JSON)'], ['https://github.com/shreejaykurhade/Auction3', 'Source code'], ['https://bloxchain.app', 'Bloxchain']]],
  ];
  return <Box component="footer" mt={40} style={{ borderTop: '1px solid var(--line)' }} pt={64} pb={40}>
    <Container size="xl">
      <SimpleGrid cols={{ base: 1, sm: 2, md: 4 }} spacing={48}>
        <Stack gap="md">
          <Logo />
          <Text c="dark.2" fz="sm" maw={280}>Onchain auctions for NFTs, tokens, vault shares, contracts and physical items, with agents that bid under onchain guardrails.</Text>
          <span className="chip chip-gold" style={{ alignSelf: 'flex-start' }}>Governed by Bloxchain</span>
        </Stack>
        {columns.map(([title, items]) => <Stack key={title} gap={10}><Text fz="sm" fw={600} c="dark.0">{title}</Text>
          {items.map(([href, label]) => <Anchor key={href} href={href} c="dark.2" fz="sm" target={href.startsWith('http') ? '_blank' : undefined}>{label}</Anchor>)}</Stack>)}
      </SimpleGrid>
      <Divider my={36} color="var(--line)" />
      <Text fz="xs" c="dark.3" maw={760}>Testnet software. Bids are points and settle with 0 ETH. Catalogue images are illustrations. Physical lots are delivered by their sellers; Auction3 does not check authenticity or delivery.</Text>
    </Container>
  </Box>;
}
