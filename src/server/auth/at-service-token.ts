import type { AtService } from '../../shared/account-auth.ts';
import { safeFetchWrap } from '@atproto-labs/fetch-node';
import { DidResolver, getKey, PoorlyFormattedDidDocumentError, UnsupportedDidWebPathError } from '@atproto/identity';
import { verifyAccountServiceToken } from '../at-auth.ts';
import {
  InvalidCredentialsError, IdentityUnavailableError,
  type AuthenticateRequest,
} from './request.ts';

function publicDidResolver(): DidResolver {
  const fetchDocument = safeFetchWrap({ allowIpHost: false, allowImplicitRedirect: false });
  return new DidResolver({
    fetch: async (url, options) => {
      const response = await fetchDocument(url, options);
      // The did:web resolver treats every unsuccessful response as a missing DID.
      // Preserve temporary provider failures so the caller can retry.
      if (response.status === 429 || response.status >= 500) {
        await response.body?.cancel();
        throw new IdentityUnavailableError('Identity provider unavailable');
      }
      return response;
    },
  });
}

/**
 * Verify AT service tokens issued for this API.
 *
 * @param service - Expected audience and method for account identity tokens.
 * @param resolver - DID document resolver. The default uses public AT identity infrastructure.
 * @returns A request authenticator that verifies the token before returning its issuer.
 */
export function createAtAuthenticator(
  { audience, method }: AtService,
  resolver: Pick<DidResolver, 'resolve'> = publicDidResolver(),
): AuthenticateRequest {
  async function resolveSigningKey(issuer: string, refresh: boolean): Promise<string> {
    let document;
    try {
      document = await resolver.resolve(issuer, refresh);
    } catch (cause) {
      if (cause instanceof PoorlyFormattedDidDocumentError || cause instanceof UnsupportedDidWebPathError ||
          cause instanceof URIError) throw new InvalidCredentialsError('Invalid account DID', { cause });
      throw new IdentityUnavailableError('Unable to resolve account signing key', { cause });
    }
    if (!document || document.id !== issuer) throw new InvalidCredentialsError();
    let key;
    try {
      key = getKey(document);
    } catch (cause) {
      throw new InvalidCredentialsError('Invalid account signing key', { cause });
    }
    if (!key) throw new InvalidCredentialsError();
    return key;
  }

  return async request => {
    const token = /^Bearer +([^\s,]+)$/i.exec(request.headers.authorization ?? '')?.[1];
    if (!token || !method || !audience) throw new InvalidCredentialsError();
    return verifyAccountServiceToken(token, { audience, method, resolveSigningKey });
  };
}
