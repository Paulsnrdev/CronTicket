import { randomInt } from "node:crypto";

// Crockford base32 without 0/O, 1/I/L and U: nothing a buyer could misread when typing a code
// from a screen or a printout.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ";

export function randomCode(length: number): string {
  let code = "";
  for (let i = 0; i < length; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return code;
}
