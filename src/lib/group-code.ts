import { randomInt } from "node:crypto";

// No 0/o, 1/i/l: the code is read aloud and typed from a message.
const ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";
export const GROUP_CODE_LENGTH = 8;

/**
 * The address of a group in the URL (`groups.slug`, MG-4). Random and unrelated to the name, so a
 * rename never leaves it stale, the name does not travel in shared links, and a deleted group's
 * address is not handed to the next group with the same name.
 */
export function newGroupCode(): string {
  let code = "";
  for (let i = 0; i < GROUP_CODE_LENGTH; i++) {
    code += ALPHABET[randomInt(ALPHABET.length)];
  }
  return code;
}
