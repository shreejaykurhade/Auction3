'use client';

import { Accordion, Anchor, Box, Button, Container, Grid, Group, Image, SimpleGrid, Stack, Table, Text, Title } from '@mantine/core';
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

const formats = [
  { name: 'English', text: 'Open, rising bids with a reserve and a minimum step. A bid in the last seconds extends the clock, so nobody wins by sniping.' },
  { name: 'Dutch', text: 'The price starts high and drops every second until it reaches the floor. The first buyer to accept wins at that price.' },
  { name: 'Sealed bid', text: 'Bids go in as hashes, so nobody can see them. After the deadline, everyone reveals and the highest bid wins.' },
  { name: 'Batch', text: 'Buy and sell orders collect over a set window. Every matched buyer and seller then trades at one shared price.' },
  { name: 'Prediction', text: 'Not a sale: a question with two or three outcomes. One free pick per wallet, and the result is posted after the close.' },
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
const standards = { nft: 'ERC-721', physical: 'Receipt', token: 'ERC-20', vault: 'ERC-4626', edition: 'ERC-1155', contract: 'Ownable' };

/** The most recent lots on the auction contract; empty if none or if the contract can't be read. */
function useLatestLots(limit = 4) {
  const [lots, setLots] = useState([]);
  useEffect(() => {
    if (!auction || !isAddress(auction)) return;
    (async () => {
      const count = await reader.readContract({ address: auction, abi: auctionAbi, functionName: 'count' });
      const ids = Array.from({ length: Number(count < BigInt(limit) ? count : BigInt(limit)) }, (_, i) => count - BigInt(i));
      setLots(await Promise.all(ids.map(async (id) => ({ id, ...await reader.readContract({ address: auction, abi: auctionAbi, functionName: 'getLot', args: [id] }) }))));
    })().catch(() => setLots([]));
  }, [limit]);
  return lots;
}

function LiveLot({ lot }) {
  const meta = useAssetMeta(reader, lot.asset);
  const title = displayLotTitle(lot.title);
  const physical = isPhysicalLot(lot.title);
  return <Stack gap={14}>
    <AssetArt asset={lot.asset} meta={meta} title={title} physical={physical} />
    <div>
      <Text className="label">Lot {String(lot.id).padStart(3, '0')} · {assetKindLabel(lot.asset, meta, physical)}</Text>
      <Text className="serif" fz={20} lh={1.25} mt={4} lineClamp={2}>{title}</Text>
      <Text fz="sm" c="dark.2" mt={2}>{lot.closed ? (lot.high ? `Sold at ${lot.high} pts` : 'Closed') : lot.high ? `Bidding at ${lot.high} pts` : `Opens at ${lot.reserve} pts`}{physical ? '' : ` · ${describeAsset(lot.asset, meta)}`}</Text>
    </div>
  </Stack>;
}

function LotTile({ piece, caption }) {
  return <Stack gap={14}>
    <Box className="zoom" bg="#1a1917"><Image src={piece.image} alt={piece.title} className="lot-image" loading="lazy" /></Box>
    <div>
      <Text className="label">{piece.category}</Text>
      <Text className="serif" fz={20} lh={1.25} mt={4}>{piece.title}</Text>
      <Text fz="sm" c="dark.2" mt={2}>{caption ?? piece.detail}</Text>
      <Anchor href={piece.source} target="_blank" className="link-quiet" fz={11} c="dark.3">{piece.credit}</Anchor>
    </div>
  </Stack>;
}

export default function Landing() {
  const router = useRouter();
  useEffect(() => {
    // Old deep links (/?collection=…&token=…) now open the seller desk.
    if (window.location.search.includes('collection=')) router.replace(`/market${window.location.search}`);
  }, [router]);
  const latest = useLatestLots();

  return <>
    <SiteHeader />
    <Box component="main">
      <Container size="xl" pt={{ base: 48, md: 96 }} pb={{ base: 64, md: 120 }}>
        <Grid gutter={{ base: 48, md: 96 }} align="end">
          <Grid.Col span={{ base: 12, md: 7 }}>
            <Title order={1} style={{ letterSpacing: '-0.035em' }}>Auction anything you hold onchain.</Title>
            <Text fz={{ base: 'lg', md: 22 }} c="dark.1" mt={32} maw={580} lh={1.5}>NFTs, tokens, vault shares, editions, even the keys to a smart contract. Physical items sell with an onchain receipt. Bid yourself, or send an agent with a limit it can’t go over.</Text>
            <Group gap="xl" mt={44}>
              <Button component={Link} href="/market?view=seller" size="lg" px={32}>Sell something</Button>
              <Anchor component={Link} href="/market" className="link-quiet" fz="md">Browse lots</Anchor>
            </Group>
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 5 }}>
            <Text fz="sm" c="dark.2" mb="xs">On the block</Text>
            <Stack gap={0}>{ASSET_KINDS.map(({ id, label }, i) => <Group key={id} justify="space-between" py={14} className="rule block-row" style={{ '--i': i }}><Text className="serif block-name" fz={{ base: 22, md: 26 }}>{label}</Text><Text ff="monospace" fz="xs" c="dark.2" className="block-std">{standards[id]}</Text></Group>)}</Stack>
            <Text fz="xs" c="dark.3" mt="md">Sepolia testnet. Bids are points and every sale settles with 0 ETH.</Text>
          </Grid.Col>
        </Grid>
      </Container>

      {latest.length > 0 && <Box className="rule">
        <Container size="xl" py={{ base: 64, md: 104 }}>
          <Group justify="space-between" align="flex-end" mb={48}>
            <Title order={2} maw={560}>Latest lots</Title>
            <Anchor component={Link} href="/market" className="link-quiet">All lots</Anchor>
          </Group>
          <SimpleGrid cols={{ base: 2, md: 4 }} spacing={{ base: 20, md: 32 }} verticalSpacing={48}>
            {latest.map((lot) => <Anchor key={String(lot.id)} component={Link} href="/market" underline="never" c="inherit"><LiveLot lot={lot} /></Anchor>)}
          </SimpleGrid>
        </Container>
      </Box>}

      <Box className="rule" id="formats">
        <Container size="xl" py={{ base: 64, md: 104 }}>
          <Grid gutter={48} mb={40}>
            <Grid.Col span={{ base: 12, md: 5 }}><Title order={2}>Four ways to sell</Title></Grid.Col>
            <Grid.Col span={{ base: 12, md: 7 }}><Text fz="lg" c="dark.1" maw={560}>Every format runs onchain. What you sell stays in escrow until the sale ends, then goes to the winner, or back to you if nobody buys.</Text></Grid.Col>
          </Grid>
          {formats.map(({ name, text }) => <Grid key={name} gutter={32} py={32} align="center" className="rule">
            <Grid.Col span={{ base: 12, sm: 4 }}><Text className="serif" fz={{ base: 30, md: 40 }} lh={1}>{name}</Text></Grid.Col>
            <Grid.Col span={{ base: 12, sm: 8 }}><Text c="dark.1" maw={560}>{text}</Text></Grid.Col>
          </Grid>)}
          <Box className="rule" pt={32}><Anchor component={Link} href="/market?view=formats" className="link-quiet">Open a sale</Anchor></Box>
        </Container>
      </Box>

      <Box className="rule" id="agents" bg="var(--paper-deep)">
        <Container size="xl" py={{ base: 64, md: 120 }}>
          <Grid gutter={{ base: 48, md: 96 }} align="center">
            <Grid.Col span={{ base: 12, md: 6 }}>
              <Title order={2}>Send an agent with a limit it can’t break.</Title>
              <Stack gap="lg" mt={32} maw={520}>
                <Text fz="lg" c="dark.1">Agents bid through a Bloxchain account. As the owner, you sign a mandate for one lot that sets the highest bid and when it expires. The agent can sign one kind of transaction, a bid on that auction contract, and nothing else.</Text>
                <Text c="dark.2">A LangGraph agent decides when to bid, and Claude can help it choose. Every decision then passes through a check written in code. If the model is wrong or a listing tries to trick it, the account and the contract still refuse any bid over the cap.</Text>
              </Stack>
              <Group gap="xl" mt={40}><Button component={Link} href="/market?view=agents" size="md">Open the agent desk</Button><Anchor href="https://bloxchain.app" target="_blank" className="link-quiet">About Bloxchain</Anchor></Group>
            </Grid.Col>
            <Grid.Col span={{ base: 12, md: 6 }}>
              <Box p={{ base: 24, md: 40 }} bg="#efe9dc" c="#141312" style={{ boxShadow: '0 40px 80px -40px rgba(0,0,0,.8)' }}>
                <Group justify="space-between" align="flex-start"><Text className="serif" fz={28} lh={1}>Mandate</Text><Text ff="monospace" fz="xs" c="#6b655b">No. 0428</Text></Group>
                <Text fz="sm" c="#6b655b" mt={6}>For lot 0428, Steel Road Bike, 56 cm</Text>
                <Table mt={24} fz="sm" verticalSpacing={10} styles={{ td: { borderColor: '#d8d0bf' } }}><Table.Tbody>
                  {[['Highest bid', '25 points'], ['Expires', '10 Dec 2026, 18:00 UTC'], ['May call', 'placeBid on Auction3'], ['Paid in', '0 Sepolia ETH via x402, gas only'], ['Signed by', 'Account owner']].map(([key, value]) => <Table.Tr key={key}><Table.Td c="#6b655b" pl={0}>{key}</Table.Td><Table.Td ta="right" pr={0} ff={key === 'May call' ? 'monospace' : undefined}>{value}</Table.Td></Table.Tr>)}
                </Table.Tbody></Table>
                <Text fz="xs" c="#6b655b" mt={20}>The auction contract stores this mandate. A bid of 26 points from the agent is rejected.</Text>
              </Box>
            </Grid.Col>
          </Grid>
        </Container>
      </Box>

      <Box className="rule" id="assets">
        <Container size="xl" py={{ base: 64, md: 104 }}>
          <Grid gutter={48} mb={40}>
            <Grid.Col span={{ base: 12, md: 5 }}><Title order={2}>What you can sell</Title></Grid.Col>
            <Grid.Col span={{ base: 12, md: 7 }}><Text fz="lg" c="dark.1" maw={560}>Paste a contract address and Auction3 reads what it is. It checks that you hold it before anything goes into escrow.</Text></Grid.Col>
          </Grid>
          <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }} spacing={0}>
            {ASSET_KINDS.map(({ id, label, hint }) => <Stack key={id} gap={8} py={28} pr={32} className="rule"><Text className="serif" fz={26}>{label}</Text><Text c="dark.1" fz="sm" maw={360}>{hint}</Text></Stack>)}
          </SimpleGrid>
          <Box className="rule" pt={32}><Anchor component={Link} href="/market?view=seller" className="link-quiet">List something</Anchor></Box>
        </Container>
      </Box>

      <Box className="rule" id="collection">
        <Container size="xl" py={{ base: 64, md: 104 }}>
          <Grid gutter={48} mb={48} align="flex-end">
            <Grid.Col span={{ base: 12, md: 7 }}><Title order={2}>The catalogue</Title><Text fz="lg" c="dark.1" mt="md" maw={560}>Ten everyday lots: a road bike, a film camera, a laptop, a Raspberry Pi, trading-bot source code, an agent README pack and more. Physical items sell as an onchain receipt; software sells as a license token. </Text></Grid.Col>
            <Grid.Col span={{ base: 12, md: 5 }}><Group justify="flex-end"><Button component={Link} href="/mint" variant="outline">Mint the sample tokens</Button></Group></Grid.Col>
          </Grid>
          <SimpleGrid cols={{ base: 2, sm: 3, lg: 5 }} spacing={{ base: 20, md: 28 }} verticalSpacing={44}>
            {pieces.map((piece) => <LotTile key={piece.id} piece={piece} />)}
          </SimpleGrid>
        </Container>
      </Box>

      <Box className="rule" id="faq">
        <Container size="xl" py={{ base: 64, md: 104 }}>
          <Grid gutter={48}>
            <Grid.Col span={{ base: 12, md: 5 }}><Title order={2}>Before you bid</Title></Grid.Col>
            <Grid.Col span={{ base: 12, md: 7 }}>
              <Accordion variant="default" chevronPosition="right" styles={{ item: { borderColor: 'var(--line)' }, control: { paddingLeft: 0 }, content: { paddingLeft: 0 } }}>
                {faqs.map(([question, answer]) => <Accordion.Item key={question} value={question}><Accordion.Control><Text fz="lg">{question}</Text></Accordion.Control><Accordion.Panel><Text c="dark.1" maw={600}>{answer}</Text></Accordion.Panel></Accordion.Item>)}
              </Accordion>
            </Grid.Col>
          </Grid>
        </Container>
      </Box>

      <Box className="rule">
        <Container size="xl" py={{ base: 80, md: 140 }}>
          <Stack align="center" ta="center" gap={36}>
            <Title order={2} maw={760}>The sale is open.</Title>
            <Group gap="xl"><Button component={Link} href="/market" size="lg" px={32}>View the sale</Button><Anchor component={Link} href="/mint" className="link-quiet">Mint the sample tokens</Anchor></Group>
          </Stack>
        </Container>
      </Box>
    </Box>
    <SiteFooter />
  </>;
}
