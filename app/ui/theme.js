import { createTheme } from '@mantine/core';

// Modern premium dark: cool near-black, warm gold brand, emerald for live states. Rounded, layered surfaces.
export const theme = createTheme({
  primaryColor: 'gold',
  primaryShade: 4,
  autoContrast: true,
  luminanceThreshold: 0.3,
  colors: {
    gold: ['#fbf5e9', '#f3e4c4', '#ead09b', '#e0bc72', '#d7aa55', '#cf9c43', '#b58637', '#90682b', '#6b4d1f', '#473313'],
    dark: ['#f3f1ec', '#c9c7d1', '#9b99a8', '#6c6a78', '#3a3946', '#24242f', '#17171f', '#101017', '#0b0b10', '#060609'],
    sage: ['#e7fbf2', '#c4f3dd', '#93e8c2', '#5fdba5', '#34d399', '#22c27f', '#1aa66b', '#158456', '#0f6241', '#0a422c'],
  },
  fontFamily: 'var(--font-sans), system-ui, sans-serif',
  fontFamilyMonospace: 'var(--font-mono), ui-monospace, SFMono-Regular, Menlo, monospace',
  headings: {
    fontFamily: 'var(--font-display), system-ui, sans-serif',
    fontWeight: '600',
    sizes: {
      h1: { fontSize: 'clamp(2.75rem, 6.4vw, 5.25rem)', lineHeight: '1.02' },
      h2: { fontSize: 'clamp(2rem, 3.8vw, 3.1rem)', lineHeight: '1.08' },
      h3: { fontSize: '1.35rem', lineHeight: '1.25' },
    },
  },
  defaultRadius: 'md',
  radius: { xs: '6px', sm: '8px', md: '10px', lg: '14px', xl: '20px' },
  white: '#f3f1ec',
  black: '#08080c',
  components: {
    Button: { defaultProps: { radius: 'md', fw: 600 } },
    Card: { defaultProps: { radius: 'lg', withBorder: true, padding: 'lg' } },
    Paper: { defaultProps: { radius: 'lg' } },
    Badge: { defaultProps: { radius: 'xl', variant: 'light' } },
    Modal: { defaultProps: { radius: 'lg', overlayProps: { backgroundOpacity: 0.6, blur: 6 } } },
    Menu: { defaultProps: { radius: 'md' } },
    Tooltip: { defaultProps: { radius: 'md' } },
    SegmentedControl: { defaultProps: { radius: 'md' } },
    Notification: { defaultProps: { radius: 'md' } },
    TextInput: { defaultProps: { radius: 'md' } },
    NumberInput: { defaultProps: { radius: 'md' } },
    Select: { defaultProps: { radius: 'md' } },
  },
});
