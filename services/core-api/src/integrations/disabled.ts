// Adapters for subsystems that are switched off in this deployment. They refuse every call explicitly —
// there is no silent fallback to simulation. Routes are also refused earlier by the capability middleware.
import type { ChargingAdapter } from './charging/types';
import type { PaymentProvider } from './payments/types';

export class CapabilityDisabledError extends Error {
  constructor(readonly capability: string) { super(`${capability} is not enabled in this deployment`); }
}

export function disabledCharging(): ChargingAdapter {
  const no = async () => { throw new CapabilityDisabledError('charging'); };
  return { key: 'disabled', simulated: false, remoteStart: no, remoteStop: no, command: no };
}

export function disabledPayments(): PaymentProvider {
  const no = async () => { throw new CapabilityDisabledError('payments'); };
  return { key: 'disabled', simulated: false, capture: no, refund: no, createCheckout: no, settlement: no, verifyWebhook: () => null };
}
