'use client';

import { Accordion, Anchor, Box, Button, Container, Grid, Group, Image, SimpleGrid, Skeleton, Stack, Text, ThemeIcon, Title } from '@mantine/core';
import {
  IconArrowRight, IconBolt, IconBrain, IconBuildingBank, IconChartPie, IconCode, IconCoins, IconGavel, IconListCheck, IconLock,
  IconPackage, IconPhoto, IconShieldCheck, IconStack2, IconTicket, IconTrendingDown, IconTrendingUp,
} from '@tabler/icons-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { createPublicClient, http, isAddress } from 'viem';
import { sepolia } from 'viem/chains';
import { ASSET_KINDS, describeAsset } from '../lib/assets';
import { auctionAbi, displayLotTitle, isPhysicalLot } from '../lib/auction';
import { AssetArt, assetKindLabel, useAssetMeta } from './ui/asset-view';
import { pieces } from './ui/catalogue';
import { SiteFooter, SiteHeader } from './ui/chrome';
import { LiveDot, SectionHeading, Stat, StatusChip } from './ui/kit';

const formats = [
  { name: 'English', icon: IconTrendingUp, color: 'gold', text: 'Open, rising bids with a reserve and a minimum step. A bid in the last seconds extends the clock, so nobody wins by sniping.' },
  { name: 'Dutch', icon: IconTrendingDown, color: 'teal', text: 'The price starts high and drops every second until it reaches the floor. The first buyer to accept wins at that price.' },
  { name: 'Sealed bid', icon: IconLock, color: 'violet', text: 'Bids go in as hashes, so nobody can see them. After the deadline, everyone reveals and the highest bid wins.' },
  { name: 'Batch', icon: IconStack2, color: 'blue', text: 'Buy and sell orders collect over a set window. Every matched buyer and seller then trades at one shared price.' },
  { name: 'Prediction', icon: IconChartPie, color: 'pink', text: 'Not a sale: a question with two or three outcomes. One free pick per wallet, and the result is posted after the close.' },
];

const kindIcons = { nft: [IconPhoto, 'violet'], physical: [IconPackage, 'gold'], token: [IconCoins, 'teal'], vault: [IconBuildingBank, 'blue'], edition: [IconTicket, 'pink'], contract: [IconCode, 'grape'] };
const standards = { nft: 'ERC-721', physical: 'Receipt', token: 'ERC-20', vault: 'ERC-4626', edition: 'ERC-1155', contract: 'Ownable' };

const locks = [
  { icon: IconBrain, color: 'violet', title: 'Claude proposes', text: 'A LangGraph agent reads the market and asks Claude for its next move.' },
  { icon: IconListCheck, color: 'blue', title: 'Code checks the mandate', text: 'A guard written in code drops any proposal over the cap, in the wrong phase, or past the expiry.' },
  { icon: IconShieldCheck, color: 'gold', title: 'Bloxchain checks the key', text: 'The agent’s key may sign one function, on one whitelisted contract. Anything else reverts.' },
  { icon: IconGavel, color: 'teal', title: 'Auction3 enforces the cap', text: 'The contract refuses any bid from the account above the owner-signed cap or after it expires.' },
];

const faqs = [
  ['Do bids cost ETH?', 'No. Bids are whole-number points, and every bid and settlement sends 0 ETH. You pay only Sepolia gas.'],
  ['What stops an agent from overspending?', 'An agent bids through a Bloxchain account. Its key can sign only placeBid on this auction contract, and the contract rejects any bid above the cap or after the expiry that the owner signed.'],
  ['How do physical items work?', 'The seller mints a receipt onchain that describes the object, its condition and how it will be delivered, then lists the receipt. The winner receives it, and the seller ships the object or arranges pickup. Auction3 does not check authenticity or delivery.'],
  ['Can I sell a smart contract?', 'Yes, if it uses Ownable. You reserve it, transfer ownership to the auction contract, and list it. The winner becomes the owner. Contracts that use two-step ownership leave the winner as pending owner, who then accepts.'],
  ['Can I switch between selling and buying?', 'Yes. Sign out and sign back in with a different role or wallet account. A seller wallet can’t bid on its own lots.'],
];

const auction = process.env.NEXT_PUBLIC_AUCTION_ADDRESS?.trim();
const reader = createPublicClient({ chain: sepolia, transport: http(process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL?.trim() || undefined) });
const proofsUrl = 'https://github.com/shreejaykurhade/Auction3/blob/master/docs/guardrail-proofs.md';

function lotState(lot, now) {
  if (lot.cancelled) return 'Cancelled';
  if (lot.closed) return lot.high ? 'Sold' : 'Returned';
  if (lot.awaitingStart) return 'Not yet open';
  return lot.end <= now ? 'Closed, awaiting settlement' : 'Open';
}

