/** Stands in for a page until its build step (B2+) replaces the route element. */
export function PlaceholderPage({ title }: { title: string }) {
  return (
    <section className="p-4">
      <h1 className="text-xl font-bold">{title}</h1>
      <p className="mt-2 text-zinc-600 dark:text-zinc-400">Coming soon.</p>
    </section>
  );
}
