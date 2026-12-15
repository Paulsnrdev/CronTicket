import type { ReactNode } from "react";

// The heading and form of each sign-in page. No box around it: the page is the surface.
export function AuthCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-3">
        <h1 className="display text-5xl">{title}</h1>
        {description && <p className="text-pretty text-muted-foreground">{description}</p>}
      </header>
      {children}
    </div>
  );
}
