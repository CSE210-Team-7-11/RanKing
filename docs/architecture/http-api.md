# HTTP API

The frontend submits scores and retrieves standings through the HTTP API. The API also provides access to user and game records.

## Routes
![Image representation of the table below, showing the routes as a tree.](../images/http-api-routes.svg)

`<id>`, `<gid>`, and `<type>` are placeholders for a user ID, game ID, and game-defined score type. Dashed arrows lead to optional segments. The solid arrow after `friends` marks a required player ID. A request must include every segment leading to its endpoint.

| Route | GET | POST | PUT | PATCH | DELETE |
| --- | --- | --- | --- | --- | --- |
| `/scores[/<gid>]` | Yes | - | - | - | - |
| `/scores/<gid>/<type>` | Yes | Yes | - | - | Yes |
| `/scores/<gid>/<type>/friends` | Yes | - | - | - | - |
| `/users[/<id>]` | Yes | Yes | - | Yes | Yes |
| `/users/<id>/<gid>` | Yes | Yes | - | - | Yes |
| `/users/<id>/<gid>/<type>` | Yes | - | - | - | Yes |
| `/users/me` | Yes | - | - | - | - |
| `/users/me/friends` | Yes | - | - | - | - |
| `/friends/<id>` | Yes | Yes | - | - | - |
| `/games[/<gid>]` | Yes | Yes | - | - | Yes |
| `/games/<gid>/reviews` | Yes | - | - | - | - |

To identify the player on a protected HTTP request, request a service token from their AT account provider. Use the ranking API's service DID as `aud` and `app.ranking.account.signIn` as `lxm`. Send the token to the HTTP endpoint in the `Authorization: Bearer <token>` header.

The server returns `401 Unauthorized` if the token is missing or invalid. If it cannot reach the identity service to check the token, it returns `503 Service Unavailable`.

## Score endpoints

[ADR-0015](../decisions/0015-multiple-scores-per-game.md)

Note that wherever I say "Response", this is the *expected* response.

11/24/2026: In order to make translating the existing API simpler, error types are not yet defined. NVPTODO: Define after MVP

### `GET /api/v1/scores`

- Query: [ScoreLookupQuery](../../src/shared/http-api.ts).
- Response: `200 OK` with [Score](../../src/shared/scores.ts).

Returns the score identified by `sid`. Returns `404 Not Found` if that score does not exist.

Query parameters:

- `sid`: Required server-assigned integer score ID.

```sh
curl 'http://127.0.0.1:3000/api/v1/scores?sid=123'
```

### `GET /api/v1/scores/<gid>`

- Path: [GamePath](../../src/shared/http-api.ts).
- Query: [LeaderboardQueryParameters](../../src/shared/http-api.ts).
- Response: `200 OK` with [GameLeaderboardsResponse](../../src/shared/http-api.ts).

Returns standings keyed by score type so the frontend can preload them. Each type's standings contain one entry per player, using their best score for the requested game instance. The game's comparison function orders each set from best to worst, with ties in either order. Entries contain the score and user record.

Query parameters:

- `gameInfo`: Game instance to retrieve scores for. Sudoku uses its puzzle date in `YYYY-MM-DD` format.
- `start`: Zero-based index of the first entry in each type's standings, inclusive.
- `end`: Index at which to stop in each type's standings, exclusive.

Both indices must be non-negative integers with `start <= end`. The range applies separately to each type after filtering and ranking. A type with fewer matching entries returns only those available within the range.

For example, this request retrieves up to ten entries per score type for a Sudoku puzzle from the local server.

```sh
curl 'http://127.0.0.1:3000/api/v1/scores/sudoku?gameInfo=2026-11-24&start=0&end=10'
```

### `GET /api/v1/scores/<gid>/<type>`

- Path: [GameScoreTypePath](../../src/shared/http-api.ts).
- Query: [LeaderboardQueryParameters](../../src/shared/http-api.ts).
- Response: `200 OK` with [LeaderboardResponse](../../src/shared/scores.ts).

Returns `LeaderboardResponse` (`LeaderboardEntry[]`) for the specified game and score type. Each player appears once, with their best score for the requested game instance. The game's comparison function orders entries from best to worst, with ties in either order. Each entry contains the score and user record.

Query parameters:

- `gameInfo`: Game instance to retrieve scores for. Sudoku uses its puzzle date in `YYYY-MM-DD` format.
- `start`: Zero-based index of the first entry, inclusive.
- `end`: Index at which to stop, exclusive.

Both indices must be non-negative integers with `start <= end`. The range applies after filtering and ranking, and returns fewer entries if the leaderboard ends before `end`.

### `GET /api/v1/scores/<gid>/<type>/friends`

Returns the signed-in player's standings among their accepted friends. Supply `gameInfo`, `start` (inclusive) and `end` (exclusive). The server selects the player and their friends before ranking and paging the results.

