import { describe, expect, it } from 'vitest';

import { CONTACTS, getContact } from './contacts';

describe('CONTACTS', () => {
  it('has 112 and Salvamont with the agreed numbers', () => {
    expect(CONTACTS.map((c) => c.id)).toEqual(['112', 'salvamont']);
    expect(getContact('112')).toMatchObject({ phone: '112', tel: 'tel:112' });
    expect(getContact('salvamont')).toMatchObject({
      phone: '0725 826 668',
      tel: 'tel:+40725826668',
    });
  });

  it('keeps tel: links consistent with the displayed number', () => {
    for (const contact of CONTACTS) {
      const digits = contact.phone.replace(/\s/g, '');
      const dialled = contact.tel.replace('tel:', '').replace(/^\+40/, '0');
      expect(dialled).toBe(digits);
    }
  });

  it('cites an https source and is unverified until a person checks it', () => {
    for (const contact of CONTACTS) {
      expect(contact.source_url).toMatch(/^https:\/\//);
      expect(contact.verified_at).toBeNull();
    }
  });
});
