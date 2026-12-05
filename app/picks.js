'use client';

import { Group, SimpleGrid, Stack, Text, UnstyledButton } from '@mantine/core';
import { useState } from 'react';

const markets = [
  { id: 'football', category: 'Football', title: 'Who wins the next Real Madrid v Barcelona match?', options: ['Real Madrid', 'Barcelona', 'Draw'] },
  { id: 'politics', category: 'US politics', title: 'Will Donald Trump win the next US presidential election?', options: ['Yes', 'No'] },
];

export default function Picks() {
  const [picks, setPicks] = useState({});
  return <section aria-labelledby="picks-title">
    <Text className="serif" fz={34} id="picks-title">Outside the room</Text>
    <Text c="dark.2" mb="xl">Two practice questions. Your picks stay on this page.</Text>
    <SimpleGrid cols={{ base: 1, md: 2 }} spacing={48}>
      {markets.map(({ id, category, title, options }) => <Stack key={id} gap="md" pt="lg" className="rule">
        <Text fz="sm" c="dark.2">{category}</Text><Text className="serif" fz={24} lh={1.2}>{title}</Text>
        <Stack gap={0}>{options.map((option) => <UnstyledButton key={option} onClick={() => setPicks({ ...picks, [id]: option })} py="sm" className="rule" aria-pressed={picks[id] === option}><Group justify="space-between"><Text c={picks[id] === option ? 'gold.3' : undefined}>{option}</Text>{picks[id] === option && <Text fz="sm" c="gold.3">Your pick</Text>}</Group></UnstyledButton>)}</Stack>
      </Stack>)}
    </SimpleGrid>
  </section>;
}
