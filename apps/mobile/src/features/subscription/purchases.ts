import Purchases, {
  PACKAGE_TYPE,
  PURCHASES_ERROR_CODE,
  type PurchasesPackage,
} from 'react-native-purchases';

import { revenueCatKey } from './config';

export class StoreNotConfiguredError extends Error {
  constructor() {
    super('The in-app subscription is not configured.');
    this.name = 'StoreNotConfiguredError';
  }
}

let configuredKey: string | null = null;

/**
 * Configures RevenueCat for the signed-in Montaro user: the purchase is tied to the Montaro id, so
 * the API (webhook and sync) gives the same Plus on the web.
 */
export async function signInStoreUser(userId: string): Promise<void> {
  const key = revenueCatKey();
  if (!key) throw new StoreNotConfiguredError();
  if (configuredKey !== key) {
    Purchases.configure({ apiKey: key, appUserID: userId });
    configuredKey = key;
    return;
  }
  if ((await Purchases.getAppUserID()) !== userId) await Purchases.logIn(userId);
}

export interface PlusOffer {
  pkg: PurchasesPackage;
  interval: 'month' | 'year';
  /** The price exactly as the store shows it, in the user's currency. */
  price: string;
}

/** Monthly and yearly Plus from the current RevenueCat offering; prices come from the store. */
export async function plusOffers(): Promise<PlusOffer[]> {
  const offerings = await Purchases.getOfferings();
  const packages = offerings.current?.availablePackages ?? [];
  const offers: PlusOffer[] = [];
  for (const pkg of packages) {
    if (pkg.packageType === PACKAGE_TYPE.MONTHLY) {
      offers.push({ pkg, interval: 'month', price: pkg.product.priceString });
    } else if (pkg.packageType === PACKAGE_TYPE.ANNUAL) {
      offers.push({ pkg, interval: 'year', price: pkg.product.priceString });
    }
  }
  return offers.sort((a, b) => (a.interval === b.interval ? 0 : a.interval === 'month' ? -1 : 1));
}

/** `false` when the user closed the store sheet; any other failure is thrown. */
export async function buy(pkg: PurchasesPackage): Promise<boolean> {
  try {
    await Purchases.purchasePackage(pkg);
    return true;
  } catch (error) {
    if (isCancelled(error)) return false;
    throw error;
  }
}

export async function restore(): Promise<void> {
  await Purchases.restorePurchases();
}

function isCancelled(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const value = error as { userCancelled?: boolean; code?: string };
  return (
    value.userCancelled === true || value.code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR
  );
}
