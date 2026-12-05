'use client';

import { Accordion, Anchor, Box, Button, Container, Grid, Group, Image, SimpleGrid, Stack, Table, Text, Title } from '@mantine/core';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { pieces } from './ui/catalogue';
import { SiteFooter, SiteHeader } from './ui/chrome';

const formats = [
  { name: 'English', piece: 1, text: 'Open, rising bids with a reserve and a minimum step. A bid in the last seconds extends the clock, so nobody wins by sniping.' },
  { name: 'Dutch', piece: 8, text: 'The price starts high and drops every second until it reaches the floor. The first buyer to accept wins at that price.' },
  { name: 'Sealed bid', piece: 7, text: 'Bids go in as hashes, so nobody can see them. After the deadline, everyone reveals and the highest bid wins.' },
  { name: 'Batch', piece: 10, text: 'Buy and sell orders collect over a set window. Every matched buyer and seller then trades at one shared price.' },
];

const faqs = [
  ['Do bids cost ETH?', 'No. Bids are whole-number points, and every bid and settlement sends 0 ETH. You pay only Sepolia gas.'],
  ['What stops an agent from overspending?', 'An agent bids through a Bloxchain account. Its key can sign only placeBid on this auction contract, and the contract rejects any bid above the cap or after the expiry that the owner signed.'],
  ['How do physical items work?', 'The seller lists an ERC-721 receipt that describes the object and how it will be delivered. The receipt settles to the winner, and the seller ships the object or arranges pickup. Auction3 does not check authenticity or delivery.'],
  ['Can I switch between selling and buying?', 'Yes. Sign out and sign back in with a different role or wallet account. A seller wallet can’t bid on its own lots.'],
];

function LotTile({ piece, caption }) {
  return <Stack gap={14}>
    <Box className="zoom" bg="#1a1917"><Image src={piece.image} alt={piece.title} className="lot-image" /></Box>
    <div>
      <Text className="label">Lot {String(piece.id).padStart(3, '0')}</Text>
      <Text className="serif" fz={20} lh={1.25} mt={4}>{piece.title}</Text>
      <Text fz="sm" c="dark.2" mt={2}>{caption ?? piece.era}</Text>
    </div>
  </Stack>;
}