/** The most recent lots on the auction contract; null while loading, [] if none or unreadable. */
function useLatestLots(limit = 12) {
  const [lots, setLots] = useState(null);
  useEffect(() => {
    if (!auction || !isAddress(auction)) { setLots([]); return; }
    (async () => {
      const count = await reader.readContract({ address: auction, abi: auctionAbi, functionName: 'count' });
      const ids = Array.from({ length: Number(count < BigInt(limit) ? count : BigInt(limit)) }, (_, i) => count - BigInt(i));
      setLots(await Promise.all(ids.map(async (id) => ({ id, ...await reader.readContract({ address: auction, abi: auctionAbi, functionName: 'getLot', args: [id] }) }))));
    })().catch(() => setLots([]));
  }, [limit]);
  return lots;
}

function LiveLot({ lot, now, featured = false }) {
  const meta = useAssetMeta(reader, lot.asset);
  const title = displayLotTitle(lot.title);
  const physical = isPhysicalLot(lot.title);
  return <Box className="card card-hover" p={featured ? 14 : 10} h="100%">
    <Box className="zoom"><AssetArt asset={lot.asset} meta={meta} title={title} physical={physical} /></Box>
    <Stack gap={8} px={6} pt={14} pb={6}>
      <Group gap={6}><span className="chip mono">Lot {String(lot.id).padStart(3, '0')}</span><StatusChip state={lotState(lot, now)} /></Group>
      <Text fz={featured ? 22 : 17} fw={600} lh={1.25} lineClamp={2}>{title}</Text>
      <Group justify="space-between" align="flex-end" wrap="nowrap">
        <div><Text className="label">{lot.high ? 'Current bid' : 'Opens at'}</Text><Text className="mono tabular" fz={featured ? 24 : 18} fw={600}>{String(lot.high || lot.reserve)} <Text span fz="xs" c="dark.2">pts</Text></Text></div>
        <Text fz="xs" c="dark.2" ta="right" lineClamp={1} maw="55%">{physical ? 'Physical item' : assetKindLabel(lot.asset, meta, physical)}{physical ? '' : ` · ${describeAsset(lot.asset, meta)}`}</Text>
      </Group>
    </Stack>
  </Box>;
}

