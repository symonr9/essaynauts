import "server-only";
import { and, asc, eq, isNotNull, isNull } from "drizzle-orm";
import { readImage } from "@/features/essays/server/images";
import { getEssay } from "@/features/essays/server/essays";
import { checkCitations } from "@/features/essays/shared/citations";
import { type DocNode, imageNames } from "@/features/essays/shared/document";
import { displayTitle } from "@/features/essays/shared/essays";
import { asDoc, exportMarkdown, toMarkdown } from "@/features/essays/shared/markdown";
import { shownDate, shownDay } from "@/features/library/shared/dates";
import { formOf, kindName, readFacts, wordsFor } from "@/features/library/shared/media";
import { readNote } from "@/features/notes/server/notes";
import { kindLabel, type Note } from "@/features/notes/shared/notes";
import { isOpen, planetName } from "@/features/worlds/server/planets";
import { shownSpecies } from "@/features/worlds/server/worlds";
import {
  bond,
  book,
  connection,
  essay,
  note,
  planet,
  planetSource,
  specimen,
  specimenForm,
  wonder,
} from "@/server/db/schema";
import { AppError } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { zip, type ZipEntry } from "@/server/zip";
import { DECISIONS, type Linkable, type Reflection } from "../shared/connections";
import { listReflections } from "./reflections";

/** The ZIP is built in memory, so bound it. A larger library needs a backup, which is a later feature. */
const MAX_BYTES = 200 * 1024 * 1024;
const FORMAT = { format: "essaynauts-writing", version: 2 };

const text = (value: string): DocNode[] =>
  value
    .split("\n")
    .flatMap((line, index): DocNode[] => [
      ...(index ? [{ type: "hardBreak" }] : []),
      ...(line ? [{ type: "text", text: line }] : []),
    ]);
const paragraphs = (value: string): DocNode[] =>
  value
    .split(/\n{2,}/)
    .filter((part) => part.trim())
    // A line break at the edge of a paragraph would become a visible mark in Markdown.
    .map((part) => ({ type: "paragraph", content: text(part.replace(/^\n+|\n+$/g, "")) }));
const heading = (level: number, value: string): DocNode => ({
  type: "heading",
  attrs: { level },
  content: [{ type: "text", text: value.replace(/\s+/g, " ").trim() }],
});
const quote = (value: string): DocNode => ({ type: "blockquote", content: paragraphs(value) });
const markdown = (...content: DocNode[]) => toMarkdown({ type: "doc", content });

/** "the-gate-1a2b3c4d.md". Readable, and unique even when two records share a title. */
function fileName(title: string, id: string): string {
  const slug = title
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  return `${[...slug].slice(0, 40).join("") || "untitled"}-${id.slice(0, 8)}.md`;
}

const titleOfNote = (item: Pick<Note, "kind" | "text" | "url">) =>
  `${kindLabel(item.kind)}: ${(item.text || item.url || "").replace(/\s+/g, " ").slice(0, 60)}`;

/**
 * Write everything outside Trash as Markdown, with one file that says how it is connected. Private records such as
 * Anecdotes are included because this copy is for the reader alone.
 */
