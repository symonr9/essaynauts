import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import type { z } from "zod";
import { stopped } from "@/features/answers/server/providers";
import { readAnswers } from "@/features/answers/server/settings";
import { importSource } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import type { App } from "@/server/platform/app";
import {
  isComing,
  type OpenedReview,
  type Proposal,
  type reviewInput,
  type sortInput,
} from "../shared/import";
import { MOST_REVIEWS } from "../shared/sources";
import { type Book, booksOf, isSaved, knownNotes, matched, reviewMoved, savedTexts, titleOf } from "./import";
import { withKnown } from "../shared/questions";
import { giveBack, readHabits, saveHabits, takeText } from "./drafts";
import { isStoppedEarly, listSources, readerOf, sortAlone } from "./runs";
import { gone, own } from "./sources";

/** Save a paste and sort it. The answer comes when it is sorted, and the work goes on when nobody waits for it. */
export async function startReview(
  app: App,
  input: z.output<typeof sortInput>,
  request: Request,
): Promise<Proposal & { id: string }> {
  if (listSources(app).reviews.length >= MOST_REVIEWS) {
    throw new AppError(
      "reviews_full",
      409,
      `You have ${MOST_REVIEWS} imports in progress. Finish or delete one first.`,
    );
  }
  const id = input.id ?? randomUUID();
  const settings = readAnswers(app);
  const sorting = input.isPlain || settings.provider === "off" ? "plain" : readerOf(settings);
  if (isStoppedEarly(app, id)) throw stopped();
  await app.write((tx) => {
    if (tx.select({ id: importSource.id }).from(importSource).where(eq(importSource.id, id)).get()) {
      throw new AppError("already_sorting", 409, "These notes are being sorted already.");
    }
    tx.insert(importSource)
      .values({
        id,
        ownerId: app.ownerId,
        isAlone: true,
        place: 0,
        title: titleOf({ works: [], notes: [], by: "" }, input.text),
        person: "",
        show: "",
        medium: null,
        text: input.text,
        lines: 0,
        state: "waiting",
        sorting,
        bookId: input.bookId,
        createdAt: app.timestamp(),
      })
      .run();
    // From here on the paste is in one place only, whatever happens to the page or the app.
    takeText(app, tx, input.text);
  });
  try {
    return { ...(await sortAlone(app, id)), id };
  } catch (error) {
    // The page says what went wrong and shows the text again. When it is gone, or another tab has filled the box, the
    // paste waits in the list with the reason.
    if (!request.signal.aborted) {
      await app.write((tx) => {
        const isLeft = and(own(app, id), ne(importSource.state, "sorted"));
        if (!tx.select({ id: importSource.id }).from(importSource).where(isLeft).get()) return;
        if (giveBack(app, tx, input.text, input.bookId)) tx.delete(importSource).where(isLeft).run();
      });
      app.library.forget();
    }
    throw error;
  }
}

/**
 * What one became, with the reader's changes. Works and words are looked up again, because another review may have added
 * them since. From now on only this tab can change it.
 */
export async function openReview(app: App, id: string, editor: string): Promise<OpenedReview> {
  const row = await app.write((tx) => {
    const found = tx.select().from(importSource).where(own(app, id)).get();
    if (!found?.proposal) throw gone();
    tx.update(importSource).set({ editor }).where(own(app, id)).run();
    return found;
  });
  const isSameTab = row.editor === editor;
  const stored = JSON.parse(row.proposal!) as Proposal;
  // Another source has answered some of its questions since.
  const proposal = row.isAlone ? stored : withKnown(stored, readHabits(app));
  const books = booksOf(app);
  const saved = savedTexts(app);
  return {
    proposal: {
      ...proposal,
      works: proposal.works.map((work) => ({ ...work, ...found(books, work) })),
      notes: proposal.notes.map((one) =>
        isComing(one) && !one.isIn && isSaved(saved, one) ? { ...one, out: "saved" as const } : one,
      ),
    },
    text: row.isAlone ? row.text : "",
    added: row.added,
    isSameTab,
  };
}

/** The reader may have chosen a book by another name, so that choice comes before a search by title. */
function found(books: Book[], work: Proposal["works"][number]): Pick<Proposal["works"][number], "book"> {
  const chosen = work.book && books.find(({ id }) => id === work.book!.id);
  // The reader has seen the medium by now, so a film is not taken for the book of the same name.
  const alike = books.filter(({ medium }) => medium === work.medium);
  if (!chosen) return { book: matched(alike, work).book };
  const { id, title, author, medium, form } = chosen;
  return { book: { id, title, author, medium, ...(form && { form }) } };
}

/** Keep the reader's changes. */
export async function saveReview(
  app: App,
  id: string,
  { editor, proposal, habits }: z.output<typeof reviewInput>,
): Promise<{ notes: number }> {
  return app.write((tx) => {
    const row = tx
      .select({ editor: importSource.editor, state: importSource.state, isAlone: importSource.isAlone })
      .from(importSource)
      .where(own(app, id))
      .get();
    if (row?.state !== "sorted") throw gone();
    if (row.editor !== editor) throw reviewMoved();
    // The page may not know yet that some were added, because the answer never reached it.
    const known = knownNotes(
      app,
      tx,
      proposal.notes.map((one) => one.id),
    );
    const left = proposal.notes.filter((one) => !known.has(one.id));
    const notes = left.filter(isComing).length;
    tx.update(importSource)
      .set({ proposal: JSON.stringify({ ...proposal, notes: left }), notes })
      .where(own(app, id))
      .run();
    if (habits && !row.isAlone) saveHabits(app, tx, habits);
    return { notes };
  });
}