### `POST /api/v1/scores/<gid>/<type>`

- Path: [GameScoreTypePath](../../src/shared/http-api.ts).
- Body: [SubmitScoreBody](../../src/shared/http-api.ts).
- Response: `201 Created` with the stored [Score](../../src/shared/scores.ts), including its assigned `sid`.
- `Location`: `/api/v1/scores?sid=<sid>`.

Stores an attempt for the signed-in player. The body contains `value` and `gameInfo`. The server assigns the score ID and submission time. If the player has no profile or supplies another player's `userId`, the server returns `403 Forbidden`.

### `DELETE /api/v1/scores/<gid>/<type>`

- Path: [GameScoreTypePath](../../src/shared/http-api.ts).
- Query: [ScoreLookupQuery](../../src/shared/http-api.ts).
- Response: `204 No Content`, with no response body.

Deletes the score identified by `sid`. The score must belong to the game and score type in the path, and the caller must have permission to delete its owner's score.

Query parameters:

- `sid`: Required server-assigned integer score ID.

## User endpoints

### `GET /api/v1/users`

- Query: [PaginationQuery](../../src/shared/pagination.ts).
- Response: `200 OK` with [UserListResponse](../../src/shared/http-api.ts).

Returns `User[]`, containing the requested page of users.

Query parameters:

- `start`: Zero-based index of the first entry, inclusive.
- `end`: Index at which to stop, exclusive.

Both indices must be non-negative integers with `start <= end`. The range applies after filtering and ordering, and returns fewer entries if the collection ends before `end`.

### `POST /api/v1/users`

- Body: [CreateUserBody](../../src/shared/http-api.ts).
- Response: `201 Created` with [User](../../src/shared/scores.ts).
- `Location`: `/api/v1/users/<id>`.

Creates a player profile for the signed-in AT account. If the player signs up again with the same account, the server returns their existing profile with `200 OK`.

### `GET /api/v1/users/me`

- Response: `200 OK` with [User](../../src/shared/scores.ts).

Looks up the player's profile by AT account. If the player hasn't signed up, the server returns `404 Not Found`.

### `GET /api/v1/users/me/friends`

- Query: [PaginationQuery](../../src/shared/pagination.ts).
- Response: `200 OK` with [UserListResponse](../../src/shared/http-api.ts).

Returns the signed-in player's accepted friends in ascending player ID order. Supply `start` (inclusive) and `end` (exclusive). An empty page returns `[]`. If the account has no player profile, the server returns `404 Not Found`.

Use `status=incoming` for requests the player has received or `status=outgoing` for requests they have sent. Both return a [FriendRequestPage](../../src/shared/http-api.ts). Each entry in `users` includes the player profile and `requestId`. The `total` counts all pending requests in that direction.

### `GET /api/v1/friends/<id>`

Returns the signed-in player's relationship to the specified player. The `status` field is `none`, `incoming`, `outgoing` or `accepted`. Pending requests include a `requestId`.

### `POST /api/v1/friends/<id>`

Send `{"action":"request"}` to request a friendship. The recipient replies at the sender's ID with `{"action":"accept","requestId":"..."}` or `{"action":"decline","requestId":"..."}`. Use the ID from the invitation shown to the recipient. The response gives the updated `status`. Accepting adds each player to the other's friends list.

Requests expire after seven days. A sender may have 25 pending requests. At that limit, the server returns `429`. After a decline, the sender must wait 24 hours to ask that player again.

The server returns `400` for a self-request or missing decision ID, `404` for an unknown player and `409` for a duplicate, a request during the waiting period or a decision on a stale invitation.

### `GET /api/v1/users/<id>`

- Path: [UserPath](../../src/shared/http-api.ts).
- Response: `200 OK` with [User](../../src/shared/scores.ts).

Returns the specified user's record as `User`.

### `PATCH /api/v1/users/<id>`

- Path: [UserPath](../../src/shared/http-api.ts).
- Body: [UpdateUserBody](../../src/shared/http-api.ts).
- Response: `200 OK` with the updated [User](../../src/shared/scores.ts).

Updates the supplied user fields. Requires permission to modify that user's data.

### `DELETE /api/v1/users/<id>`

- Path: [UserPath](../../src/shared/http-api.ts).
- Response: `204 No Content`, with no response body.

Deletes the specified user record. Requires permission to delete that user's data.

### `GET /api/v1/users/<id>/<gid>`

- Path: [UserGamePath](../../src/shared/http-api.ts).
- Query: [PaginationQuery](../../src/shared/pagination.ts).
- Response: `200 OK` with [UserScoresResponse](../../src/shared/http-api.ts).

Returns `Score[]`, containing the requested page of the player's scores for the game, newest first.
The caller must be signed in. The API returns `403 Forbidden` if the account has no player profile or requests a different player ID. An unknown game returns `404 Not Found`.

