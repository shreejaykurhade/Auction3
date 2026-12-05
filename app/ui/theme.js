import { createTheme } from '@mantine/core';

// Evening sale: near-black, ivory type, one muted gold. Sharp corners, hairlines, large serif display.
export const theme = createTheme({
  primaryColor: 'gold',
  primaryShade: 5,
  autoContrast: true,
  luminanceThreshold: 0.4,
  colors: {
    gold: ['#f7f1e3', '#ece0c2', '#dfcb9c', '#d2b77a', '#c8a862', '#c19d52', '#ab8941', '#8f7234', '#735b28', '#58451c'],
    dark: ['#efe9dc', '#cfc8b8', '#9f998c', '#77726a', '#4a4743', '#2c2a28', '#1f1e1c', '#161514', '#100f0e', '#0a0a09'],
    sage: ['#e9f2ec', '#d2e5d9', '#a9cdb6', '#7fb592', '#5ea277', '#4a9667', '#3f8e5e', '#317b4e', '#286d44', '#1a5f37'],
  },
  fontFamily: 'var(--font-inter), system-ui, sans-serif',
  fontFamilyMonospace: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  headings: { fontFamily: 'var(--font-fraunces), Georgia, serif', fontWeight: '400', sizes: { h1: { fontSize: 'clamp(3rem, 7.5vw, 6.5rem)', lineHeight: '0.98' }, h2: { fontSize: 'clamp(2.2rem, 4.5vw, 3.6rem)', lineHeight: '1.04' }, h3: { fontSize: '1.4rem', lineHeight: '1.2' } } },
  defaultRadius: 2,
  white: '#efe9dc',
  black: '#0a0a09',
  components: {
    Button: { defaultProps: { radius: 2, fw: 500 } },
    Card: { defaultProps: { radius: 2, withBorder: true, padding: 'lg' } },
    Paper: { defaultProps: { radius: 2 } },
    Badge: { defaultProps: { radius: 2, variant: 'outline' } },
    Modal: { defaultProps: { radius: 2 } },
    Menu: { defaultProps: { radius: 2 } },
  },
});
