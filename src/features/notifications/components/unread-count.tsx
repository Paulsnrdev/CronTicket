// A small count pill for links that lead to unread notifications.
export function UnreadCount({ count }: { count: number }) {
  return (
    <span className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground">
      <span aria-hidden>{count > 9 ? "9+" : count}</span>
      <span className="sr-only">
        , {count} unread {count === 1 ? "notification" : "notifications"}
      </span>
    </span>
  );
}
