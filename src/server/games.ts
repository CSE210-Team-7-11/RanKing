import { demoOrder } from '../shared/demo-games.ts';
import type { ScoreComparator } from './storage/types.ts';

/** Compare elapsed seconds or moves. A lower result ranks first in each demo game. */
const lowerFirst: ScoreComparator = (a, b) => a.value - b.value;
export const comparators: ReadonlyMap<string, ScoreComparator> = new Map(demoOrder.map(id => [id, lowerFirst]));
