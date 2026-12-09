import type { SubmitScoreBody } from '../../src/shared/http-api.ts';

export const guestKey = 'ranking-guest-times';
export type GuestTime = SubmitScoreBody & { gameId?: string; type?: string; submittedAt: string };

export function guestTimes(): GuestTime[] {
  return JSON.parse(localStorage.getItem(guestKey) ?? '[]');
}

export function formatScore(type: string, value: number): string {
  if (type !== 'solve-time') return String(value);
  const minutes = Math.floor(value / 60);
  return String(minutes).padStart(2, '0') + ':' + String(value % 60).padStart(2, '0');
}
