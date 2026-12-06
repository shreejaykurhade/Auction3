'use client';

import { Anchor, Box, Button, Container, Grid, Stack, Text, Title } from '@mantine/core';
import Link from 'next/link';
import { useState } from 'react';
import { createPublicClient, createWalletClient, custom, http, parseAbi } from 'viem';
import { sepolia } from 'viem/chains';
import Cabinet from '../cabinet';
import { SiteFooter, SiteHeader } from '../ui/chrome';

const ownerAbi = parseAbi(['function ownerOf(uint256) view returns (address)', 'function tokenURI(uint256) view returns (string)']);

export default function MintPass() {
  const [busy, setBusy] = useState(false);
  const [hash, setHash] = useState('');
  const [address, setAddress] = useState('');
  const [items, setItems] = useState([]);
  const [status, setStatus] = useState('');

  async function mint() {
    setBusy(true);
    try {
      if (!window.ethereum) throw new Error('Open this page in Chrome with MetaMask.');
      const wallet = createWalletClient({ chain: sepolia, transport: custom(window.ethereum) });
      const [account] = await wallet.requestAddresses();
      if (await wallet.getChainId() !== sepolia.id) await wallet.switchChain({ id: sepolia.id });
      const response = await fetch('/api/founder-pass');
      if (!response.ok) throw new Error('The catalogue token contract is unavailable. Try again in a moment.');
      const { bytecode } = await response.json();
      setStatus('Review the 0 ETH transaction and network gas in MetaMask.');
      const tx = await wallet.deployContract({ account, abi: [], bytecode, value: 0n });
      setHash(tx);
      setStatus('Waiting for the Sepolia receipt…');
      const reader = createPublicClient({ chain: sepolia, transport: http('https://ethereum-sepolia-rpc.publicnode.com') });
      const receipt = await reader.waitForTransactionReceipt({ hash: tx });
      if (receipt.status !== 'success' || !receipt.contractAddress) throw new Error('The mint transaction reverted.');
      const minted = await Promise.all(Array.from({ length: 10 }, async (_, index) => {
        const id = index + 1;
        const options = { address: receipt.contractAddress, abi: ownerAbi, args: [BigInt(id)] };
        // The public RPC can answer from a node that hasn't seen the new contract yet: retry for a short while.
        let owner, uri;
        for (let attempt = 0; ; attempt++) {
          try { [owner, uri] = await Promise.all([reader.readContract({ ...options, functionName: 'ownerOf' }), reader.readContract({ ...options, functionName: 'tokenURI' })]); break; }
          catch (error) { if (attempt >= 8) throw error; await new Promise((resolve) => setTimeout(resolve, 3000)); }
        }
        if (owner.toLowerCase() !== account.toLowerCase()) throw new Error(`Token #${id} ownership did not match the signing wallet.`);
        return { id, title: JSON.parse(atob(uri.split(',')[1])).name };
      }));
      setItems(minted);
      setAddress(receipt.contractAddress);
      setStatus('All 10 catalogue tokens are in your wallet. Pick one below to list it.');
    } catch (error) { setStatus(error.shortMessage ?? error.message); }
    finally { setBusy(false); }
  }
  return <>
    <SiteHeader />
    <Container size="xl" component="main" pt={{ base: 48, md: 88 }} pb={96}>
      <Grid gutter={{ base: 40, md: 80 }} mb={96}>
        <Grid.Col span={{ base: 12, md: 7 }}>
          <Title order={1}>Mint the sample tokens</Title>
          <Text fz={{ base: 'lg', md: 20 }} c="dark.1" mt={28} maw={560} lh={1.5}>Ten sample tokens, one for each catalogue item, minted to your wallet in one transaction. Each one is its own ERC-721 token and can be listed on its own. The transaction sends 0 ETH; you pay Sepolia gas.</Text>
          <Button size="lg" px={32} mt={40} loading={busy} disabled={Boolean(hash)} onClick={mint}>Mint to my wallet</Button>
          {status && <Text role="status" c="dark.1" mt="lg">{status}</Text>}
          {hash && <Anchor href={`https://sepolia.etherscan.io/tx/${hash}`} target="_blank" className="link-quiet" fz="sm" mt="sm" display="inline-block">View the transaction</Anchor>}
        </Grid.Col>
        {address && <Grid.Col span={{ base: 12, md: 5 }}>
          <Text fz="sm" c="dark.2" mb="sm">List a piece</Text>
          <Stack gap={0}>{items.map(({ id, title }) => <Anchor key={id} component={Link} href={`/market?view=seller&collection=${address}&token=${id}&title=${encodeURIComponent(title)}`} underline="never" c="dark.0" py="sm" className="rule"><Text className="serif" fz={20}>{title}<Text span c="gold.4"> →</Text></Text></Anchor>)}</Stack>
        </Grid.Col>}
      </Grid>
      <Box className="rule" pt={64}><Cabinet showMintLink={false} /></Box>
    </Container>
    <SiteFooter />
  </>;
}
