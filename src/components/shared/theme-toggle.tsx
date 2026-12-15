"use client";

import { MoonIcon, SunIcon } from "lucide-react";
import { useTheme } from "next-themes";

import { Button } from "@/components/ui/button";

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();

  // Icons follow the class on <html>, not `dark:`, because this button also sits inside dark
  // sections (the footer) while the page itself is light. The first render matches the server.
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Toggle dark mode"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      <SunIcon className="hidden [html.dark_&]:block" />
      <MoonIcon className="[html.dark_&]:hidden" />
    </Button>
  );
}
