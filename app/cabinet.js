'use client';

import { Anchor, Box, Group, Image, SimpleGrid, Stack, Text, Title, UnstyledButton } from '@mantine/core';
import Link from 'next/link';
import { useState } from 'react';
import { categories, pieces } from './ui/catalogue';

export { pieceArtwork } from './ui/catalogue';

export default function Cabinet({ showMintLink = true }) {
  const [filter, setFilter] = useState('All');
  return <section id="cabinet" aria-labelledby="cabinet-title">
    <Group justify="space-between" align="flex-end" mb={40} gap="md">
      <div><Title order={2} id="cabinet-title">The catalogue</Title><Text c="dark.1" mt="sm">Bikes, cameras, hardware, software and the odd fossil: the kind of things people actually sell.</Text></div>
      <Group gap="xl">
        {categories.map((value) => <UnstyledButton key={value} onClick={() => setFilter(value)} fz="sm" c={filter === value ? 'gold.3' : 'dark.2'} aria-pressed={filter === value}>{value}</UnstyledButton>)}
        {showMintLink && <Anchor component={Link} href="/mint" className="link-quiet" fz="sm">Mint the sample tokens</Anchor>}
      </Group>
    </Group>
    <SimpleGrid cols={{ base: 2, sm: 3, lg: 5 }} spacing={{ base: 20, md: 28 }} verticalSpacing={40}>
      {pieces.filter((piece) => filter === 'All' || piece.category === filter).map((piece) => <Stack key={piece.id} gap={12}>
        <Box className="zoom" bg="#1a1917"><Image src={piece.image} alt={piece.title} className="lot-image" loading="lazy" /></Box>
        <div><Text fz="xs" c="dark.2">{piece.category}</Text><Text className="serif" fz={18} lh={1.25}>{piece.title}</Text><Text fz="sm" c="dark.2">{piece.detail}</Text>
          <Anchor href={piece.source} target="_blank" className="link-quiet" fz={11} c="dark.3">{piece.credit}</Anchor></div>
      </Stack>)}
    </SimpleGrid>
  </section>;
}
