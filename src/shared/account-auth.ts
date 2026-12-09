import { RpcPermission } from '@atproto/oauth-scopes';

/** Audience and method for a service token that identifies the account. */
export interface AtService {
  readonly audience: string;
  readonly method: string;
}

export const clientMetadataPath = '/api/v1/oauth-client-metadata.json';

/** Build the API audience and OAuth registration for the public frontend origin. */
export function rankingRegistration(origin: string) {
  const url = new URL(origin);
  const local = url.protocol === 'http:' && url.hostname === '127.0.0.1';
  if (url.origin !== origin || (!local && (url.protocol !== 'https:' || url.port))) {
    throw new Error('APP_ORIGIN must be an HTTPS origin or an HTTP origin on 127.0.0.1');
  }
  const service = {
    audience: local ? `did:web:localhost#ranking-${url.port || '80'}` : `did:web:${url.hostname}#ranking`,
    method: 'app.ranking.account.signIn',
  } satisfies AtService;
  const permission = RpcPermission.fromString(`rpc:${service.method}?${new URLSearchParams({ aud: service.audience }).toString()}`);
  if (!permission?.matches({ aud: service.audience, lxm: service.method })) {
    throw new Error('Cannot encode the AT account permission');
  }
  const scope = `atproto ${permission.toString()}`;
  const redirectUri = origin + '/';
  const metadata = {
    client_id: local
      ? `http://localhost?${new URLSearchParams({ redirect_uri: redirectUri, scope }).toString()}`
      : origin + clientMetadataPath,
    client_name: 'RanKing',
    client_uri: origin,
    redirect_uris: [redirectUri],
    scope,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
    application_type: 'web',
    dpop_bound_access_tokens: true,
  };
  return { service, metadata };
}
