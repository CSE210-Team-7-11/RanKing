import { clientMetadataPath, type rankingRegistration } from '../shared/account-auth.ts';
import { createAtAuthenticator } from './auth/at-service-token.ts';
import type { AuthenticateRequest } from './auth/request.ts';
import type { CreateUserBody, SubmitScoreBody } from '../shared/http-api.ts';
import type { PaginationQuery } from '../shared/pagination.ts';
import { readJsonBody, type EndpointHandler } from './api.ts';
import type { NewScore, ScoreStorage } from './storage/types.ts';

const scorePath = /^\/api\/v1\/scores\/([^/]+)\/([^/]+)$/;
const gamePath = /^\/api\/v1\/games\/([^/]+)$/;
const userScoresPath = /^\/api\/v1\/users\/([^/]+)\/([^/]+)(?:\/([^/]+))?$/;
/** Storage operations used by the HTTP routes */
type ApiStorage = Pick<
  ScoreStorage,
  'getGame' | 'getUser' | 'findOrCreateUserByDid' | 'getUserIdByDid' |
  'listUsers' | 'listFriends' | 'getScore' | 'getUserScores' | 'saveScore' | 'getLeaderboard'
>;

/**
 * Decode an identifier from one URL path segment
 *
 * @param segment - Encoded game ID or score type
 * @returns The decoded identifier, or null for malformed encoding
 */
function decodePathSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

/**
 * Read the submission fields supplied by the player
 *
 * @param body - Parsed JSON request body
 * @returns The user ID, score value, and game information, or null for invalid fields
 */
function parseScoreBody(body: unknown): SubmitScoreBody | null {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return null;
  const { userId, value, gameInfo } = body as Record<string, unknown>;
  if (
    (userId !== undefined && (typeof userId !== 'number' || !Number.isSafeInteger(userId) || userId < 1)) ||
    typeof value !== 'number' || !Number.isFinite(value) ||
    typeof gameInfo !== 'string'
  ) {
    return null;
  }
  return { userId, value, gameInfo };
}

function parseProfile(body: unknown): CreateUserBody | null {
  if (!body || typeof body !== 'object') return null;
  const { username, profilePicture } = body as Record<string, unknown>;
  if (typeof username !== 'string' || !username.trim() ||
      (typeof profilePicture !== 'string' && profilePicture !== null)) return null;
  return { username, profilePicture };
}

/**
 * Read an unsigned decimal integer from a query parameter
 *
 * @param value - Query text, or null for a missing parameter
 * @returns A safe integer, or null for an out-of-range value or anything other than digits
 */
function parseNonNegativeInteger(value: string | null): number | null {
  if (value === null || !/^\d+$/.test(value)) return null;
  const index = Number(value);
  return Number.isSafeInteger(index) ? index : null;
}

const parsePageIndex = parseNonNegativeInteger;

/**
 * Read the requested page bounds
 *
 * @param params - Query parameters containing start (inclusive) and end (exclusive)
 * @returns The page bounds, or null for missing, invalid, or reversed bounds
 */
function parsePagination(params: URLSearchParams): PaginationQuery | null {
  const start = parsePageIndex(params.get('start'));
  const end = parsePageIndex(params.get('end'));
  return start === null || end === null || start > end ? null : { start, end };
}

const invalidPage = { status: 400, value: { error: 'Expected whole numbers with 0 <= start <= end' } };

/**
 * Serve score submissions, standings, and record lookups under /api/v1
 *
 * @param storage - Source of user, game, and score records
 * @param registration - OAuth metadata and service identity for this installation.
 * @param authenticate - Identifies the account making the request.
 * @returns An endpoint handler that responds with 404 for unmatched routes
 */
