import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <section className="p-4">
      <h1 className="text-xl font-bold">Page not found</h1>
      <p className="mt-2 text-zinc-600 dark:text-zinc-400">
        This page doesn’t exist.{' '}
        <Link to="/" className="text-sky-600 underline hover:no-underline dark:text-sky-400">
          Go home
        </Link>
      </p>
    </section>
  );
}
