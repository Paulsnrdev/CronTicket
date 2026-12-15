"use client";

import { CopyIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

import { embedUrl, type EmbedTheme } from "../theme";

const CHOICES: { value: EmbedTheme; label: string }[] = [
  { value: "auto", label: "Match the visitor's device" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

// The code an organizer pastes into their own site, with a live preview of the ticket box.
export function EmbedSnippet({ appUrl, eventSlug }: { appUrl: string; eventSlug: string }) {
  const [theme, setTheme] = useState<EmbedTheme>("auto");
  const themeAttribute = theme === "auto" ? "" : ` data-theme="${theme}"`;
  const code = `<div data-cronticket-event="${eventSlug}"${themeAttribute}></div>\n<script src="${appUrl}/embed.js" async></script>`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      toast.success("Code copied.");
    } catch {
      toast.error("Couldn't copy the code. Select it and copy it yourself.");
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Colours</legend>
        {CHOICES.map((choice) => (
          <div key={choice.value} className="flex items-center gap-2">
            <input
              type="radio"
              id={`theme-${choice.value}`}
              name="theme"
              value={choice.value}
              checked={theme === choice.value}
              onChange={() => setTheme(choice.value)}
              className="size-4 accent-primary"
            />
            <Label htmlFor={`theme-${choice.value}`} className="font-normal">
              {choice.label}
            </Label>
          </div>
        ))}
      </fieldset>

      <div className="flex flex-col gap-2">
        <Label htmlFor="embed-code">Code for your website</Label>
        <Textarea
          id="embed-code"
          readOnly
          rows={3}
          value={code}
          onFocus={(event) => event.currentTarget.select()}
          className="resize-none bg-muted font-mono text-xs"
        />
        <Button type="button" onClick={copy} className="self-start">
          <CopyIcon aria-hidden />
          Copy code
        </Button>
        <p className="text-sm text-muted-foreground">
          Paste it into your website where the tickets should appear. Most website builders call this an &quot;HTML&quot; or
          &quot;Embed code&quot; block.
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <h2 className="text-sm font-medium">Preview</h2>
        <iframe
          key={theme}
          src={embedUrl(`/embed/${eventSlug}`, theme)}
          title="Preview of your ticket box"
          className="h-[560px] w-full max-w-[560px] rounded-xl border bg-card"
        />
      </div>
    </div>
  );
}
