import { AppError, ErrorCodes } from "@/lib/errors";

/**
 * Registry of payment providers. Nothing is integrated yet, so ordering a paid
 * asset politely fails instead of faking a successful payment.
 */
const providers = new Map();

export function registerProvider(provider) {
  providers.set(provider.id, provider);
}

export function getProvider(id = "none") {
  const provider = providers.get(id);
  if (!provider) {
    throw new AppError(
      ErrorCodes.CONFLICT,
      "No payment provider is configured yet. Orders are recorded as PENDING.",
      { status: 409 },
    );
  }
  return provider;
}

export function listProviders() {
  return [...providers.keys()];
}