export function createApiHandler(
  storage: ApiStorage,
  registration: ReturnType<typeof rankingRegistration>,
  authenticate: AuthenticateRequest = createAtAuthenticator(registration.service),
): EndpointHandler {
  return async (request, url) => {
    if (request.method === 'GET' && url.pathname === clientMetadataPath) {
      return { status: 200, value: registration.metadata };
    }

    if (request.method === 'POST' && url.pathname === '/api/v1/users') {
      const did = await authenticate(request);
      const profile = parseProfile(await readJsonBody(request));
      if (!profile) return { status: 400, value: { error: 'Invalid player profile' } };
      const { id, created } = await storage.findOrCreateUserByDid(did, profile);
      return {
        status: created ? 201 : 200,
        headers: { location: `/api/v1/users/${id}` },
        value: await storage.getUser(id),
      };
    }

    if (request.method === 'GET' && url.pathname === '/api/v1/users/me') {
      const id = await storage.getUserIdByDid(await authenticate(request));
      if (id === null) return { status: 404, value: { error: 'No player registered for this account' } };
      return { status: 200, value: await storage.getUser(id) };
    }

    if (request.method === 'GET' && url.pathname === '/api/v1/users/me/friends') {
      const id = await storage.getUserIdByDid(await authenticate(request));
      if (id === null) return { status: 404, value: { error: 'No player registered for this account' } };
      const page = parsePagination(url.searchParams);
      return page === null ? invalidPage : { status: 200, value: await storage.listFriends(id, page) };
    }

    const player = /^\/api\/v1\/users\/(\d+)$/.exec(url.pathname);
    if (request.method === 'GET' && player) {
      const user = await storage.getUser(Number(player[1]));
      return user ? { status: 200, value: user } : { status: 404, value: { error: 'User not found' } };
    }

    if (request.method === 'GET' && url.pathname === '/api/v1/users') {
      const page = parsePagination(url.searchParams);
      return page === null ? invalidPage : { status: 200, value: await storage.listUsers(page) };
    }

    if (request.method === 'GET' && url.pathname === '/api/v1/scores') {
      const sid = parseNonNegativeInteger(url.searchParams.get('sid'));
      if (sid === null || sid === 0) return { status: 400, value: { error: 'Expected a positive integer sid' } };
      const score = await storage.getScore(sid);
      if (score === null) return { status: 404, value: { error: 'Score not found' } };
      return { status: 200, value: score };
    }

    const [, userSegment, historyGameSegment, historyTypeSegment] = userScoresPath.exec(url.pathname) ?? [];
    if (request.method === 'GET' && userSegment && historyGameSegment) {
      const did = await authenticate(request);
      const requestedUserId = parseNonNegativeInteger(userSegment);
      if (requestedUserId === null) return { status: 400, value: { error: 'Expected an integer user ID' } };
      const playerId = await storage.getUserIdByDid(did);
      if (playerId !== requestedUserId) {
        return { status: 403, value: { error: 'You can only read your own score history' } };
      }
      const gameId = decodePathSegment(historyGameSegment);
      const type = historyTypeSegment === undefined ? undefined : decodePathSegment(historyTypeSegment);
      if (gameId === null || type === null) {
        return { status: 400, value: { error: 'Invalid game or score type' } };
      }
      if (await storage.getGame(gameId) === null) {
        return { status: 404, value: { error: 'Game not found' } };
      }
      const page = parsePagination(url.searchParams);
      if (page === null) return invalidPage;
      return { status: 200, value: await storage.getUserScores({ userId: playerId, gameId, type, ...page }) };
    }

    const [, gameSegment] = gamePath.exec(url.pathname) ?? [];
    if (request.method === 'GET' && gameSegment) {
      const gameId = decodePathSegment(gameSegment);
      if (gameId === null) return { status: 400, value: { error: 'Invalid game ID' } };
      const game = await storage.getGame(gameId);
      if (game === null) return { status: 404, value: { error: 'Game not found' } };
      return { status: 200, value: game };
    }

    const [, scoreGameSegment, typeSegment] = scorePath.exec(url.pathname) ?? [];
    if (scoreGameSegment && typeSegment && (request.method === 'GET' || request.method === 'POST')) {
      const did = request.method === 'POST' ? await authenticate(request) : undefined;
      const gameId = decodePathSegment(scoreGameSegment);
      const type = decodePathSegment(typeSegment);
      if (gameId === null || type === null || await storage.getGame(gameId) === null) {
        return { status: 400, value: { error: 'Invalid game or score type' } };
      }

      if (did !== undefined) {
        const attempt = parseScoreBody(await readJsonBody(request));
        if (attempt === null) {
          return { status: 400, value: { error: 'Invalid score submission' } };
        }
        const userId = await storage.getUserIdByDid(did);
        if (userId === null) return { status: 403, value: { error: 'Register a player before submitting scores' } };
        if (attempt.userId !== undefined && attempt.userId !== userId) {
          return { status: 403, value: { error: 'Cannot submit a score for another player' } };
        }
        const score: NewScore = { ...attempt, userId, gameId, type, submittedAt: new Date().toISOString() };
        const sid = await storage.saveScore(score);
        return {
          status: 201,
          headers: { location: `/api/v1/scores?sid=${sid}` },
          value: { ...score, sid },
        };
      }

      const gameInfo = url.searchParams.get('gameInfo');
      if (gameInfo === null) {
        return { status: 400, value: { error: 'Missing leaderboard gameInfo' } };
      }
      const page = parsePagination(url.searchParams);
      if (page === null) return invalidPage;
      const entries = await storage.getLeaderboard({ gameId, type, gameInfo, ...page });
      return { status: 200, value: entries };
    }

    return { status: 404, value: { error: 'Not found' } };
  };
}
