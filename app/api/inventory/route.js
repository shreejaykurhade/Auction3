import { isAddress } from 'viem';

export async function GET(request) {
  const account = new URL(request.url).searchParams.get('account');
  if (!account || !isAddress(account)) return Response.json({ error: 'Invalid wallet address' }, { status: 400 });
  try {
    const upstream = await fetch(`https://eth-sepolia.blockscout.com/api/v2/addresses/${account}/nft?type=ERC-721`, { signal: AbortSignal.timeout(8000) });
    if (!upstream.ok) throw new Error('NFT index unavailable');
    const result = await upstream.json();
    const items = (Array.isArray(result.items) ? result.items : []).flatMap((item) => {
      const collection = item.token?.address_hash ?? item.token?.address;
      if (!collection || !isAddress(collection) || !/^\d+$/.test(String(item.id))) return [];
      return [{ collection, id: String(item.id), title: String(item.metadata?.name || item.token?.name || `Collectible #${item.id}`).slice(0, 100) }];
    });
    return Response.json({ items, more: Boolean(result.next_page_params) });
  } catch {
    return Response.json({ error: 'Wallet inventory is unavailable. Enter the collection and token ID manually.' }, { status: 502 });
  }
}
