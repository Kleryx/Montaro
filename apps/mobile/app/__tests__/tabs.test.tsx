import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocales } from 'expo-localization';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { loadPreferences } from '@/lib/preferences';

const TAB_LABELS = {
  ro: ['Hartă', 'Explorează', 'Înregistrează', 'Salvate', 'Profil'],
  en: ['Map', 'Explore', 'Record', 'Saved', 'Profile'],
};

function mount(initialUrl = '/') {
  return renderRouter('./app', { initialUrl });
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.mocked(getLocales).mockReturnValue([{ languageCode: 'en' }] as never);
});

describe('tabs', () => {
  it('renders the five tabs and the SOS button', async () => {
    const view = await mount();
    for (const label of TAB_LABELS.en) {
      expect(await view.findByRole('button', { name: label })).toBeTruthy();
    }
    expect(view.getByRole('button', { name: 'Emergency: open the emergency screen' })).toBeTruthy();
  });

  it('uses Romanian when the device is Romanian', async () => {
    jest.mocked(getLocales).mockReturnValue([{ languageCode: 'ro' }] as never);
    const view = await mount();
    for (const label of TAB_LABELS.ro) {
      expect(await view.findByRole('button', { name: label })).toBeTruthy();
    }
  });

  it('switches tabs', async () => {
    const view = await mount();
    fireEvent.press(await view.findByRole('button', { name: 'Saved' }));
    expect(await view.findByText('This section will be available soon.')).toBeTruthy();
    expect(view.getAllByText('Saved').length).toBeGreaterThan(0);
  });

  it('opens the emergency screen from the SOS button', async () => {
    const view = await mount();
    fireEvent.press(
      await view.findByRole('button', { name: 'Emergency: open the emergency screen' }),
    );
    expect(await view.findByText('This section will be available soon.')).toBeTruthy();
    expect(screen).toHavePathname('/emergency');
  });

  it('changes the language and the theme and keeps both choices', async () => {
    const view = await mount('/profile');
    fireEvent.press(await view.findByRole('radio', { name: 'Română' }));
    expect(await view.findByRole('button', { name: 'Hartă' })).toBeTruthy();
    await waitFor(async () => expect((await loadPreferences()).language).toBe('ro'));
    fireEvent.press(await view.findByRole('radio', { name: 'Soare' }));
    await waitFor(async () => expect((await loadPreferences()).theme).toBe('sun'));
  });
});
