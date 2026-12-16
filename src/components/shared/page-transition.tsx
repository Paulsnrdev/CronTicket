import { ViewTransition, type ReactNode } from "react";

// Used as the template of each area (public pages, account, organizer, admin, sign-in): templates
// remount on navigation, so the old page fades out and the new one rises in (app/motion.css).
// default="none" keeps form submissions, refreshes and streamed sections from animating the page.
// Browsers without the View Transitions API just swap pages, as before.
export function PageTransition({ children }: { children: ReactNode }) {
  return (
    <ViewTransition enter="page-enter" exit="page-exit" default="none">
      {children}
    </ViewTransition>
  );
}
