import { PAGE_LIMIT_DEFAULT, PAGE_LIMIT_MAX, type Paginated } from '@odin/shared';
import { query } from 'express-validator';

const LIMIT_MESSAGE = `Limit must be between 1 and ${PAGE_LIMIT_MAX}`;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A position in a list ordered by `(createdAt, id)`; the id breaks ties between equal times. */
export interface Cursor {
  readonly createdAt: Date;
  readonly id: string;
}

export type SortDirection = 'asc' | 'desc';

/** What `paginationValidators` leaves in `matchedData` (spec section 7: `?cursor=&limit=`). */
export interface PageParams {
  cursor?: Cursor;
  limit?: number;
}

export interface PageQuery {
  readonly cursor: Cursor | null;
  readonly limit: number;
}

type Bound<T> = { lt: T } | { gt: T };

/**
 * The column that breaks `createdAt` ties: `id` by default. Tables without one (such as `Follow`)
 * name another unique-per-list column, and the cursor's `id` then holds that column's value.
 */
type Tiebreaker = string;

/** A Prisma `where` fragment for any model with `createdAt` and a tiebreaker column. */
export interface KeysetWhere<K extends Tiebreaker = 'id'> {
  OR?: [{ createdAt: Bound<Date> }, { createdAt: Date } & Record<K, Bound<string>>];
}

export function encodeCursor(cursor: Cursor): string {
  const json = JSON.stringify({ createdAt: cursor.createdAt.toISOString(), id: cursor.id });
  return Buffer.from(json).toString('base64url');
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

/** The position an opaque cursor names, or null when it was not made by `encodeCursor`. */
export function decodeCursor(value: string): Cursor | null {
  const parsed = parseJson(value);
  if (typeof parsed !== 'object' || parsed === null) return null;
  if (!('createdAt' in parsed) || !('id' in parsed)) return null;
  const { createdAt, id } = parsed;
  if (typeof createdAt !== 'string' || typeof id !== 'string' || !UUID_PATTERN.test(id)) {
    return null;
  }
  const date = new Date(createdAt);
  return Number.isNaN(date.getTime()) ? null : { createdAt: date, id };
}

function bound<T>(direction: SortDirection, value: T): Bound<T> {
  return direction === 'desc' ? { lt: value } : { gt: value };
}

/** Rows strictly after `cursor` in the given order; no filter on the first page. */
export function keysetWhere<K extends Tiebreaker = 'id'>(
  cursor: Cursor | null,
  direction: SortDirection,
  tiebreaker: K = 'id' as K,
): KeysetWhere<NoInfer<K>> {
  if (!cursor) return {};
  // A computed key widens to `string`, so the tie-break clause needs its type restated.
  const tie = { createdAt: cursor.createdAt, [tiebreaker]: bound(direction, cursor.id) } as {
    createdAt: Date;
  } & Record<K, Bound<string>>;
  return { OR: [{ createdAt: bound(direction, cursor.createdAt) }, tie] };
}

export function keysetOrderBy<K extends Tiebreaker = 'id'>(
  direction: SortDirection,
  tiebreaker: K = 'id' as K,
): [{ createdAt: SortDirection }, Record<NoInfer<K>, SortDirection>] {
  return [{ createdAt: direction }, { [tiebreaker]: direction } as Record<K, SortDirection>];
}

/**
 * Builds a page from rows fetched with `take: limit + 1`: the extra row only proves that another
 * page exists, and the cursor points at the last row actually returned.
 */
export function toPage<Row extends Cursor, Item>(
  rows: readonly Row[],
  limit: number,
  toItem: (row: Row) => Item,
): Paginated<Item> {
  const pageRows = rows.slice(0, limit);
  const last = pageRows.at(-1);
  const hasMore = rows.length > limit;
  return {
    items: pageRows.map(toItem),
    nextCursor: hasMore && last ? encodeCursor(last) : null,
  };
}

/** `?cursor=&limit=` for every list endpoint; a bad value fails with 400 VALIDATION_ERROR. */
export const paginationValidators = [
  // A repeated query parameter arrives as an array; each must appear at most once.
  query('cursor')
    .optional()
    .not()
    .isArray()
    .withMessage('Invalid cursor')
    .bail()
    .isString()
    .custom((value: string) => decodeCursor(value) !== null)
    .withMessage('Invalid cursor')
    .bail()
    .customSanitizer((value: string) => decodeCursor(value)),
  query('limit')
    .optional()
    .not()
    .isArray()
    .withMessage(LIMIT_MESSAGE)
    .bail()
    .isInt({ min: 1, max: PAGE_LIMIT_MAX })
    .withMessage(LIMIT_MESSAGE)
    .bail()
    .toInt(),
];

export function pageQuery(params: PageParams): PageQuery {
  return { cursor: params.cursor ?? null, limit: params.limit ?? PAGE_LIMIT_DEFAULT };
}
