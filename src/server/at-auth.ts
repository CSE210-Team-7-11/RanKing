import { AuthRequiredError, verifyJwt } from '@atproto/xrpc-server';
import { InvalidCredentialsError, type AccountDid } from './auth/request.ts';

function accountDid(issuer: string): AccountDid {
  if ((issuer.startsWith('did:plc:') || issuer.startsWith('did:web:')) && !issuer.includes('#')) {
    return issuer as AccountDid;
  }
  throw new InvalidCredentialsError('Expected an AT account DID');
}

interface ServiceTokenOptions {
  audience: string;
  method: string;
  resolveSigningKey: (did: AccountDid, forceRefresh: boolean) => Promise<string>;
}

/**
 * Verify an AT service token for a specific service and operation
 * @param token Signed token obtained from the account's PDS
 * @param options Expected audience, method, and account signing-key resolver
 * @returns The verified account DID
 * @throws InvalidCredentialsError if the token is invalid. Signing-key lookup failures propagate.
 */
export async function verifyAccountServiceToken(
  token: string,
  { audience, method, resolveSigningKey }: ServiceTokenOptions,
): Promise<AccountDid> {
  try {
    const claims = await verifyJwt(token, audience, method, (issuer, forceRefresh) =>
      resolveSigningKey(accountDid(issuer), forceRefresh));
    if (!Number.isFinite(claims.exp)) throw new InvalidCredentialsError('Invalid service token expiration');
    return accountDid(claims.iss);
  } catch (cause) {
    if (cause instanceof AuthRequiredError || cause instanceof SyntaxError) {
      throw new InvalidCredentialsError('Invalid service token', { cause });
    }
    throw cause;
  }
}
