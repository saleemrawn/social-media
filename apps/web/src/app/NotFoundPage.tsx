import { Link } from 'react-router';
import { PAGE_TITLE } from '@/shared/ui';

export function NotFoundPage() {
  return (
    <section className="px-2 py-3">
      <h1 className={PAGE_TITLE}>Page not found</h1>
      <p className="mt-2 text-ink-muted">
        This page doesn’t exist.{' '}
        <Link to="/" className="text-accent underline hover:no-underline">
          Go home
        </Link>
      </p>
    </section>
  );
}
