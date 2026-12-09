import type { IncomingMessage, RequestListener, ServerResponse } from 'node:http';
import { InvalidCredentialsError, IdentityUnavailableError } from './auth/request.ts';
import { text } from 'node:stream/consumers';

/** HTTP status, JSON response value, and any headers supplied by the endpoint */
interface EndpointResult {
  status: number;
  value: unknown;
  headers?: Record<string, string>;
}

/**
 * Handle a request using its parsed URL
 *
 * @param request - Incoming HTTP request with its body available to the handler
 * @param url - Request URL with pathname and query parameters
 * @returns The endpoint result, directly or as a promise
 */
export type EndpointHandler = (
  request: IncomingMessage,
  url: URL,
) => EndpointResult | Promise<EndpointResult>;

/** A request body that could be read but could not be parsed as JSON */
class MalformedJsonError extends Error {}

/**
 * Read the request body as JSON
 *
 * @param request - Request with an unread body
 * @returns The parsed value for the endpoint to validate
 * @throws MalformedJsonError if the body is empty or contains invalid JSON
 * @throws If the request stream fails
 */
export async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  const body = await text(request);
  try {
    return JSON.parse(body) as unknown;
  } catch (error) {
    throw new MalformedJsonError('Malformed JSON', { cause: error });
  }
}

/**
 * Send the status and JSON body to the client
 *
 * @param response - HTTP response to write
 * @param status - HTTP status code
 * @param value - Response body. An undefined value is sent as JSON null
 * @param headers - Additional response headers, such as Location for a created score
 * @throws If the value cannot be serialized or the response headers cannot be written
 */
export function sendJson(
  response: ServerResponse,
  status: number,
  value: unknown,
  headers?: Record<string, string>,
): void {
  const body = JSON.stringify(value) ?? 'null';
  response.writeHead(status, { ...headers, 'content-type': 'application/json' });
  response.end(body);
}

/**
 * Serve an endpoint through a Node HTTP request listener
 *
 * @param handler - Endpoint that supplies the response status, body, and optional headers
 * @returns A listener that sends JSON results and maps failures to HTTP status codes
 */
export function adaptEndpoint(handler: EndpointHandler): RequestListener {
  async function respond(request: IncomingMessage, response: ServerResponse): Promise<void> {
    try {
      const target = request.url ?? '/';
      const baseUrl = 'http://localhost';
      // A leading double slash is part of an HTTP path, even though URL resolution treats it as a host.
      const url = new URL(target.startsWith('/') ? baseUrl + target : target, baseUrl);
      const { status, value, headers } = await handler(request, url);
      sendJson(response, status, value, headers);
    } catch (error) {
      if (response.destroyed) return;
      if (response.headersSent) {
        response.destroy();
        return;
      }
      if (error instanceof MalformedJsonError) {
        sendJson(response, 400, { error: error.message });
      } else if (error instanceof InvalidCredentialsError) {
        sendJson(response, 401, { error: 'Valid credentials required' }, { 'www-authenticate': 'Bearer' });
      } else if (error instanceof IdentityUnavailableError) {
        sendJson(response, 503, { error: 'Identity service unavailable' });
      } else {
        sendJson(response, 500, { error: 'Internal server error' });
      }
    }
  }

  return (request, response) => {
    void respond(request, response);
  };
}
