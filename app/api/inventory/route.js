import { isAddress } from 'viem';

const base = 'https://eth-sepolia.blockscout.com/api/v2/addresses';
const get = (url) => fetch(url, { signal: AbortSignal.timeout(8000) }).then((response) => { if (!response.ok) throw new Error('Index unavailable'); return response.json(); });

/** Everything a wallet could list: NFTs, ERC-1155 editions and ERC-20 balances. */
export async function GET(request) {
  const account = new URL(request.url).searchParams.get('account');
  if (!account || !isAddress(account)) return Response.json({ error: 'Invalid wallet address' }, { status: 400 });
  const [nfts, balances] = await Promise.allSettled([get(`${base}/${account}/nft?type=ERC-721,ERC-1155`), get(`${base}/${account}/token-balances`)]);
  if (nfts.status === 'rejected' && balances.status === 'rejected') return Response.json({ error: 'Your wallet’s holdings couldn’t be loaded. Paste the contract address instead.' }, { status: 502 });
  const items = [];
  for (const item of nfts.status === 'fulfilled' && Array.isArray(nfts.value.items) ? nfts.value.items : []) {
    const token = item.token?.address_hash ?? item.token?.address;
    if (!token || !isAddress(token) || !/^\d+$/.test(String(item.id))) continue;
    const edition = item.token?.type === 'ERC-1155';
    items.push({ kind: edition ? 'edition' : 'nft', token, id: String(item.id), balance: String(item.value ?? '1'), title: String(item.metadata?.name || item.token?.name || `Token #${item.id}`).slice(0, 80), image: item.image_url ?? item.metadata?.image ?? null });
  }
  for (const row of balances.status === 'fulfilled' && Array.isArray(balances.value) ? balances.value : []) {
    const token = row.token?.address_hash ?? row.token?.address;
    if (row.token?.type !== 'ERC-20' || !token || !isAddress(token) || !row.value || row.value === '0') continue;
    items.push({ kind: 'token', token, id: '0', balance: String(row.value), decimals: Number(row.token.decimals ?? 18), symbol: row.token.symbol ?? '', title: String(row.token.name || row.token.symbol || 'Token').slice(0, 80) });
  }
  return Response.json({ items });
}
