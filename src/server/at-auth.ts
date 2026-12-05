import { verifyJwt } from '@atproto/xrpc-server';

interface ServiceTokenOptions {
  audience: string;
  method: string;
  resolveSigningKey: (did: string, forceRefresh: boolean) => Promise<string>;
}

/**
 * Verify an AT service token for a specific service and operation
 * @param token Signed token obtained from the account's PDS
 * @param options Expected audience, method, and account signing-key resolver
 * @returns The verified account DID
 * @throws If verification or signing-key resolution fails
 */
export async function verifyAccountServiceToken(
  token: string,
  { audience, method, resolveSigningKey }: ServiceTokenOptions,
): Promise<string> {
  const claims = await verifyJwt(token, audience, method, (issuer, forceRefresh) => {
    if (issuer.includes('#')) throw new Error('Service token issuer must be an account DID');
    return resolveSigningKey(issuer, forceRefresh);
  });
  if (!Number.isFinite(claims.exp)) throw new Error('Invalid service token expiration');
  return claims.iss;
}