export default function Landing() {
  const router = useRouter();
  useEffect(() => {
    // Old deep links (/?collection=…&token=…) now open the seller desk.
    if (window.location.search.includes('collection=')) router.replace(`/market${window.location.search}`);
  }, [router]);
  const hero = pieces[7];

  return <>
    <SiteHeader />
    <Box component="main">
      <Container size="xl" pt={{ base: 48, md: 88 }} pb={{ base: 64, md: 120 }}>
        <Grid gutter={{ base: 40, md: 80 }} align="end">
          <Grid.Col span={{ base: 12, md: 7 }}>
            <Title order={1} style={{ letterSpacing: '-0.035em' }}>Fossils, brass and code, sold to the highest bidder.</Title>
            <Text fz={{ base: 'lg', md: 22 }} c="dark.1" mt={32} maw={560} lh={1.5}>Auction3 is an auction house on Sepolia for antiques and digital collectibles. Bid yourself, or let an agent bid for you within a limit it can’t go over.</Text>
            <Group gap="xl" mt={44}>
              <Button component={Link} href="/market" size="lg" px={32}>View the sale</Button>
              <Anchor component={Link} href="/market?view=seller" className="link-quiet" fz="md">Sell an item</Anchor>
            </Group>
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 5 }}>
            <Box className="zoom" bg="#1a1917"><Image src={hero.image} alt={hero.title} className="lot-image" /></Box>
            <Group justify="space-between" mt={14}><Text fz="sm" c="dark.1">{hero.title}</Text><Text fz="sm" c="dark.2">{hero.era}</Text></Group>
          </Grid.Col>
        </Grid>
      </Container>

      <Box className="rule">
        <Container size="xl" py={{ base: 64, md: 104 }}>
          <Group justify="space-between" align="flex-end" mb={48}>
            <Title order={2} maw={560}>In the room this week</Title>
            <Anchor component={Link} href="/market" className="link-quiet">All lots</Anchor>
          </Group>
          <SimpleGrid cols={{ base: 2, md: 4 }} spacing={{ base: 20, md: 32 }} verticalSpacing={48}>
            {[pieces[0], pieces[6], pieces[2], pieces[5]].map((piece) => <Anchor key={piece.id} component={Link} href="/market" underline="never" c="inherit"><LotTile piece={piece} /></Anchor>)}
          </SimpleGrid>
        </Container>
      </Box>

      <Box className="rule" id="formats">
        <Container size="xl" py={{ base: 64, md: 104 }}>
          <Grid gutter={48} mb={40}>
            <Grid.Col span={{ base: 12, md: 5 }}><Title order={2}>Four ways to sell</Title></Grid.Col>
            <Grid.Col span={{ base: 12, md: 7 }}><Text fz="lg" c="dark.1" maw={560}>Each format has its own contract on Sepolia. Items are held in escrow until the sale ends. You can try every format with sample lots before listing anything.</Text></Grid.Col>
          </Grid>
          {formats.map(({ name, piece, text }) => <Grid key={name} gutter={32} py={32} align="center" className="rule">
            <Grid.Col span={{ base: 12, sm: 4 }}><Text className="serif" fz={{ base: 30, md: 40 }} lh={1}>{name}</Text></Grid.Col>
            <Grid.Col span={{ base: 9, sm: 6 }}><Text c="dark.1" maw={520}>{text}</Text></Grid.Col>
            <Grid.Col span={{ base: 3, sm: 2 }}><Box className="zoom" bg="#1a1917" ml="auto" maw={120}><Image src={pieces[piece - 1].image} alt="" className="lot-image" /></Box></Grid.Col>
          </Grid>)}
          <Box className="rule" pt={32}><Anchor component={Link} href="/market?view=formats" className="link-quiet">Try the formats</Anchor></Box>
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
                <Text fz="sm" c="#6b655b" mt={6}>For lot 0428, Celestial Brass Astrolabe</Text>
                <Table mt={24} fz="sm" verticalSpacing={10} styles={{ td: { borderColor: '#d8d0bf' } }}><Table.Tbody>
                  {[['Highest bid', '25 points'], ['Expires', '6 Dec 2026, 18:00 UTC'], ['May call', 'placeBid on Auction3'], ['Paid in', '0 ETH'], ['Signed by', 'Account owner']].map(([key, value]) => <Table.Tr key={key}><Table.Td c="#6b655b" pl={0}>{key}</Table.Td><Table.Td ta="right" pr={0} ff={key === 'May call' ? 'monospace' : undefined}>{value}</Table.Td></Table.Tr>)}
                </Table.Tbody></Table>
                <Text fz="xs" c="#6b655b" mt={20}>The auction contract stores this mandate. A bid of 26 points from the agent is rejected.</Text>
              </Box>
            </Grid.Col>
          </Grid>
        </Container>
      </Box>

      <Box className="rule" id="physical">
        <Container size="xl" py={{ base: 64, md: 104 }}>
          <Title order={2} maw={640} mb={48}>Physical objects and digital originals in one catalogue.</Title>
          <SimpleGrid cols={{ base: 1, md: 2 }} spacing={{ base: 48, md: 32 }}>
            <Stack gap="md"><Box className="zoom" bg="#1a1917"><Image src={pieces[6].image} alt={pieces[6].title} className="lot-image" /></Box>
              <Text className="serif" fz={26}>Physical items</Text><Text c="dark.1" maw={480}>An ERC-721 receipt stands in for the object and states its condition and how it will be delivered. The receipt is held in escrow and goes to the winner. The seller then ships the object or arranges pickup.</Text></Stack>
            <Stack gap="md"><Box className="zoom" bg="#1a1917"><Image src={pieces[2].image} alt={pieces[2].title} className="lot-image" /></Box>
              <Text className="serif" fz={26}>Digital collectibles</Text><Text c="dark.1" maw={480}>You can list any Sepolia ERC-721 you own. Ownership is checked before the token goes into escrow, and the token goes to the winner automatically when the sale ends.</Text></Stack>
          </SimpleGrid>
        </Container>
      </Box>

      <Box className="rule" id="collection">
        <Container size="xl" py={{ base: 64, md: 104 }}>
          <Grid gutter={48} mb={48} align="flex-end">
            <Grid.Col span={{ base: 12, md: 7 }}><Title order={2}>The Cabinet of Curiosities</Title><Text fz="lg" c="dark.1" mt="md" maw={560}>Ten pieces, five fossils and five antiques. You can mint all ten to your wallet in one transaction and list any of them.</Text></Grid.Col>
            <Grid.Col span={{ base: 12, md: 5 }}><Group justify="flex-end"><Button component={Link} href="/mint" variant="outline">Mint the Cabinet</Button></Group></Grid.Col>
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
            <Group gap="xl"><Button component={Link} href="/market" size="lg" px={32}>View the sale</Button><Anchor component={Link} href="/mint" className="link-quiet">Mint the Cabinet</Anchor></Group>
          </Stack>
        </Container>
      </Box>
    </Box>
    <SiteFooter />
  </>;
}
