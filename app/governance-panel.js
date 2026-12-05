'use client';

import { useEffect, useState } from 'react';
import { zeroAddress } from 'viem';
import { governedAccount, governanceUrl, readGovernance } from '../lib/governance';

function Address({ value, wallet }) {
  if (!value || value.toLowerCase() === zeroAddress) return <span>Unassigned</span>;
  return <><a className="chain-address" href={`https://sepolia.etherscan.io/address/${value}`} target="_blank" rel="noreferrer">{value}</a>{wallet?.toLowerCase() === value.toLowerCase() && <span className="wallet-match">Connected wallet</span>}</>;
}

export default function GovernancePanel({ wallet }) {
  const [record, setRecord] = useState(null);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let ignore = false;
    readGovernance().then((result) => { if (!ignore) setRecord(result); }).catch(() => {
      if (!ignore) setError('Sepolia account data could not be loaded. Try refreshing.');
    }).finally(() => { if (!ignore) setLoading(false); });
    return () => { ignore = true; };
  }, [refresh]);

  return <section id="governance" className="panel governance" aria-labelledby="governance-heading">
    <div className="governance-header"><div><h2 id="governance-heading">Governed account</h2><Address value={governedAccount} wallet={wallet} /></div><button disabled={loading} onClick={() => { setLoading(true); setError(''); setRefresh(refresh + 1); }}>Refresh</button></div>
    {error && <p role="status">{error}</p>}
    {!record && loading && <p role="status">Reading account roles from Sepolia…</p>}
    {record && <>
      <dl className="role-grid">
        <div><dt>Main account</dt><dd><Address value={record.owner} wallet={wallet} /><p>Owns the governed account and configures permissions.</p></dd></div>
        <div><dt>{record.broadcasters.length > 1 ? 'Broadcasters' : 'Broadcaster'}</dt><dd>{record.broadcasters.length ? record.broadcasters.map((value) => <div key={value}><Address value={value} wallet={wallet} /></div>) : 'Unassigned'}<p>Submits authorized operations and pays network gas.</p></dd></div>
        <div><dt>Backup account</dt><dd><Address value={record.recovery} wallet={wallet} /><p>Holds the recovery role.</p></dd></div>
        <div><dt>Direct approval timelock</dt><dd>{record.timelock % 86400n === 0n ? `${record.timelock / 86400n} ${record.timelock === 86400n ? 'day' : 'days'}` : `${record.timelock} seconds`}</dd></div>
      </dl>
      <p className="muted">Snapshot at Sepolia block {String(record.blockNumber)}{error ? ' · last successful read' : ''}</p>
    </>}
    <a className="manage-governance" href={governanceUrl} target="_blank" rel="noreferrer">Manage roles and admin operations in Bloxchain</a>
  </section>;
}
