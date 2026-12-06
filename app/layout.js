import '@mantine/core/styles.css';
import '@mantine/notifications/styles.css';
import './globals.css';
import { ColorSchemeScript, mantineHtmlProps } from '@mantine/core';
import { Fraunces, Inter } from 'next/font/google';
import Providers from './ui/providers';

const fraunces = Fraunces({ subsets: ['latin'], variable: '--font-fraunces', display: 'swap', axes: ['opsz', 'SOFT'] });
const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });

export const metadata = {
  title: 'Auction3',
  description: 'Auction anything you hold onchain: NFTs, tokens, vault shares, editions, contracts and physical items with a receipt. Bid yourself, or send an agent with a fixed limit.',
};

export default function Layout({ children }) {
  return <html lang="en" {...mantineHtmlProps} className={`${fraunces.variable} ${inter.variable}`}>
    <head><ColorSchemeScript defaultColorScheme="dark" /></head>
    <body><Providers>{children}</Providers></body>
  </html>;
}
