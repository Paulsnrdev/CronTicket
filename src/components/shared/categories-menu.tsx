"use client";

import { ChevronDownIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

// Icons arrive as rendered elements: a server component can't pass icon components to a client one.
export function CategoriesMenu({ categories }: { categories: { href: string; label: string; icon: ReactNode }[] }) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger className="flex items-center gap-1 rounded-md text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-expanded:text-foreground">
        Categories
        <ChevronDownIcon className="size-3.5" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="grid w-120 grid-cols-2 gap-0.5">
        {categories.map((category) => (
          <DropdownMenuItem key={category.href} asChild>
            <Link href={category.href}>
              {category.icon}
              {category.label}
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
