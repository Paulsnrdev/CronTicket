"use client";

import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";

const TYPE_MS = 85;
const DELETE_MS = 45;
const HOLD_MS = 2600;
const GAP_MS = 300;

// Types each word out (full stop included, so the caret always trails the text), holds it,
// deletes it and types the next. The server renders the first
// word in full, so the headline reads properly before (or without) JavaScript. Every word is also
// laid invisibly in the same grid cell: the slot is always as wide as the longest one, so the
// headline never re-wraps as words change. Screen readers get the static headline instead
// (the caller hides this from them). With reduced motion, whole words swap without typing.
export function RotatingWord({ words, className }: { words: string[]; className?: string }) {
  const [text, setText] = useState(`${words[0]}.`);
  const [typing, setTyping] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let index = 0;
    const phrase = () => `${words[index]}.`;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const swap = () => {
        index = (index + 1) % words.length;
        setText(phrase());
        timer = setTimeout(swap, HOLD_MS);
      };
      timer = setTimeout(swap, HOLD_MS);
      return () => clearTimeout(timer);
    }

    const erase = (length: number) => {
      setTyping(true);
      setText(phrase().slice(0, length));
      if (length > 0) {
        timer = setTimeout(() => erase(length - 1), DELETE_MS);
        return;
      }
      index = (index + 1) % words.length;
      timer = setTimeout(() => type(1), GAP_MS);
    };
    const type = (length: number) => {
      setText(phrase().slice(0, length));
      if (length < phrase().length) {
        timer = setTimeout(() => type(length + 1), TYPE_MS);
        return;
      }
      setTyping(false);
      timer = setTimeout(() => erase(length - 1), HOLD_MS);
    };

    timer = setTimeout(() => erase(phrase().length - 1), HOLD_MS);
    return () => clearTimeout(timer);
  }, [words]);

  return (
    <span className={cn("inline-grid whitespace-nowrap", className)}>
      {words.map((word) => (
        <span key={word} className="invisible col-start-1 row-start-1">
          {word}.
          <Caret />
        </span>
      ))}
      <span className="col-start-1 row-start-1">
        {text}
        <Caret blink={!typing} />
      </span>
    </span>
  );
}

function Caret({ blink = false }: { blink?: boolean }) {
  return <span className={cn("ml-1.5 inline-block h-[0.8em] w-0.5 bg-current align-baseline", blink && "typewriter-caret")} />;
}
