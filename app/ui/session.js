'use client';

import { Button, Group, Menu, Modal, Stack, Text, UnstyledButton } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconChevronDown } from '@tabler/icons-react';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { createWalletClient, custom } from 'viem';
import { sepolia } from 'viem/chains';
import { signInMessage } from '../../lib/sign-in';

export const ROLES = {
  buyer: { label: 'Buyer', color: 'sage', view: 'auctions', text: 'Browse the lots and place bids yourself.' },
  seller: { label: 'Seller', color: 'gold', view: 'seller', text: 'List an item, set the rules and open bidding.' },
  agent: { label: 'Agent operator', /* must match OPERATOR_LABEL in lib/sign-in.js */ color: 'gray', view: 'agents', text: 'Give an agent a lot to bid on and a limit.' },
};
const STORAGE = 'auction3-session';
const short = (value) => `${value.slice(0, 6)}…${value.slice(-4)}`;
const SessionContext = createContext(null);

export function useSession() { return useContext(SessionContext); }

export function SessionProvider({ children }) {
  const [session, setSession] = useState(null); // { account, role, signedAt }
  const [picker, setPicker] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const saved = JSON.parse(localStorage.getItem(STORAGE) ?? 'null');
    const provider = window.ethereum;
    if (!saved || !provider) return;
    // Resume only if the wallet still exposes the same account.
    provider.request({ method: 'eth_accounts' }).then((accounts) => {
      if (accounts[0]?.toLowerCase() === saved.account.toLowerCase()) setSession(saved);
      else localStorage.removeItem(STORAGE);
    }).catch(() => {});
    const changed = (accounts) => setSession((current) => {
      if (current && accounts[0]?.toLowerCase() !== current.account.toLowerCase()) {
        localStorage.removeItem(STORAGE);
        notifications.show({ color: 'gold', title: 'Signed out', message: 'Your wallet switched accounts. Sign in again to continue.' });
        return null;
      }
      return current;
    });
    provider.on?.('accountsChanged', changed);
    return () => provider.removeListener?.('accountsChanged', changed);
  }, []);

  const signIn = useCallback(async (role) => {
    setBusy(true);
    try {
      const provider = window.ethereum;
      if (!provider) throw new Error('Install MetaMask or another browser wallet to sign in.');
      // Connect with eth_requestAccounts: the wallet's own connect screen lets the person pick the account.
      // (wallet_requestPermissions crashes some recent MetaMask builds on a first connection, so we don't send it;
      // signing out revokes the site's permission, so the next sign-in can pick a different account.)
      const client = createWalletClient({ chain: sepolia, transport: custom(provider) });
      const [account] = await client.requestAddresses();
      if (await client.getChainId() !== sepolia.id) await client.switchChain({ id: sepolia.id });
      const signedAt = new Date().toISOString();
      // The server checks this signature before it lets an agent operator control their agent.
      const signature = await client.signMessage({ account, message: signInMessage(ROLES[role].label, account, signedAt) });
      const next = { account, role, signedAt, signature };
      localStorage.setItem(STORAGE, JSON.stringify(next));
      setSession(next);
      setPicker(false);
      notifications.show({ color: ROLES[role].color, title: `Signed in as ${ROLES[role].label}`, message: short(account) });
      return next;
    } catch (error) {
      notifications.show({ color: 'red', title: 'Sign-in cancelled', message: error.shortMessage ?? error.message });
      return null;
    } finally { setBusy(false); }
  }, []);

  const signOut = useCallback(async () => {
    localStorage.removeItem(STORAGE);
    setSession(null);
    // Revoke the site's account permission where the wallet supports it, so the next sign-in can pick another account.
    await window.ethereum?.request({ method: 'wallet_revokePermissions', params: [{ eth_accounts: {} }] }).catch(() => {});
    notifications.show({ title: 'Logged out', message: 'Sign in again as a seller, buyer or agent operator.' });
  }, []);

  const value = useMemo(() => ({ session, account: session?.account ?? '', role: session?.role ?? null, auth: session?.signature ? { account: session.account, signedAt: session.signedAt, signature: session.signature } : null, busy, signIn, signOut, openSignIn: () => setPicker(true) }), [session, busy, signIn, signOut]);

  return <SessionContext.Provider value={value}>
    {children}
    <Modal opened={picker} onClose={() => setPicker(false)} title={<Text className="serif" fz={26}>Sign in</Text>} size="md" centered>
      <Text c="dark.2" fz="sm" mb="lg">Choose a role. Your wallet will ask which account to use, then ask you to sign a message. Signing is free and sends no transaction.</Text>
      <Stack gap={0}>
        {Object.entries(ROLES).map(([key, { label, text }]) => <UnstyledButton key={key} onClick={() => signIn(key)} disabled={busy} py="md" className="rule lift" style={{ borderBottom: '1px solid var(--line)' }}>
          <Group justify="space-between" wrap="nowrap"><div><Text className="serif" fz={22}>{label}</Text><Text fz="sm" c="dark.2">{text}</Text></div><Text c="gold.4" fz="xl">→</Text></Group>
        </UnstyledButton>)}
      </Stack>
    </Modal>
  </SessionContext.Provider>;
}

export function SessionButton() {
  const { session, busy, openSignIn, signOut, signIn } = useSession();
  if (!session) return <Button variant="outline" color="gray" c="dark.0" loading={busy} onClick={openSignIn}>Sign in</Button>;
  const role = ROLES[session.role];
  return <Menu position="bottom-end" width={240} radius="md" shadow="lg">
    <Menu.Target><Button variant="outline" color="gray" c="dark.0" rightSection={<IconChevronDown size={14} />}><Text span fz="sm" c="dark.2" mr={8}>{role.label}</Text><span className="chain-address">{short(session.account)}</span></Button></Menu.Target>
    <Menu.Dropdown>
      <Menu.Label>Signed in as {role.label}</Menu.Label>
      <Menu.Item disabled><span className="chain-address">{short(session.account)}</span></Menu.Item>
      <Menu.Divider />
      {Object.entries(ROLES).filter(([key]) => key !== session.role).map(([key, { label }]) => <Menu.Item key={key} onClick={() => signIn(key)}>Continue as {label}</Menu.Item>)}
      <Menu.Item onClick={openSignIn}>Use another account</Menu.Item>
      <Menu.Divider />
      <Menu.Item color="red" onClick={signOut}>Log out</Menu.Item>
    </Menu.Dropdown>
  </Menu>;
}
