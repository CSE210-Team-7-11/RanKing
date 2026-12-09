import type { IncomingMessage } from 'node:http';

/** Stable identifier of an AT account. */
export type AccountDid = `did:${'plc' | 'web'}:${string}`;

/** The request lacks valid account credentials. */
export class InvalidCredentialsError extends Error {}

/** The identity service could not establish whether the credentials are valid. */
export class IdentityUnavailableError extends Error {}

/**
 * Identify the AT account making a protected request.
 *
 * @param request - Incoming request carrying the player's credentials.
 * @returns The verified account DID.
 * @throws InvalidCredentialsError for missing or invalid proof.
 * @throws IdentityUnavailableError if verification cannot complete.
 */
export type AuthenticateRequest = (
  request: Pick<IncomingMessage, 'headers'>,
) => Promise<AccountDid>;
