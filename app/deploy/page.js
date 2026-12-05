'use client';

import { Anchor, Button, Code, Container, Grid, Stack, Text, Title } from '@mantine/core';
import { useState } from 'react';
import { createPublicClient, createWalletClient, custom, http } from 'viem';
import { sepolia } from 'viem/chains';
import { governanceUrl } from '../../lib/governance';
import { SiteFooter, SiteHeader } from '../ui/chrome';

const targets = [
  { id: 'auction', name: 'Auction3', route: '/api/deployment-bytecode', env: 'NEXT_PUBLIC_AUCTION_ADDRESS', detail: 'English auctions with a reserve, minimum step and anti-sniping clock, for any asset: NFTs, tokens, vault shares, editions or contract ownership.' },
  { id: 'receipts', name: 'ItemReceipts', route: '/api/receipts-bytecode', env: 'NEXT_PUBLIC_RECEIPTS_ADDRESS', detail: 'Receipts for physical items. Sellers mint one with a description, condition and delivery terms, then list it.' },
  { id: 'formats', name: 'MarketFormats', route: '/api/formats-bytecode', env: 'NEXT_PUBLIC_FORMATS_ADDRESS', detail: 'Dutch, sealed-bid and batch auctions, plus prediction picks. Used by the Formats page.' },
];

function DeployCard({ target }) {
  const [address, setAddress] = useState('');
  const [hash, setHash] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  async function deploy() {
    setBusy(true);
    setStatus(`Preparing the ${target.name} deployment…`);
    try {
      if (!window.ethereum) throw new Error('Open this page in the Chrome profile with MetaMask.');
      const wallet = createWalletClient({ chain: sepolia, transport: custom(window.ethereum) });
      const [account] = await wallet.requestAddresses();
      if (await wallet.getChainId() !== sepolia.id) await wallet.switchChain({ id: sepolia.id });
      const response = await fetch(target.route);
      if (!response.ok) throw new Error('The contract deployment artifact is unavailable.');
      const { bytecode } = await response.json();
      setStatus('Review the 0 ETH deployment and network gas in MetaMask.');
      const transaction = await wallet.deployContract({ account, abi: [], bytecode, value: 0n });
      setHash(transaction);
      setStatus('Waiting for the Sepolia deployment receipt…');
      const reader = createPublicClient({ chain: sepolia, transport: http('https://ethereum-sepolia-rpc.publicnode.com') });
      const receipt = await reader.waitForTransactionReceipt({ hash: transaction });
      if (receipt.status !== 'success' || !receipt.contractAddress) throw new Error('The deployment transaction reverted.');
      setAddress(receipt.contractAddress);
      setStatus(`${target.name} is deployed on Sepolia. Set ${target.env} in Vercel and redeploy.`);
    } catch (error) {
      setStatus(error.shortMessage ?? error.message);
    } finally { setBusy(false); }
  }

  return <Grid gutter={{ base: 24, md: 80 }} py={48} className="rule">
    <Grid.Col span={{ base: 12, md: 5 }}><Text className="serif" fz={{ base: 30, md: 40 }} lh={1}>{target.name}</Text></Grid.Col>
    <Grid.Col span={{ base: 12, md: 7 }}><Stack gap="md" align="flex-start">
      <Text c="dark.1" maw={560}>{target.detail} Any Sepolia wallet can deploy it. It sends 0 ETH; you pay gas.</Text>
      <Button loading={busy} disabled={Boolean(hash)} onClick={deploy}>Deploy {target.name}</Button>
      {status && <Text role="status" fz="sm" c="dark.1">{status}</Text>}
      {hash && <Anchor href={`https://sepolia.etherscan.io/tx/${hash}`} target="_blank" rel="noreferrer" className="link-quiet" fz="sm">View the transaction</Anchor>}
      {address && <><Code block className="chain-address">{`${target.env}=${address}`}</Code><Anchor href={governanceUrl} target="_blank" className="link-quiet" fz="sm">Open Bloxchain admin</Anchor></>}
    </Stack></Grid.Col>
  </Grid>;
}

export default function DeployAuction() {
  return <>
    <SiteHeader />
    <Container size="xl" component="main" pt={{ base: 48, md: 88 }} pb={120}>
      <Title order={1} mb={28}>Deploy the contracts</Title>
      <Text fz={{ base: 'lg', md: 20 }} c="dark.1" maw={600} mb={72} lh={1.5}>Run your own copy of Auction3. Deploy each contract from your wallet, then set the address it gives you as an environment variable and redeploy the site.</Text>
      {targets.map((target) => <DeployCard key={target.id} target={target} />)}
    </Container>
    <SiteFooter />
  </>;
}
