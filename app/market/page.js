import { Suspense } from 'react';
import MarketApp from './market-app';

export const metadata = { title: 'Auction floor · Auction3' };

export default function MarketPage() {
  return <Suspense><MarketApp /></Suspense>;
}
