'use client';

import { Anchor, Box, Burger, Container, Divider, Drawer, Group, SimpleGrid, Stack, Text, UnstyledButton } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useId } from 'react';
import { LiveDot } from './kit';
import { SessionButton } from './session';

/** The Auction3 mark: a gavel striking its block, cut out of a gold tile. Same drawing as app/icon.svg. */
export function LogoMark({ size = 30 }) {
  const id = useId().replace(/:/g, '');
  return <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden style={{ flex: 'none', filter: 'drop-shadow(0 6px 14px rgba(215,170,85,.35))' }}>
    <defs>
      <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f6dca0" /><stop offset=".55" stopColor="#d7aa55" /><stop offset="1" stopColor="#a87a2e" /></linearGradient>
      <linearGradient id={`${id}h`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".35" /><stop offset=".5" stopColor="#fff" stopOpacity="0" /></linearGradient>
    </defs>
    <rect x="1" y="1" width="30" height="30" rx="9" fill={`url(#${id}g)`} />
    <rect x="1" y="1" width="30" height="30" rx="9" fill={`url(#${id}h)`} />
    <g transform="rotate(-45 14 13)">
      <rect x="12.6" y="13.6" width="2.8" height="12.3" rx="1.4" fill="#16120a" />
      <rect x="7" y="8.6" width="14" height="6.8" rx="1.8" fill="#16120a" />
      <rect x="9.4" y="8.6" width="1.2" height="6.8" fill={`url(#${id}g)`} opacity=".9" />
      <rect x="17.4" y="8.6" width="1.2" height="6.8" fill={`url(#${id}g)`} opacity=".9" />
    </g>
    <rect x="17.5" y="23" width="9" height="3.2" rx="1.6" fill="#16120a" opacity=".78" />
  </svg>;
}

export function Logo() {
  return <Anchor component={Link} href="/" underline="never" c="dark.0" aria-label="Auction3 home">
    <Group gap={10} wrap="nowrap">
      <LogoMark />
      <Text fz={19} fw={650} lh={1} style={{ letterSpacing: '-0.035em' }}>Auction<span className="gradient-text">3</span></Text>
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
