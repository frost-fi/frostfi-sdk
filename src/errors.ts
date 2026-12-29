import { ERROR_CODES } from './errorCodes.js';

/** Plain-language versions of the errors users actually hit. */
const MESSAGES: Record<string, string> = {
  EAmountLimitExceeded: 'The price moved past your slippage limit.',
  EPartialFill: 'The pool could not fill the whole amount at this price limit.',
  EInsufficientInput: 'The pool needs more input than was provided.',
  EAmountMismatch: 'The pool could not fill the whole amount.',
  EInsufficientFunds: 'There is not enough liquidity on this route.',
  EPoolPaused: 'This pool is paused.',
  EEmergencyPaused: 'The protocol is paused.',
  EInvalidCoinOrder: 'The coins are in the wrong order for this pool.',
  EPoolCreationCapRequired: 'This coin\'s issuer has locked pool creation.',
  ESupplyAlreadyMinted: 'Lock pool creation before minting any supply of this coin.',
  EPoolCreationPermissioned: 'Pool creation is permissioned. Pass a PoolCreatorCap.',
  EPoolCreatorCapRevoked: 'This PoolCreatorCap has been revoked.',
  ECoinDenied: 'This coin is blocked from new pools.',
  ECurrentTickOutsideRange: 'The price moved outside this range. Fix the other coin instead.',
  EPoolAlreadyExists: 'A pool for this pair and tier already exists.',
  ERewardsNotCollected: 'Collect this position\'s rewards before closing it.',
  ELiquidityBelowMinimum: 'The price moved past your slippage limit.',
  EPriceLimitExceeded: 'This route cannot fill the whole amount within its price limit.',
  EInitialLiquidityTooLow: 'A new pool needs more starting liquidity.',
  EPoolUrlTooLong: 'The pool URL is too long.',
  EPartnerCapRevoked: 'This partner cap has been replaced.',
};

export interface ChainError {
  module: string;
  name: string;
  code: string;
  message: string;
}

/** The contract's name for an abort, if the code is one of ours. */
export function decodeAbort(module: string, code: bigint | number | string): ChainError | undefined {
  const key = String(code);
  const name = ERROR_CODES[module]?.[key];
  return name ? { module, name, code: key, message: MESSAGES[name] ?? name } : undefined;
}

/** Reads an abort out of a failed transaction's status or error text. */
export function decodeError(text: string): ChainError | undefined {
  const code = /abort\w*["'\s:]*(?:code["'\s:]*)?(\d{1,20})/i.exec(text)?.[1];
  if (!code) return undefined;
  const named = [/"module"\s*:\s*"(\w+)"/, ...[...text.matchAll(/::(\w+)::/g)].map((m) => m[1])];
  for (const candidate of named) {
    const module = candidate instanceof RegExp ? candidate.exec(text)?.[1] : candidate;
    const found = module ? decodeAbort(module, code) : undefined;
    if (found) return found;
  }
  // Without a module, only a code that means one thing is safe to name: small codes repeat across modules.
  const matches = Object.keys(ERROR_CODES).flatMap((module) => decodeAbort(module, code) ?? []);
  return new Set(matches.map((m) => m.name)).size === 1 ? matches[0] : undefined;
}
