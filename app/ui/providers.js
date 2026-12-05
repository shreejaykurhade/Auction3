'use client';

import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { SessionProvider } from './session';
import { theme } from './theme';

export default function Providers({ children }) {
  return <MantineProvider theme={theme} defaultColorScheme="dark" forceColorScheme="dark"><Notifications position="top-right" /><SessionProvider>{children}</SessionProvider></MantineProvider>;
}
