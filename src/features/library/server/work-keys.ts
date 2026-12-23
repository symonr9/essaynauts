import "server-only";
import { fold } from "@/server/db/query";

/** Two records of the same work: equal title and author, whatever the case, accents or spacing. */
export const plain = (words: string) => fold(words).replace(/\s+/g, " ").trim();
export const workKey = (title: string, author: string) => `${plain(title)}|${plain(author)}`;

/** An ISBN-10 and the ISBN-13 made from it name the same edition. */
export function isbnKey(isbn: string): string {
  if (isbn.length === 13) return isbn;
  const digits = `978${isbn.slice(0, 9)}`;
  const sum = [...digits].reduce((total, digit, index) => total + Number(digit) * (index % 2 ? 3 : 1), 0);
  return `${digits}${(10 - (sum % 10)) % 10}`;
}
