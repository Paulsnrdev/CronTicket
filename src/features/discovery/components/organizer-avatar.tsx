import Image from "next/image";
import { cn } from "cn";

// Logo if uploaded, otherwise the organizer's initials.
export function OrganizerAvatar({
  name,
  logoUrl,
  size = "md",
}: {
  name: string;
  logoUrl: string | null;
  size?: "md" | "lg";
}) {
  const box = size === "lg" ? "size-20 text-2xl" : "size-12 text-base";
  if (logoUrl) {
    return (
      <Image
        src={logoUrl}
        alt=""
        width={size === "lg" ? 80 : 48}
        height={size === "lg" ? 80 : 48}
        className={cn("shrink-0 rounded-full object-cover", box)}
      />
    );
  }

  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full bg-primary font-heading font-bold text-primary-foreground",
        box,
      )}
      aria-hidden
    >
      {initials}
    </span>
  );
}
