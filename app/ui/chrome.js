'use client';

import { Anchor, Box, Burger, Container, Divider, Drawer, Group, SimpleGrid, Stack, Text, UnstyledButton } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import Image from 'next/image';
import Link from 'next/link';
import { SessionButton } from './session';

/** The Auction3 mark: a gavel inside a ring of bid arrows. Transparent PNG in public/; the favicons live in app/. */
export function LogoMark({ size = 34 }) {
  return <Image src="/logo.png" alt="" width={size} height={size} priority style={{ display: 'block', flex: 'none' }} />;
}

export function Logo() {
  return <Anchor component={Link} href="/" underline="never" c="dark.0" aria-label="Auction3 home">
    <Group gap={10} wrap="nowrap">
      <LogoMark />
      <Text className="serif" fz={24} lh={1} style={{ letterSpacing: '-0.02em' }}>Auction<span style={{ color: 'var(--gold)' }}>3</span></Text>
    </Group>
  </Anchor>;
}

const sections = [['/market', 'Auctions'], ['/market?view=formats', 'Formats'], ['/#agents', 'Agents'], ['/#collection', 'Collection'], ['/mint', 'Mint']];

function NavLink({ href, label, onClick }) {
  return <UnstyledButton component={Link} href={href} onClick={onClick} fz={14} c="dark.1" style={{ transition: 'color .2s' }} onMouseEnter={(e) => { e.currentTarget.style.color = 'var(--ivory)'; }} onMouseLeave={(e) => { e.currentTarget.style.color = ''; }}>{label}</UnstyledButton>;
}

export function SiteHeader({ links = sections }) {
  const [opened, { toggle, close }] = useDisclosure(false);
  return <Box component="header" pos="sticky" top={0} style={{ zIndex: 100, backdropFilter: 'blur(12px)', background: 'rgba(15,14,13,.85)', borderBottom: '1px solid var(--line)' }}>
    <Container size="xl" h={72}>
      <Group h="100%" justify="space-between" wrap="nowrap">
        <Logo />
        <Group gap={36} visibleFrom="md">{links.map(([href, label]) => <NavLink key={href} href={href} label={label} />)}</Group>
        <Group gap="sm" wrap="nowrap"><SessionButton /><Burger opened={opened} onClick={toggle} hiddenFrom="md" size="sm" color="var(--ivory)" aria-label="Open navigation" /></Group>
      </Group>
    </Container>
    <Drawer opened={opened} onClose={close} title={<Logo />} hiddenFrom="md" position="right" size="xs">
      <Stack gap="lg" mt="md">{links.map(([href, label]) => <NavLink key={href} href={href} label={label} onClick={close} />)}</Stack>
    </Drawer>
  </Box>;
}

export function SiteFooter() {
  const columns = [
    ['Buy and sell', [['/market', 'Auction floor'], ['/market?view=seller', 'Sell an item'], ['/market?view=formats', 'Market formats'], ['/market?view=agents', 'Agent desk']]],
    ['Collection', [['/mint', 'Mint the sample tokens'], ['/#collection', 'Browse the catalogue']]],
    ['Build', [['/deploy', 'Deploy contracts'], ['https://github.com/shreejaykurhade/Auction3', 'Source code'], ['https://bloxchain.app', 'Bloxchain']]],
  ];
  return <Box component="footer" style={{ borderTop: '1px solid var(--line)' }} pt={72} pb={40}>
    <Container size="xl">
      <SimpleGrid cols={{ base: 1, sm: 2, md: 4 }} spacing={48}>
        <Stack gap="md"><Logo /><Text c="dark.2" fz="sm" maw={260}>Onchain auctions for NFTs, tokens, vault shares, contracts and physical items.</Text></Stack>
        {columns.map(([title, items]) => <Stack key={title} gap={10}><Text fz="sm" c="dark.0">{title}</Text>
          {items.map(([href, label]) => <Anchor key={href} href={href} c="dark.2" fz="sm" target={href.startsWith('http') ? '_blank' : undefined}>{label}</Anchor>)}</Stack>)}
      </SimpleGrid>
      <Divider my={40} color="var(--line)" />
      <Text fz="xs" c="dark.3" maw={760}>Testnet software. Bids are points and settle with 0 ETH. Catalogue images are illustrations. Physical lots are delivered by their sellers; Auction3 does not check authenticity or delivery.</Text>
    </Container>
  </Box>;
}
