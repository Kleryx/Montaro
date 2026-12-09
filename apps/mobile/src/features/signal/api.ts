/** The signal endpoints of the API. */
import { z } from 'zod';

import { apiFetch } from '@/lib/api';

import {
  SIGNAL_CONSENT_PATH,
  SIGNAL_SAMPLES_PATH,
  type SignalSampleBody,
} from './types';

const consentSchema = z.object({ enabled: z.boolean() });
const emptySchema = z.unknown();

export interface SignalApi {
  setConsent(enabled: boolean): Promise<void>;
  /** Sends one batch of 1 to 500 samples; the server answers 204. */
  sendSamples(samples: SignalSampleBody[]): Promise<void>;
}

export const signalApi: SignalApi = {
  async setConsent(enabled) {
    await apiFetch(SIGNAL_CONSENT_PATH, {
      method: 'POST',
      body: { enabled },
      schema: consentSchema,
    });
  },
  async sendSamples(samples) {
    await apiFetch(SIGNAL_SAMPLES_PATH, {
      method: 'POST',
      body: { samples },
      schema: emptySchema,
    });
  },
};
