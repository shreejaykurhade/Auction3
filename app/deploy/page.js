'use client';

import { useState } from 'react';
import { createPublicClient, createWalletClient, custom, http } from 'viem';
import { sepolia } from 'viem/chains';
import { governanceUrl, readGovernance } from '../../lib/governance';

const targets = [
  { id: 'auction', name: 'Auction3', route: '/api/deployment-bytecode', env: 'NEXT_PUBLIC_AUCTION_ADDRESS', detail: 'Ascending-bid auctions used by the auction floor and seller studio.' },
  { id: 'formats', name: 'MarketFormats', route: '/api/formats-bytecode', env: 'NEXT_PUBLIC_FORMATS_ADDRESS', detail: 'Dutch, sealed-bid, batch auctions and prediction markets used by the Market formats tab.' },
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
      const { owner } = await readGovernance();
      if (account?.toLowerCase() !== owner.toLowerCase()) throw new Error(`Select the Bloxchain owner wallet in MetaMask: ${owner}`);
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

  return <section className="panel governance"><h2>Deploy the {target.name} contract</h2><p>{target.detail} Use the Bloxchain owner wallet. The transaction sends 0 ETH in value. Network gas applies.</p>
    <button className="primary" disabled={busy || Boolean(hash)} onClick={deploy}>Deploy {target.name} with MetaMask</button>
    {status && <p role="status">{status}</p>}
    {hash && <p><a className="chain-address" href={`https://sepolia.etherscan.io/tx/${hash}`} target="_blank" rel="noreferrer">View deployment transaction</a></p>}
    {address && <><p>{target.env}</p><code className="chain-address">{address}</code><div><a className="manage-governance" href={governanceUrl}>Open Bloxchain admin operations</a></div></>}
  </section>;
}

export default function DeployAuction() {
  return <main><header><a href="/" className="brand">Auction<span>3</span></a><span className="network">Sepolia</span></header>
    {targets.map((target) => <DeployCard key={target.id} target={target} />)}
  </main>;
}
