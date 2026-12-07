export interface EmergencyContact {
  id: '112' | 'salvamont';
  /** Romanian default; the translated labels live in the `emergency` i18n namespace. */
  label: string;
  /** Number as shown to the user. */
  phone: string;
  tel: string;
  source_url: string;
  /** Set by a person after checking the number against the source (#88); null until then. */
  verified_at: string | null;
}

export const CONTACTS: readonly EmergencyContact[] = [
  {
    id: '112',
    label: 'Număr unic de urgență 112',
    phone: '112',
    tel: 'tel:112',
    source_url: 'https://www.112.ro',
    verified_at: null,
  },
  {
    id: 'salvamont',
    label: 'Dispeceratul Național Salvamont',
    phone: '0725 826 668',
    tel: 'tel:+40725826668',
    source_url: 'https://www.salvamont.org',
    verified_at: null,
  },
];

export function getContact(id: EmergencyContact['id']): EmergencyContact {
  const contact = CONTACTS.find((entry) => entry.id === id);
  if (!contact) throw new Error(`Unknown emergency contact: ${id}`);
  return contact;
}
