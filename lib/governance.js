import { getAddress, isAddress } from 'viem';
import { sepolia } from 'viem/chains';

// The Bloxchain account the buyer agent bids from. Its live governance is served by /api/agent/report.
const configuredAccount = process.env.NEXT_PUBLIC_BLOXCHAIN_ACCOUNT?.trim() || '0x8A2551FD8Ce7D7b260632E17354d837B686dFE02';
export const governedAccount = isAddress(configuredAccount, { strict: false }) ? getAddress(configuredAccount.toLowerCase()) : configuredAccount;
export const governanceUrl = `https://bloxchain.app/workspace/${sepolia.id}/${governedAccount}?view=admin-operations`;