Query parameters:

- `start`: Zero-based index of the first entry, inclusive.
- `end`: Index at which to stop, exclusive.

Both indices must be non-negative integers with `start <= end`. The range applies after filtering and ordering, and returns fewer entries if the collection ends before `end`.

### `POST /api/v1/users/<id>/<gid>`

- Path: [UserGamePath](../../src/shared/http-api.ts).
- Body: [SubmitUserScoreBody](../../src/shared/http-api.ts).
- Response: `201 Created` with the stored [Score](../../src/shared/scores.ts), including its assigned `sid`.
- `Location`: `/api/v1/scores?sid=<sid>`.

Submits one score for the specified player and game. The body contains `type`, `value`, and `gameInfo`. The server assigns `sid` and the submission timestamp and preserves earlier attempts.

### `DELETE /api/v1/users/<id>/<gid>`

- Path: [UserGamePath](../../src/shared/http-api.ts).
- Query: [ScoreLookupQuery](../../src/shared/http-api.ts).
- Response: `204 No Content`, with no response body.

Deletes the score identified by `sid`. The score must belong to the player and game in the path, and the caller must have permission to delete that player's score.

Query parameters:

- `sid`: Required server-assigned integer score ID.

### `GET /api/v1/users/<id>/<gid>/<type>`

- Path: [UserGameScoreTypePath](../../src/shared/http-api.ts).
- Query: [PaginationQuery](../../src/shared/pagination.ts).
- Response: `200 OK` with [UserScoresResponse](../../src/shared/http-api.ts).

Returns `Score[]`, containing the requested page of the player's scores for the game and score type, newest first.
The same authentication and player ownership checks apply as for the game-wide history.

Query parameters:

- `start`: Zero-based index of the first entry, inclusive.
- `end`: Index at which to stop, exclusive.

Both indices must be non-negative integers with `start <= end`. The range applies after filtering and ordering, and returns fewer entries if the collection ends before `end`.

### `DELETE /api/v1/users/<id>/<gid>/<type>`

- Path: [UserGameScoreTypePath](../../src/shared/http-api.ts).
- Query: [ScoreLookupQuery](../../src/shared/http-api.ts).
- Response: `204 No Content`, with no response body.

Deletes the score identified by `sid`. The score must belong to the player, game, and score type in the path, and the caller must have permission to delete that player's score.

Query parameters:

- `sid`: Required server-assigned integer score ID.

## Game endpoints

### `GET /api/v1/games`

- Query: [PaginationQuery](../../src/shared/pagination.ts).
- Response: `200 OK` with [GameListResponse](../../src/shared/http-api.ts).

Returns a page of [CatalogGame](../../src/shared/games.ts) records in game ID order. Each listing includes the title, author, cover URI, description, tags, score type and average rating. The rating is `null` until the first review. Both page bounds are required. Ranges over 100 games return `400`.

Query parameters:

- `start`: Zero-based index of the first entry, inclusive.
- `end`: Index at which to stop, exclusive.

Both indices must be non-negative integers with `start <= end`. The range applies after filtering and ordering, and returns fewer entries if the collection ends before `end`.

### `POST /api/v1/games`

- Body: [CreateGameBody](../../src/shared/http-api.ts).
- Response: `201 Created` with [Game](../../src/shared/games.ts).
- `Location`: `/api/v1/games/<gid>`.

Creates a game record. Restricted to developers.

### `GET /api/v1/games/<gid>`

- Path: [GamePath](../../src/shared/http-api.ts).
- Response: `200 OK` with [Game](../../src/shared/games.ts).

Returns the game record, including the entry point to load in its iframe.

- `id`: Game ID.
- `uri`: Game entry-point URI to assign to the iframe's `src`.

Listed games also include their catalog fields and plain text instructions in `howToPlay`.

### `GET /api/v1/games/<gid>/reviews`

- Query: [PaginationQuery](../../src/shared/pagination.ts).
- Response: `200 OK` with [GameReview](../../src/shared/games.ts) records, newest first.

Supply both `start` (zero-based, inclusive) and `end` (exclusive). The server returns `400` for missing or invalid bounds. Both must be non-negative integers with `start <= end` and at most 100 reviews per page.

Each review includes the author's username, rating and text. A game with no reviews returns `[]`. An unknown game returns `404 Not Found`.

### `DELETE /api/v1/games/<gid>`

- Path: [GamePath](../../src/shared/http-api.ts).
- Response: `204 No Content`, with no response body.

Deletes the specified game record. Restricted to developers.

## Request validation

Error responses use [ApiError](../../src/shared/http-api.ts), with a message in the `error` field.

The HTTP layer checks the submission's structure and field types. Games define the meaning of score values and `gameInfo`. Checks that interpret those values belong to game-provided handlers, as described in the [validation boundary](ranking-and-storage.md#game-rules-and-validation-boundary).
