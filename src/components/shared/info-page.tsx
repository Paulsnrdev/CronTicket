import type { ReactNode } from "react";

// The layout shared by the plain-text pages: About, Help, Contact, Terms, Privacy, Refund policy.
export function InfoPage({ title, intro, updated, children }: { title: string; intro: ReactNode; updated?: string; children: ReactNode }) {
  return (
    <article className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-4 py-12 sm:px-6">
      <header className="flex flex-col gap-3">
        <h1 className="text-3xl font-extrabold sm:text-4xl">{title}</h1>
        {updated && <p className="text-sm text-muted-foreground">Last updated {updated}</p>}
        <div className="text-lg text-muted-foreground">{intro}</div>
      </header>
      {children}
    </article>
  );
}

export function InfoSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-heading`} className="flex flex-col gap-3 [&_a]:font-medium [&_a]:text-primary [&_a]:hover:underline">
      <h2 id={`${id}-heading`} className="text-xl font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function InfoList({ children }: { children: ReactNode }) {
  return <ul className="flex list-disc flex-col gap-1.5 pl-5">{children}</ul>;
}
