import type { ReactNode } from "react";

// The layout shared by the plain-text pages: About, Help, Contact, Terms, Privacy, Refund policy.
export function InfoPage({ title, intro, updated, children }: { title: string; intro: ReactNode; updated?: string; children: ReactNode }) {
  return (
    <article className="page-container grid gap-12 py-12 sm:py-16 lg:grid-cols-12">
      <header className="flex flex-col gap-4 lg:col-span-4">
        <h1 className="display text-5xl sm:text-6xl">{title}</h1>
        {updated && <p className="eyebrow text-muted-foreground">Last updated {updated}</p>}
      </header>
      <div className="flex max-w-2xl flex-col gap-10 lg:col-span-7 lg:col-start-6">
        <div className="text-xl leading-relaxed text-pretty">{intro}</div>
        {children}
      </div>
    </article>
  );
}

export function InfoSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section
      aria-labelledby={`${id}-heading`}
      className="flex scroll-mt-24 flex-col gap-3 border-t pt-6 leading-relaxed text-foreground/90 [&_a]:font-medium [&_a]:text-primary [&_a]:hover:underline"
    >
      <h2 id={`${id}-heading`} className="text-lg font-semibold text-foreground">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function InfoList({ children }: { children: ReactNode }) {
  return <ul className="flex list-disc flex-col gap-1.5 pl-5">{children}</ul>;
}
