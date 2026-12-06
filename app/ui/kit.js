'use client';

import { Box, Group, Stack, Text, Title } from '@mantine/core';

/** Pulsing green dot for anything live. */
export function LiveDot() { return <span className="live-dot" aria-hidden />; }

const STATES = {
  Open: { className: 'chip chip-live', text: 'Live', dot: true },
  'Not yet open': { className: 'chip chip-gold', text: 'Opening soon' },
  'Closed, awaiting settlement': { className: 'chip chip-violet', text: 'Settling' },
  Sold: { className: 'chip chip-gold', text: 'Sold' },
  Returned: { className: 'chip', text: 'Returned' },
  Cancelled: { className: 'chip', text: 'Withdrawn' },
};

/** A lot's state as a compact chip. Accepts the strings lotState() returns. */
export function StatusChip({ state }) {
  const style = STATES[state] ?? { className: 'chip', text: state };
  return <span className={style.className}>{style.dot && <LiveDot />}{style.text}</span>;
}

/** Eyebrow, title, supporting copy and an optional action, for the top of a section. */
export function SectionHeading({ eyebrow, title, text, action, maw = 620 }) {
  return <Group justify="space-between" align="flex-end" gap="lg" mb={40} wrap="wrap">
    <Stack gap={14} maw={maw}>
      {eyebrow && <Text className="label" c="gold.3">{eyebrow}</Text>}
      <Title order={2}>{title}</Title>
      {text && <Text fz="lg" c="dark.2" lh={1.55}>{text}</Text>}
    </Stack>
    {action}
  </Group>;
}

/** A labelled number, for stat strips. */
export function Stat({ label, value, hint, accent }) {
  return <Box className="card" p="lg">
    <Text className="label">{label}</Text>
    <Text className="mono tabular" fz={30} fw={600} mt={6} c={accent ?? 'dark.0'} lh={1.1}>{value}</Text>
    {hint && <Text fz="xs" c="dark.3" mt={4}>{hint}</Text>}
  </Box>;
}

/** A deterministic gradient avatar for an address. */
export function Identicon({ address = '', size = 22 }) {
  let hash = 0;
  for (const char of address.toLowerCase()) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const a = hash % 360;
  const b = (a + 40 + (hash >> 9) % 120) % 360;
  return <Box w={size} h={size} style={{ borderRadius: '50%', flex: 'none', background: `linear-gradient(135deg, hsl(${a} 70% 60%), hsl(${b} 70% 45%))`, boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.15)' }} />;
}