export function exportWriting(app: App, maxBytes = MAX_BYTES): Response {
  const entries: ZipEntry[] = [];
  let bytes = 0;
  const add = (name: string, content: string | Buffer) => {
    const data = typeof content === "string" ? Buffer.from(content, "utf8") : content;
    bytes += data.length;
    // A ZIP without extensions counts at most 65,535 files. Two are added at the end.
    if (bytes > maxBytes || entries.length > 65_530) {
      throw new AppError("too_large", 413, "Your writing and images are too large for one download.");
    }
    entries.push({ name, bytes: data });
  };
  const problems: string[] = [];
  const works = app.db
    .select({
      id: book.id,
      title: book.title,
      author: book.author,
      medium: book.medium,
      facts: book.facts,
      url: book.url,
      series: book.series,
      seriesPlace: book.seriesPlace,
    })
    .from(book)
    .where(eq(book.ownerId, app.ownerId))
    .orderBy(asc(book.createdAt), asc(book.id))
    .all()
    .map(({ facts, ...work }) => ({ ...work, kind: formOf(work.medium, readFacts(work.medium, facts)) }));
  /** "podcast" for a talk whose kind is known, and "movie" for a movie. */
  const nouns = new Map(
    works.map(({ id, medium, kind }) => [
      id,
      kind ? kindName(medium, kind).toLowerCase() : wordsFor(medium).noun,
    ]),
  );
  const places = new Map<string, { path: string; title: string }>();

  const notes = app.db
    .select({ id: note.id, kind: note.kind, text: note.text, url: note.url })
    .from(note)
    .where(and(eq(note.ownerId, app.ownerId), isNull(note.trashedAt)))
    .orderBy(asc(note.createdAt), asc(note.id))
    .all();
  const essays = app.db
    .select({ id: essay.id, title: essay.title })
    .from(essay)
    .where(and(eq(essay.ownerId, app.ownerId), isNull(essay.trashedAt)))
    .orderBy(asc(essay.createdAt), asc(essay.id))
    .all();
  for (const item of notes) {
    const title = titleOfNote(item);
    places.set(`note:${item.id}`, { title, path: `notes/${fileName(title, item.id)}` });
  }
  for (const item of essays) {
    const title = displayTitle(item.title);
    places.set(`essay:${item.id}`, { title, path: `essays/${fileName(title, item.id)}` });
  }

  // Both ends must be exported, so a link never names something in Trash.
  const links = app.db
    .select()
    .from(connection)
    .where(eq(connection.ownerId, app.ownerId))
    .orderBy(asc(connection.createdAt), asc(connection.id))
    .all()
    .map(({ pair }) => pair.split(" ") as [string, string])
    .filter((ends) => ends.every((end) => places.has(end)));
  const linksOf = new Map<string, string[]>();
  for (const [one, two] of links) {
    linksOf.set(one, [...(linksOf.get(one) ?? []), two]);
    linksOf.set(two, [...(linksOf.get(two) ?? []), one]);
  }
  const linkList = (key: string): DocNode[] => {
    const linked = linksOf.get(key) ?? [];
    if (!linked.length) return [];
    const item = (other: string): DocNode => {
      const { title, path } = places.get(other)!;
      const marks = [{ type: "link", attrs: { href: `../${encodeURI(path)}` } }];
      return {
        type: "listItem",
        content: [{ type: "paragraph", content: [{ type: "text", text: title, marks }] }],
      };
    };
    return [heading(2, "Linked writing"), { type: "bulletList", content: linked.map(item) }];
  };

  const noteRecords = notes.map(({ id }) => {
    const item = readNote(app, id);
    const key = `note:${id}`;
    const { path, title } = places.get(key)!;
    const source = [
      item.source?.author,
      item.source && item.source.medium !== "book"
        ? `${item.source.title} (${nouns.get(item.source.id)})`
        : item.source?.title,
      item.edition?.label,
      item.place,
      item.attribution,
    ]
      .filter(Boolean)
      .join(", ");
    const parts = item.books.filter(({ part }) => part).map(({ title: name, part }) => `${name}, ${part}`);
    const facts = [
      source && `Source: ${source}`,
      parts.length > 0 && `About: ${parts.join("; ")}`,
      item.url && `Address: ${item.url}`,
      item.happenedOn && `Happened: ${shownDate(item.happenedOn)}`,
      `Recorded: ${shownDay(item.createdAt)}`,
      item.tags.length > 0 && `Tags: ${item.tags.map((tag) => tag.name).join(", ")}`,
    ].filter((fact) => typeof fact === "string");
    add(
      path,
      markdown(
        heading(1, kindLabel(item.kind)),
        ...(item.kind === "quote" ? [quote(item.text)] : paragraphs(item.text)),
        ...(item.commentary ? [heading(2, "Your thoughts"), ...paragraphs(item.commentary)] : []),
        ...(item.highlights.length ? [heading(2, "Highlights")] : []),
        ...item.highlights.flatMap((mark) => [quote(mark.text), ...paragraphs(mark.comment)]),
        ...paragraphs(facts.join("\n")),
        ...linkList(key),
      ),
    );
    return {
      id,
      kind: item.kind,
      file: path,
      title,
      // The file for reading says these in words. Here they are exact.
      recordedAt: item.createdAt,
      happenedOn: item.happenedOn,
      sourceBook: item.source?.id ?? null,
      edition: item.edition?.id ?? null,
      books: item.books.map((linked) => linked.id),
      parts: Object.fromEntries(item.books.filter(({ part }) => part).map(({ id: of, part }) => [of, part])),
      tags: item.tags.map((tag) => tag.name),
      highlights: item.highlights.map(({ id: markId, start, end, unplaced }) => ({
        id: markId,
        start,
        end,
        unplaced,
      })),
    };
  });

  const images = new Set<string>();
  const essayRecords = essays.map(({ id }) => {
    const item = getEssay(app, id);
    // A quotation the writer took out again is kept for undo. It is not part of the essay they export.
    const used = new Set(
      item.content.status === "ready"
        ? checkCitations(asDoc(item.content.document), item.citations).map((found) => found.citation.id)
        : [],
    );
    const citations = item.citations.filter((citation) => used.has(citation.id));
    const key = `essay:${id}`;
    const { path, title } = places.get(key)!;
    if (item.content.status === "ready") {
      const { document } = item.content;
      add(
        path,
        [exportMarkdown(item.title, document), markdown(...linkList(key))].filter(Boolean).join("\n"),
      );
      for (const name of imageNames(document)) {
        if (images.has(name)) continue;
        images.add(name);
        const image = readImage(app, name);
        if (image) add(`essays/images/${name}`, image);
        else problems.push(`The image essays/images/${name} was not found on this device.`);
      }
    } else {
      add(path.replace(/\.md$/, ".stored.json"), item.content.raw);
      problems.push(`${path} could not be read, so its stored form is included instead.`);
    }
    return {
      id,
      file: item.content.status === "ready" ? path : path.replace(/\.md$/, ".stored.json"),
      title,
      state: item.state,
      type: item.type,
      tags: item.tags.map((tag) => tag.name),
      books: item.books
        .filter((linked) => linked.chosen || citations.some((citation) => citation.bookId === linked.id))
        .map((linked) => linked.id),
      startedFrom: item.startedFrom.map((from) => from.id),
      prompt: item.prompt && { text: item.prompt.text, note: item.prompt.quote?.noteId ?? null },
      citations: citations.map(({ label, noteId, text: words, source }) => ({
        label,
        note: places.has(`note:${noteId}`) ? noteId : null,
        text: words,
        source,
      })),
    };
  });

  const reflectionRecords: object[] = [];
  const write = (item: Reflection) => {
    const path = `reflections/${item.createdAt.slice(0, 10)}-${fileName(item.claim, item.id)}`;
    const decided = DECISIONS.find((option) => option.value === item.decision)?.label;
    const origin = item.from && places.get(`${item.from.kind}:${item.from.id}`);
    add(
      path,
      markdown(
        heading(1, item.claim),
        ...paragraphs(
          [`Saved: ${shownDay(item.createdAt)}`, origin && `Started from: ${origin.title}`]
            .filter(Boolean)
            .join("\n"),
        ),
        ...(item.question ? [heading(2, "Question"), ...paragraphs(item.question)] : []),
        heading(2, "What you thought"),
        ...paragraphs([decided && `${decided}.`, item.text].filter(Boolean).join("\n\n")),
        ...(item.evidence.length ? [heading(2, "Evidence")] : []),
        ...item.evidence.flatMap((part) => [quote(part.text), ...paragraphs(part.source)]),
      ),
    );
    reflectionRecords.push({
      id: item.id,
      file: path,
      savedAt: item.createdAt,
      correctedAt: item.correctedAt,
      decision: item.decision,
      from: item.from && { kind: item.from.kind, id: item.from.id },
      evidence: item.evidence.map((part) => ({ note: part.noteId, text: part.text, source: part.source })),
    });
  };
  for (let after: string | null = null; ;) {
    const page = listReflections(app, null, after);
    page.reflections.forEach(write);
    if (!page.next) break;
    after = page.next;
  }
  // Oldest first, so the file reads as a history.
  reflectionRecords.reverse();

  const reference = (key: string) => {
    const [kind, id] = key.split(":") as [Linkable, string];
    return { kind, id };
  };
  /** The works behind each planet, first added first. */
  const sources = Map.groupBy(
    app.db
      .select({ planet: planetSource.planetId, book: planetSource.bookId })
      .from(planetSource)
      .innerJoin(planet, eq(planet.id, planetSource.planetId))
      .where(isOpen(app))
      .orderBy(asc(planetSource.addedAt), asc(planetSource.bookId))
      .all(),
    (row) => row.planet,
  );
  const forms = Map.groupBy(
    app.db
      .select({
        find: specimenForm.specimenId,
        number: specimenForm.number,
        name: specimenForm.name,
        at: specimenForm.at,
      })
      .from(specimenForm)
      .where(eq(specimenForm.ownerId, app.ownerId))
      .orderBy(asc(specimenForm.specimenId), asc(specimenForm.number))
      .all(),
    ({ find }) => find,
  );
  const relationships = {
    ...FORMAT,
    books: works,
    notes: noteRecords,
    essays: essayRecords,
    links: links.map(([one, two]) => [reference(one), reference(two)]),
    reflections: reflectionRecords,
    journal: app.db
      .select({
        id: specimen.id,
        kind: specimen.kind,
        name: shownSpecies,
        nickname: specimen.nickname,
        tier: specimen.tier,
        book: specimen.bookId,
        planet: specimen.planetId,
        foundAt: specimen.foundAt,
        observation: specimen.observation,
        favorite: specimen.favorite,
      })
      .from(specimen)
      .where(eq(specimen.ownerId, app.ownerId))
      .orderBy(asc(specimen.foundAt), asc(specimen.id))
      .all()
      .map((one) => ({
        ...one,
        forms: (forms.get(one.id) ?? []).map(({ number, name, at }) => ({ number, name, at })),
      })),
    friends: app.db
      .select({ one: bond.oneId, other: bond.otherId, since: bond.friendsAt })
      .from(bond)
      .where(and(eq(bond.ownerId, app.ownerId), isNotNull(bond.friendsAt)))
      .orderBy(asc(bond.friendsAt), asc(bond.oneId), asc(bond.otherId))
      .all(),
    planets: app.db
      .select({
        id: planet.id,
        name: planetName,
        nickname: planet.nickname,
        favorite: planet.favorite,
        foundAt: planet.createdAt,
      })
      .from(planet)
      .where(isOpen(app))
      .orderBy(asc(planet.createdAt), asc(planet.id))
      .all()
      .map((one) => ({ ...one, books: (sources.get(one.id) ?? []).map((row) => row.book) })),
    wonders: app.db
      .select({
        id: wonder.id,
        kind: wonder.kind,
        name: wonder.name,
        book: wonder.bookId,
        otherBook: wonder.otherBookId,
        favorite: wonder.favorite,
        foundAt: wonder.foundAt,
      })
      .from(wonder)
      .where(eq(wonder.ownerId, app.ownerId))
      .orderBy(asc(wonder.foundAt), asc(wonder.id))
      .all(),
  };
  add("relationships.json", `${JSON.stringify(relationships, null, 2)}\n`);
  if (problems.length) add("problems.txt", `${problems.join("\n")}\n`);
  return new Response(zip(entries), {
    headers: { "content-type": "application/zip", "x-export-problems": String(problems.length) },
  });
}
