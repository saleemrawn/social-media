export const PAGE_LIMIT_DEFAULT = 20;
export const PAGE_LIMIT_MAX = 50;

export interface Paginated<T> {
  items: T[];
  nextCursor: string | null;
}