export default function Landing() {
  const router = useRouter();
  const [now, setNow] = useState(0n);
  useEffect(() => {
    // Old deep links (/?collection=…&token=…) now open the seller desk.
    if (window.location.search.includes('collection=')) router.replace(`/market${window.location.search}`);
    setNow(BigInt(Math.floor(Date.now() / 1000)));
  }, [router]);
  const lots = useLatestLots();
  const live = (lots ?? []).filter((lot) => lotState(lot, now) === 'Open');
  const featured = live[0] ?? lots?.[0];

  return <>
    <SiteHeader />
    <Box component="main">
      {/* Hero */}
      <Box pos="relative" style={{ overflow: 'hidden' }}>
        <Box className="grid-bg" pos="absolute" inset={0} />
        <Container size="xl" pt={{ base: 48, md: 88 }} pb={{ base: 56, md: 96 }} pos="relative">
          <Grid gutter={{ base: 48, md: 72 }} align="center">
            <Grid.Col span={{ base: 12, md: 7 }} className="fade-up">
              <span className="eyebrow"><LiveDot />Live on Sepolia · agents governed by Bloxchain</span>
              <Title order={1} mt={28}>Auction anything you hold <span className="gradient-text">onchain.</span></Title>
              <Text fz={{ base: 'lg', md: 20 }} c="dark.1" mt={24} maw={560} lh={1.55}>NFTs, tokens, vault shares, editions, even the keys to a smart contract. Bid yourself, or send an AI agent with a limit it can’t go over, because the chain enforces it.</Text>
              <Group gap="md" mt={36}>
                <Button component={Link} href="/market?view=seller" size="lg" rightSection={<IconArrowRight size={18} />}>Start selling</Button>
                <Button component={Link} href="/market" size="lg" variant="default">Browse live lots</Button>
              </Group>
              <Group gap="xl" mt={36}>
                {[[IconShieldCheck, 'Agents capped onchain'], [IconBolt, '0 ETH settlement'], [IconGavel, '5 auction formats']].map(([Icon, text]) => <Group key={text} gap={8}><Icon size={18} color="var(--gold)" /><Text fz="sm" c="dark.1">{text}</Text></Group>)}
              </Group>
            </Grid.Col>
            <Grid.Col span={{ base: 12, md: 5 }}>
              <Box pos="relative" maw={440} mx="auto">
                <Box pos="absolute" inset={-30} style={{ background: 'radial-gradient(closest-side, rgba(215,170,85,.22), transparent)', filter: 'blur(20px)' }} />
                {lots === null ? <Skeleton h={520} radius="lg" /> : featured ? <Anchor component={Link} href="/market" underline="never" c="inherit" display="block" pos="relative"><LiveLot lot={featured} now={now} featured /></Anchor>
                  : <Box className="card" p="xl" pos="relative"><Text c="dark.2">No lots yet. List the first one.</Text></Box>}
                {featured && <Box className="card glass" p="sm" pos="absolute" left={-32} top={48} visibleFrom="sm" style={{ borderRadius: 14 }}>
                  <Group gap={10} wrap="nowrap"><ThemeIcon size={34} radius="md" variant="light" color="violet"><IconShieldCheck size={18} /></ThemeIcon>
                    <div><Text fz="xs" c="dark.2">Agent mandate</Text><Text fz="sm" fw={600}>Cap enforced by contract</Text></div></Group>
                </Box>}
              </Box>
            </Grid.Col>
          </Grid>
        </Container>
      </Box>

      {/* Stats */}
      <Container size="xl" pb={{ base: 56, md: 88 }}>
        <SimpleGrid cols={{ base: 2, md: 4 }} spacing="md">
          <Stat label="Live lots" value={lots === null ? '…' : live.length} hint="On Auction3, Sepolia" accent="sage.4" />
          <Stat label="Asset types" value={ASSET_KINDS.length} hint="NFTs to contract ownership" />
          <Stat label="Auction formats" value={formats.length} hint="All settled onchain" />
          <Stat label="Guardrail proofs" value="9/9" hint="Refusals recorded on Sepolia" accent="gold.3" />
        </SimpleGrid>
      </Container>

      {/* What you can sell */}
      <Container size="xl" py={{ base: 56, md: 88 }} id="assets">
        <SectionHeading eyebrow="On the block" title="Sell anything you hold onchain" text="Paste a contract address and Auction3 reads what it is. It checks you hold it before anything goes into escrow." action={<Button component={Link} href="/market?view=seller" variant="default" rightSection={<IconArrowRight size={16} />}>List something</Button>} />
        <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }} spacing="md">
          {ASSET_KINDS.map(({ id, label, hint }) => {
            const [Icon, color] = kindIcons[id];
            return <Box key={id} className="card card-hover" p="lg">
              <Group justify="space-between" align="flex-start"><ThemeIcon size={44} radius="md" variant="light" color={color}><Icon size={22} stroke={1.6} /></ThemeIcon><span className="chip mono">{standards[id]}</span></Group>
              <Text fz={20} fw={600} mt="md">{label}</Text>
              <Text c="dark.2" fz="sm" mt={6} lh={1.55}>{hint}</Text>
            </Box>;
          })}
        </SimpleGrid>
      </Container>

      {/* Latest lots */}
      {lots?.length > 0 && <Container size="xl" py={{ base: 56, md: 88 }}>
        <SectionHeading eyebrow="Live now" title="Latest lots" action={<Button component={Link} href="/market" variant="default" rightSection={<IconArrowRight size={16} />}>All lots</Button>} />
        <SimpleGrid cols={{ base: 1, xs: 2, md: 4 }} spacing="md">
          {lots.slice(0, 4).map((lot) => <Anchor key={String(lot.id)} component={Link} href="/market" underline="never" c="inherit"><LiveLot lot={lot} now={now} /></Anchor>)}
        </SimpleGrid>
      </Container>}

      {/* Formats */}
      <Container size="xl" py={{ base: 56, md: 88 }} id="formats">
        <SectionHeading eyebrow="Market formats" title="Five ways to run a sale" text="Every format runs onchain. What you sell stays in escrow until the sale ends, then goes to the winner, or back to you if nobody buys." action={<Button component={Link} href="/market?view=formats" variant="default" rightSection={<IconArrowRight size={16} />}>Open a sale</Button>} />
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 5 }} spacing="md">
          {formats.map(({ name, icon: Icon, color, text }) => <Box key={name} className="card card-hover" p="lg">
            <ThemeIcon size={40} radius="md" variant="light" color={color}><Icon size={20} stroke={1.7} /></ThemeIcon>
            <Text fz={19} fw={600} mt="md">{name}</Text>
            <Text c="dark.2" fz="sm" mt={6} lh={1.55}>{text}</Text>
          </Box>)}
        </SimpleGrid>
      </Container>

      {/* Agents */}
      <Container size="xl" py={{ base: 56, md: 96 }} id="agents">
        <Box className="card" p={{ base: 24, md: 56 }} pos="relative" style={{ overflow: 'hidden' }}>
          <Box pos="absolute" top={-160} right={-120} w={480} h={480} style={{ background: 'radial-gradient(closest-side, rgba(157,140,255,.18), transparent)' }} />
          <Grid gutter={{ base: 40, md: 72 }} align="center" pos="relative">
            <Grid.Col span={{ base: 12, md: 5 }}>
              <Text className="label" c="violet.3">Governed agents</Text>
              <Title order={2} mt={14}>Send an agent with a limit it can’t break.</Title>
              <Text fz="lg" c="dark.1" mt={20} lh={1.55}>Your agent bids through a Bloxchain account. You sign a mandate for one lot: the highest bid and when it expires. Even if the model is wrong, four separate checks stand between it and an overspend.</Text>
              <Group gap="md" mt={32}>
                <Button component={Link} href="/market?view=agents" size="md" rightSection={<IconArrowRight size={16} />}>Open the agent desk</Button>
                <Button component="a" href={proofsUrl} target="_blank" size="md" variant="default">See the onchain proofs</Button>
              </Group>
            </Grid.Col>
            <Grid.Col span={{ base: 12, md: 7 }}>
              <Stack gap={0} pos="relative">
                <Box pos="absolute" left={21} top={30} bottom={30} w={2} style={{ background: 'linear-gradient(var(--violet), var(--gold), var(--live))', opacity: 0.5 }} />
                {locks.map(({ icon: Icon, color, title, text }, index) => <Group key={title} gap="lg" wrap="nowrap" align="flex-start" py={12} pos="relative">
                  <ThemeIcon size={44} radius="xl" variant="filled" color={color} style={{ boxShadow: '0 0 0 6px rgba(8,8,12,.9)' }}><Icon size={20} stroke={1.8} /></ThemeIcon>
                  <Box className="card" p="md" style={{ flex: 1 }}>
                    <Group justify="space-between"><Text fw={600}>{title}</Text><Text className="mono" fz="xs" c="dark.3">{String(index + 1).padStart(2, '0')}</Text></Group>
                    <Text c="dark.2" fz="sm" mt={4} lh={1.5}>{text}</Text>
                  </Box>
                </Group>)}
              </Stack>
            </Grid.Col>
          </Grid>
        </Box>
      </Container>

      {/* Collection */}
      <Container size="xl" py={{ base: 56, md: 88 }} id="collection">
        <SectionHeading eyebrow="The Cabinet of Curiosities" title="Ten pieces to list" text="Five fossils and five antiques. Mint all ten to your wallet in one transaction and list any of them." action={<Button component={Link} href="/mint" variant="default" rightSection={<IconArrowRight size={16} />}>Mint the Cabinet</Button>} />
        <SimpleGrid cols={{ base: 2, sm: 3, lg: 5 }} spacing="md">
          {pieces.map((piece) => <Box key={piece.id} className="card card-hover" p={8}>
            <Box className="zoom"><Image src={piece.image} alt={piece.title} className="lot-image" /></Box>
            <Box px={6} pt={10} pb={4}><Text fz="sm" fw={600} lineClamp={1}>{piece.title}</Text><Text fz="xs" c="dark.2">{piece.era}</Text></Box>
          </Box>)}
        </SimpleGrid>
      </Container>

      {/* FAQ */}
      <Container size="xl" py={{ base: 56, md: 88 }} id="faq">
        <Grid gutter={48}>
          <Grid.Col span={{ base: 12, md: 4 }}><Text className="label" c="gold.3">FAQ</Text><Title order={2} mt={14}>Before you bid</Title></Grid.Col>
          <Grid.Col span={{ base: 12, md: 8 }}>
            <Accordion variant="separated" radius="lg" chevronPosition="right" styles={{ item: { background: 'rgba(255,255,255,.025)', border: '1px solid var(--line)' } }}>
              {faqs.map(([question, answer]) => <Accordion.Item key={question} value={question}><Accordion.Control><Text fw={500}>{question}</Text></Accordion.Control><Accordion.Panel><Text c="dark.1" maw={640} lh={1.6}>{answer}</Text></Accordion.Panel></Accordion.Item>)}
            </Accordion>
          </Grid.Col>
        </Grid>
      </Container>

      {/* Closing call to action */}
      <Container size="xl" py={{ base: 56, md: 96 }}>
        <Box className="card glow-gold" p={{ base: 32, md: 72 }} pos="relative" style={{ overflow: 'hidden', textAlign: 'center' }}>
          <Box className="grid-bg" pos="absolute" inset={0} />
          <Stack align="center" gap={24} pos="relative">
            <span className="eyebrow"><LiveDot />{lots === null ? 'Loading lots' : `${live.length} lots live now`}</span>
            <Title order={2} maw={720}>The sale is open.</Title>
            <Text c="dark.1" maw={520}>Bid yourself, or hand a lot to an agent that can only ever bid within your mandate.</Text>
            <Group gap="md"><Button component={Link} href="/market" size="lg" rightSection={<IconArrowRight size={18} />}>View the sale</Button><Button component={Link} href="/market?view=agents" size="lg" variant="default">Set up an agent</Button></Group>
          </Stack>
        </Box>
      </Container>
    </Box>
    <SiteFooter />
  </>;
}
