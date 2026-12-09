import * as SecureStore from 'expo-secure-store';

import { EMPTY_CARD, parseCard, serializeCard, type EmergencyCard, type EmergencyContact } from './card';

/** The card lives only here. It is never sent to the server, synced or exported. */
export const EMERGENCY_CARD_KEY = 'montaro_emergency_card';

// Keychain item that does not move to other devices through backups or transfers.
const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

/** Reads the card. Returns an empty card when none is saved; throws when the store fails. */
export async function readCard(): Promise<EmergencyCard> {
  const raw = await SecureStore.getItemAsync(EMERGENCY_CARD_KEY, OPTIONS);
  if (raw === null) return EMPTY_CARD;
  const card = parseCard(raw);
  if (card === null) throw new Error('emergency_card_corrupt');
  return card;
}

/** Saves a card already checked with `prepareCard`. Throws when the store fails. */
export async function writeCard(card: EmergencyCard): Promise<void> {
  await SecureStore.setItemAsync(EMERGENCY_CARD_KEY, serializeCard(card), OPTIONS);
}

export async function deleteCard(): Promise<void> {
  await SecureStore.deleteItemAsync(EMERGENCY_CARD_KEY, OPTIONS);
}

/** Contacts from the card, for quick recipients in the SMS slot. Empty when there is no card. */
export async function getEmergencyContacts(): Promise<EmergencyContact[]> {
  try {
    return (await readCard()).contacts;
  } catch {
    return [];
  }
}
