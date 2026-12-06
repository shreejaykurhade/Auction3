import '@mantine/core/styles.css';
import '@mantine/notifications/styles.css';
import './globals.css';
import { ColorSchemeScript, mantineHtmlProps } from '@mantine/core';
import { Geist, Geist_Mono } from 'next/font/google';
import Providers from './ui/providers';

const sans = Geist({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });
const mono = Geist_Mono({ subsets: ['latin'], variable: '--font-mono', display: 'swap' });

export const metadata = {
  title: 'Auction3',
  description: 'Auction anything you hold onchain: NFTs, tokens, vault shares, editions, contracts and physical items with a receipt. Bid yourself, or send an agent with a fixed limit.',
};

export default function Layout({ children }) {
  return <html lang="en" {...mantineHtmlProps} className={`${sans.variable} ${mono.variable}`} style={{ '--font-display': 'var(--font-sans)' }}>
    <head><ColorSchemeScript defaultColorScheme="dark" /></head>
    <body><Providers>{children}</Providers></body>
  </html>;
}
