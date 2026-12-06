'use client';

import { Anchor, Box, Group, Image, SegmentedControl, SimpleGrid, Text, Title } from '@mantine/core';
import Link from 'next/link';
import { useState } from 'react';
import { pieces } from './ui/catalogue';

export { pieceArtwork } from './ui/catalogue';

export default function Cabinet({ showMintLink = true }) {
  const [filter, setFilter] = useState('All');
  return <section id="cabinet" aria-labelledby="cabinet-title">
    <Group justify="space-between" align="flex-end" mb={32} gap="md">
      <div><Text className="label" c="gold.3">The collection</Text><Title order={2} id="cabinet-title" mt={12}>The Cabinet of Curiosities</Title><Text c="dark.2" mt="sm">Five fossils and five antiques. Mint all ten to list them here.</Text></div>
      <Group gap="md">
        <SegmentedControl value={filter} onChange={setFilter} radius="xl" data={['All', 'Fossils', 'Antiques']} styles={{ root: { background: 'rgba(255,255,255,.03)', border: '1px solid var(--line)' } }} />
        {showMintLink && <Anchor component={Link} href="/mint" className="link-quiet" fz="sm">Mint the Cabinet</Anchor>}
      </Group>
    </Group>
    <SimpleGrid cols={{ base: 2, sm: 3, lg: 5 }} spacing="md">
      {pieces.filter((piece) => filter === 'All' || piece.category === filter).map((piece) => <Box key={piece.id} className="card card-hover" p={8}>
        <Box className="zoom"><Image src={piece.image} alt={piece.title} className="lot-image" /></Box>
        <Box px={6} pt={10} pb={4}><Group justify="space-between" gap={6} wrap="nowrap"><Text fz="sm" fw={600} lineClamp={1}>{piece.title}</Text><Text className="mono" fz={11} c="dark.3">#{piece.id}</Text></Group><Text fz="xs" c="dark.2">{piece.era}</Text></Box>
      </Box>)}
    </SimpleGrid>
  </section>;
}
