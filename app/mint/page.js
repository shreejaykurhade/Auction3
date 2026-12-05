'use client';

import { useState } from 'react';
import { createPublicClient, createWalletClient, custom, http, parseAbi } from 'viem';
import { sepolia } from 'viem/chains';
import Cabinet from '../cabinet';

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
      if (!response.ok) throw new Error('Founder Pass artifact is unavailable.');
      const { bytecode } = await response.json();
      setStatus('Review the 0 ETH transaction and network gas in MetaMask.');
      const tx = await wallet.deployContract({ account, abi: [], bytecode, value: 0n });
      setHash(tx);
      setStatus('Waiting for the Sepolia receipt…');
      const reader = createPublicClient({ chain: sepolia, transport: http('https://ethereum-sepolia-rpc.publicnode.com') });
      const receipt = await reader.waitForTransactionReceipt({ hash: tx });
      if (receipt.status !== 'success' || !receipt.contractAddress) throw new Error('Founder Pass deployment reverted.');
      const minted = await Promise.all(Array.from({ length: 10 }, async (_, index) => {
        const id = index + 1;
        const options = { address: receipt.contractAddress, abi: ownerAbi, args: [BigInt(id)] };
        const [owner, uri] = await Promise.all([reader.readContract({ ...options, functionName: 'ownerOf' }), reader.readContract({ ...options, functionName: 'tokenURI' })]);
        if (owner.toLowerCase() !== account.toLowerCase()) throw new Error(`Token #${id} ownership did not match the signing wallet.`);
        return { id, title: JSON.parse(atob(uri.split(',')[1])).name };
      }));
      setItems(minted);
      setAddress(receipt.contractAddress);
      setStatus('All 10 collectibles are in your wallet.');
    } catch (error) { setStatus(error.shortMessage ?? error.message); }
    finally { setBusy(false); }
  }
  const market = process.env.NEXT_PUBLIC_AUCTION_ADDRESS?.trim() ? '' : 'https://auction3.vercel.app';
  return <main><header><a href="/" className="brand">Auction<span>3</span></a><span>Sepolia</span></header><section className="panel governance">
    <h2>Mint the Cabinet of Curiosities</h2><p>Mint 10 digital fossils and antiques to your signing wallet in one ERC‑721 deployment. Each is independently listable. The transaction sends 0 ETH and costs network gas.</p>
    <button className="primary" disabled={busy || Boolean(hash)} onClick={mint}>Mint with MetaMask</button>
    {status && <p role="status">{status}</p>}
    {hash && <a className="chain-address" href={`https://sepolia.etherscan.io/tx/${hash}`}>View Sepolia transaction</a>}
    {address && <ol>{items.map(({ id, title }) => <li key={id}><a className="manage-governance" href={`${market}/?collection=${address}&token=${id}&title=${encodeURIComponent(title)}`}>List {title}</a></li>)}</ol>}
  </section><Cabinet showMintLink={false} /></main>;
}
