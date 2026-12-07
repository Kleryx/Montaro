import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { act, render, screen } from '@testing-library/react-native';
import { IntlProvider } from 'use-intl';

import { loadMessages } from '@/lib/i18n';

import { OfflineBanner } from '../OfflineBanner';

async function mount() {
  let listener: ((state: NetInfoState) => void) | undefined;
  jest.spyOn(NetInfo, 'addEventListener').mockImplementation((callback) => {
    listener = callback;
    return () => undefined;
  });
  await render(
    <IntlProvider locale="en" messages={loadMessages('en')}>
      <OfflineBanner />
    </IntlProvider>,
  );
  return (state: Partial<NetInfoState>) => act(async () => listener?.(state as NetInfoState));
}

describe('OfflineBanner', () => {
  it('appears when NetInfo reports no connection and disappears when it returns', async () => {
    const emit = await mount();
    expect(screen.queryByText(/No internet/)).toBeNull();
    await emit({ isConnected: false, isInternetReachable: false });
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText(/No internet/)).toBeTruthy();
    await emit({ isConnected: true, isInternetReachable: true });
    expect(screen.queryByText(/No internet/)).toBeNull();
  });
});
