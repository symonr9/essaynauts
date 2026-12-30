import "server-only";
import { setImmediate as pause } from "node:timers/promises";
import type { App } from "@/server/platform/app";
import { KINDS } from "@/features/notes/shared/notes";
import { report } from "@/server/platform/diagnostics";
import {
  CLOSE,
  LAG,
  LEAST_LIKENESS,
  meaningOf,
  scoreOf,
  type Signals,
  termsOf,
  WEIGHTS,
  WIDE,
  wordsOf,
} from "../shared/ranking";
import type {
  Found,
  KeptPassage,
  Reason,
  RootKind,
  Search,
  SearchReply,
  SearchStatus,
} from "../shared/search";
import { Embedder } from "./embedder";
import { aboutOf, type LiveRecord, readRecord, RECORD_KINDS, type RecordKind, stampsOf } from "./records";
import { hashOf, Store, type UnitRow } from "./store";

/** Wait this long after a save before reading it, so typing is never interrupted. */
const SETTLE_MS = 3_000;
/** Someone who never stops writing is still caught up with this often. */
const MOST_WAIT_MS = 20_000;
/** Read records for this long before letting a waiting save or request go first. */
const TURN_MS = 15;
/** The model may fail now and then, such as when the computer sleeps. */
const RETRY_MS = 60_000;
const MOST_TRIES = 3;
const PASSAGES_AT_ONCE = 8;
/** Each way of looking brings at most this many passages to the ranking. */
const CANDIDATES = 80;
export const MOST_RESULTS = 20;

/** A passage that was found, with everything needed to show it or to send it on. */
export interface Hit {
  found: Found;
  record: LiveRecord;
  hash: string;
  place: number;
}

interface Ranking {
  /** A record that is compared with the others, so it and its own parts are left out. */
  except?: { kind: RootKind; id: string } | null;
  wide?: boolean;
  /** Set while the reader writes: the Notes that the essay cites. */
  cited?: string[] | null;
}

/** Search for one open library. Words always work. Meaning needs the downloaded model. */
export class Finder {
  private readonly store: Store;
  readonly embedder: Embedder;
  private syncing: Promise<void> | null = null;
  private reading = false;
  private isStale = true;
  private timer: NodeJS.Timeout | undefined;
  /** When the oldest change that still waits was made. */
  private since: number | null = null;
  /** How often reading a passage for meaning has failed, by the hash of its text. */
  private readonly failures = new Map<string, number>();
  private closed = false;
  /** How often the reader removed the model. */
  private removals = 0;

  constructor(
    private readonly app: App,
    embedder?: Embedder,
  ) {
    this.store = new Store(app.profile.search);
    this.embedder = embedder ?? new Embedder(app);
    app.onWrite = () => {
      this.isStale = true;
      this.schedule();
    };
    app.closers.push(() => this.close());
    this.schedule();
  }

  private close(): void {
    this.closed = true;
    clearTimeout(this.timer);
    this.embedder.close();
    this.store.close();
  }

  private schedule(wait = SETTLE_MS): void {
    if (this.closed) return;
    this.since ??= Date.now();
    clearTimeout(this.timer);
    const left = Math.max(0, this.since + MOST_WAIT_MS - Date.now());
    this.timer = setTimeout(
      () => {
        this.since = null;
        void this.sync()
          .then(() => this.readPassages())
          .catch(() => this.closed || report({ event: "search_failed", code: "index" }));
      },
      wait === SETTLE_MS ? Math.min(wait, left) : wait,
    ).unref();
  }

  /**
   * Bring the index up to date with the library as it is now. Changes made meanwhile have a timer of their own. Waiting
   * for those too would never end while someone keeps writing.
   */
  async sync(): Promise<void> {
    // One that already runs may have passed the newest change, so a second one follows when there was any.
    if (this.syncing) await this.syncing;
    if (this.closed || !(this.syncing || this.isStale)) return;
    this.syncing ??= this.catchUp().finally(() => (this.syncing = null));
    await this.syncing;
  }

  private async catchUp(): Promise<void> {
    this.isStale = false;
    try {
      const known = this.store.stamps();
      const changed = [];
      for (const page of stampsOf(this.app)) {
        for (const { kind, id, stamp } of page) {
          const key = `${kind}:${id}`;
          if (known.get(key) !== hashOf(stamp)) changed.push({ kind, id, stamp: hashOf(stamp) });
          known.delete(key);
        }
        await pause();
        if (this.closed) return;
      }
      const gone = [...known.keys()].map((key) => {
        const at = key.indexOf(":");
        return { kind: key.slice(0, at) as RecordKind, id: key.slice(at + 1) };
      });
      if (gone.length) this.store.apply([], gone);
      for (let at = 0; at < changed.length;) {
        if (this.closed) return;
        const batch = [];
        for (const end = performance.now() + TURN_MS; at < changed.length && performance.now() < end; at++) {
          const item = changed[at]!;
          const record = readRecord(this.app, item.kind, item.id);
          if (!record) continue;
          batch.push({ ...item, passages: record.passages.map(({ text }) => text), about: aboutOf(record) });
        }
        this.store.apply(batch, []);
        await pause();
      }
      if ((gone.length || changed.length) && !this.closed) this.store.forget();
    } catch (error) {
      this.isStale = true;
      throw error;
    }
  }

  /** Meaning needs the model, which turns a text into numbers, and SQLite's way to compare them. */
  private readsMeaning(): boolean {
    return this.store.comparesNumbers && this.embedder.isReady();
  }

  private givenUp = (hash: string) => (this.failures.get(hash) ?? 0) >= MOST_TRIES;
  private skipped = () => [...this.failures.keys()].filter(this.givenUp);
  private waiting(): UnitRow[] {
    return this.store.waiting(PASSAGES_AT_ONCE, this.skipped());
  }

  /** Read waiting passages for meaning, a few at a time, until none are left. */
  async readPassages(): Promise<void> {
    if (this.reading || this.closed || !this.readsMeaning()) return;
    this.reading = true;
    try {
      for (;;) {
        const { removals } = this;
        const waiting = this.closed ? [] : this.waiting();
        if (!waiting.length || !this.readsMeaning()) return;
        const done = [];
        const records = new Map<string, LiveRecord | null>();
        const behind: UnitRow[] = [];
        let failed: UnitRow | null = null;
        for (const unit of waiting) {
          const text = this.textOf(unit, records);
          if (text === null) behind.push(unit);
          else {
            const vector = await this.embedder.embed(text).catch(() => null);
            if (!vector) {
              failed = unit;
              break;
            }
            done.push({ id: unit.id, hash: unit.hash, vector });
          }
        }
        // Numbers that were ready when the reader removed the model go with it.
        if (this.closed || removals !== this.removals) return;
        this.store.setVectors(done);
        if (failed) {
          // One passage that always fails must not hold back the others for good.
          this.failures.set(failed.hash, (this.failures.get(failed.hash) ?? 0) + 1);
          if (this.embedder.isReady()) {
            report({ event: "search_failed", code: "model" });
            this.schedule(RETRY_MS);
          }
          return;
        }
        if (behind.length) {
          // The library moved on. The next catch-up reads these records again, whatever their stamps say.
          this.store.distrust(behind);
          this.isStale = true;
          this.schedule();
          return;
        }
      }
    } finally {
      this.reading = false;
    }
  }

  /** Begin reading for meaning after the model arrives. */
  resume(): void {
    this.failures.clear();
    void this.sync()
      .then(() => this.readPassages())
      .catch(() => this.closed || report({ event: "search_failed", code: "model" }));
  }

  async removeModel(): Promise<void> {
    this.removals++;
    await this.embedder.remove();
    if (this.closed) return;
    this.store.dropVectors();
    this.store.forget();
  }

  private live(kind: RecordKind, id: string, records: Map<string, LiveRecord | null>): LiveRecord | null {
    const key = `${kind}:${id}`;
    if (!records.has(key)) records.set(key, readRecord(this.app, kind, id));
    return records.get(key)!;
  }

  private textOf(unit: UnitRow, records: Map<string, LiveRecord | null>): string | null {
    const passage = this.live(unit.kind, unit.record, records)?.passages[unit.place];
    return passage && hashOf(passage.text) === unit.hash ? passage.text : null;
  }

  status(): SearchStatus {
    const { passages, waiting } = this.store.counts(this.skipped());
    const model = this.embedder.status();
    return {
      model: this.store.comparesNumbers
        ? model
        : { ...model, state: "unavailable", received: model.state === "ready" ? model.bytes : 0 },
      passages,
      waiting,
    };
  }

  /** Look for a text. Results come one for each record, best first. */
  async find(search: Search, most = MOST_RESULTS): Promise<SearchReply> {
    return this.replyTo(search, await this.hits(search, most));
  }

  /** What a page shows for the passages behind a search. */
  replyTo(search: Search, { hits, byMeaning }: { hits: Hit[]; byMeaning: boolean }): SearchReply {
    const unmatched = termsOf(search.text).filter(
      (term) => !this.store.withWord(term, "text").size && !this.store.withWord(term, "about").size,
    );
    return { results: hits.map(({ found }) => found), byMeaning, unmatched, status: this.status() };
  }

  /**
   * The passages behind a search. `wide` is for an answer. It keeps several from one record and looks a little further,
   * but only when an ordinary search finds something.
   */
  async hits(
    search: Search,
    most = MOST_RESULTS,
    wide = false,
  ): Promise<{ hits: Hit[]; byMeaning: boolean }> {
    await this.sync();
    const vector = search.style === "exact" ? null : await this.numbersOf(search.text);
    return { hits: this.rank(search, vector, most, { wide }), byMeaning: vector !== null };
  }

  /** A model that is missing or fails leaves the search by words. */
  private async numbersOf(text: string): Promise<Int8Array | null> {
    return this.readsMeaning() ? this.embedder.embed(text, true).catch(() => null) : null;
  }

  /**
   * What is close to a paragraph while it is written. Nobody asked for it, so only a close meaning counts. A paragraph
   * shares words with much that has nothing to do with it.
   */
  async closeTo(search: Search, cited: string[], most: number): Promise<{ hits: Hit[]; byMeaning: boolean }> {
    await this.sync();
    const vector = await this.numbersOf(search.text);
    return { hits: vector ? this.rank(search, vector, most, { cited }) : [], byMeaning: vector !== null };
  }

  /** What is closest to one saved record, judged by its first passages. Nothing is read by the model for this. */
  async near(kind: RootKind, id: string, most = 5): Promise<Hit[]> {
    await this.sync();
    const own = this.store.comparesNumbers ? this.store.vectorsOf(kind, id, 12) : [];
    if (!own.length) return [];
    const middle = new Float64Array(own[0]!.length);
    for (const one of own) {
      const length = Math.hypot(...one) || 1;
      for (let at = 0; at < one.length; at++) middle[at]! += one[at]! / length;
    }
    const largest = middle.reduce((top, value) => Math.max(top, Math.abs(value)), 0) || 1;
    const vector = Int8Array.from(middle, (value) => Math.round((value / largest) * 127));
    const search: Search = { text: "", style: "themes", place: "", book: null, essay: null };
    return this.rank(search, vector, most, { except: { kind, id } });
  }

  private rank(
    search: Search,
    vector: Int8Array | null,
    most: number,
    { except = null, wide = false, cited = null }: Ranking,
  ): Hit[] {
    const { units } = this.store.all();
    const likenesses = vector ? this.store.likenesses(vector) : null;
    const terms = termsOf(search.text);
    const inText = terms.map((term) => this.store.withWord(term, "text"));
    const inAbout = terms.map((term) => this.store.withWord(term, "about"));
    // A word that few passages have says more about what the reader wants.
    const worth = terms.map((_, at) => Math.log(1 + units.length / (1 + inText[at]!.size)));
    const total = worth.reduce((sum, one) => sum + one, 0) || 1;
    const phrase = terms.length > 1 ? this.store.withPhrase(wordsOf(search.text)) : new Set<number>();
    const eligible = this.scope(search, except, cited);
    const pool: { unit: UnitRow; wording: number; meaning: number; alike: number }[] = [];
    let closest = 0;
    for (const unit of units) {
      if (!eligible(unit)) continue;
      let wording = 0;
      for (let term = 0; term < terms.length; term++) {
        if (inText[term]!.has(unit.id)) wording += worth[term]!;
        else if (inAbout[term]!.has(unit.id)) wording += worth[term]! * 0.8;
      }
      wording = phrase.has(unit.id) ? 1 : wording / total;
      const alike = likenesses?.get(unit.id) ?? 0;
      closest = Math.max(closest, alike);
      if (wording || alike >= (wide ? WIDE.least : LEAST_LIKENESS))
        pool.push({ unit, wording, alike, meaning: meaningOf(alike) });
    }
    // One common word out of many is not a match on its words. Without meaning, one word is all there is to go on.
    const least = vector ? 0.3 : Math.min(0.3, 0.5 / terms.length);
    const top = (key: "wording" | "alike") =>
      pool
        .toSorted((one, other) => other[key] - one[key] || one.unit.id - other.unit.id)
        .slice(0, CANDIDATES);
    const byMeaning = vector ? top("alike") : [];
    const isClose = ({ alike }: { alike: number }) =>
      alike >= (cited ? CLOSE : LEAST_LIKENESS) && alike >= closest - LAG;
    const chosen = new Set([
      ...(cited ? [] : top("wording")).filter(({ wording }) =>
        search.style === "exact" ? wording >= 0.8 : wording >= least,
      ),
      ...byMeaning.filter(isClose),
    ]);
    if (wide && chosen.size) {
      for (const one of byMeaning) {
        if (one.alike >= WIDE.least && one.alike >= closest - WIDE.lag) chosen.add(one);
      }
    }
    const records = new Map<string, LiveRecord | null>();
    const context = search.essay ? new Set(this.booksIn(search.essay)) : null;
    const available = {
      meaning: vector !== null,
      wording: terms.length > 0,
      emphasis: true,
      tags: terms.length > 0,
      context: context !== null,
    };
    const found: Hit[] = [];
    for (const { unit, wording, meaning, alike } of chosen) {
      const text = this.textOf(unit, records);
      const record = this.live(unit.kind, unit.record, records);
      if (text === null || !record) continue;
      const { isThought } = record.passages[unit.place]!;
      const words = terms.filter((_, at) => inText[at]!.has(unit.id));
      if (search.style === "exact" && !phrase.has(unit.id)) {
        if (!terms.every((_, at) => inText[at]!.has(unit.id) || inAbout[at]!.has(unit.id))) continue;
      }
      const tags = record.tags.filter((tag) => wordsOf(tag).some((word) => terms.includes(word)));
      const signals: Signals = {
        meaning,
        wording,
        // A highlight counts as far as it fits. Otherwise every highlight would rise in every search.
        emphasis: unit.kind === "highlight" ? Math.max(meaning, wording) : 0,
        tags: terms.length ? Math.min(1, tags.length / Math.min(2, terms.length)) : 0,
        context: context && record.books.some((book) => context.has(book.id)) ? 1 : 0,
      };
      const why: Reason[] = [
        ...(phrase.has(unit.id) ? [{ kind: "phrase" } as const] : []),
        ...(!phrase.has(unit.id) && words.length ? [{ kind: "words", words } as const] : []),
        ...(vector && alike >= (wide ? WIDE.least : LEAST_LIKENESS)
          ? [{ kind: "meaning", close: alike >= CLOSE } as const]
          : []),
        ...(isThought ? [{ kind: "thoughts" } as const] : []),
        ...(!words.length && wording && !tags.length ? [{ kind: "source" } as const] : []),
        ...(unit.kind === "highlight" ? [{ kind: "highlight" } as const] : []),
        ...(tags.length ? [{ kind: "tag", names: tags } as const] : []),
        ...(signals.context ? [{ kind: "essay" } as const] : []),
      ];
      found.push({
        record,
        hash: unit.hash,
        place: unit.place,
        found: {
          id: `${unit.kind}:${unit.record}:${unit.place}`,
          root: record.root,
          label: record.label,
          text,
          source: record.source,
          isThought,
          quote: isThought && record.quote ? firstWords(record.quote) : null,
          why,
          score: scoreOf(signals, WEIGHTS[search.style], available),
          more: 0,
        },
      });
    }
    found.sort(
      (one, other) => other.found.score - one.found.score || (one.found.id < other.found.id ? -1 : 1),
    );
    if (wide) return found.slice(0, most);
    // A Quote with its highlights and thoughts is one result, under the passage that fits best.
    const roots = new Map<string, Hit>();
    for (const hit of found) {
      const key = `${hit.found.root.kind}:${hit.found.root.id}`;
      const first = roots.get(key);
      if (first) first.found.more++;
      else roots.set(key, hit);
    }
    return [...roots.values()].slice(0, most);
  }

  private booksIn(essayId: string): string[] {
    return readRecord(this.app, "essay", essayId)?.books.map((book) => book.id) ?? [];
  }

  /** Decide before ranking which passages count, so a filter never hides results behind others. */
  private scope(
    search: Search,
    except: Ranking["except"],
    cited: string[] | null = null,
  ): (unit: UnitRow) => boolean {
    const { sqlite } = this.app.library;
    const ids = (query: string, params: object) =>
      new Set(
        sqlite
          .prepare(query)
          .pluck()
          .all({ owner: this.app.ownerId, ...params }) as string[],
      );
    const { place } = search;
    const noteKind = KINDS.find(({ value }) => value === place)?.value;
    const kinds = new Set<RecordKind>(
      noteKind
        ? noteKind === "quote"
          ? ["note", "highlight"]
          : ["note"]
        : RECORD_KINDS.filter((kind) => !place || kind === place),
    );
    const notes = noteKind
      ? ids("SELECT id FROM note WHERE owner_id = @owner AND kind = @noteKind", { noteKind })
      : null;
    const inBook = search.book
      ? ids(
          `SELECT 'note:' || id FROM note WHERE owner_id = @owner AND (book_id = @book OR id IN (SELECT note_id FROM note_book WHERE book_id = @book))
           UNION SELECT 'highlight:' || h.id FROM highlight h JOIN note n ON n.id = h.note_id WHERE h.owner_id = @owner AND n.book_id = @book
           UNION SELECT 'essay:' || e.id FROM essay e WHERE e.owner_id = @owner AND (e.id IN (SELECT essay_id FROM essay_book WHERE book_id = @book) OR e.id IN (SELECT essay_id FROM essay_citation WHERE book_id = @book AND used))
           UNION SELECT 'reflection:' || e.reflection_id FROM reflection_evidence e JOIN note n ON n.id = e.note_id WHERE n.owner_id = @owner AND n.book_id = @book
           UNION SELECT 'book:' || id FROM book WHERE owner_id = @owner AND id = @book`,
          { book: search.book },
        )
      : null;
    const left = [
      ...(except ? [except] : []),
      ...(search.essay ? [{ kind: "essay", id: search.essay }] : []),
    ];
    // The highlights of a Quote belong to it.
    const marks =
      except?.kind === "note"
        ? ids("SELECT id FROM highlight WHERE owner_id = @owner AND note_id = @note", { note: except.id })
        : null;
    // An Anecdote is private. It never appears by itself, and nor does a reflection that rests on one.
    const unasked = cited
      ? ids(
          `WITH private AS (SELECT id FROM note WHERE owner_id = @owner AND kind = 'anecdote'),
             out AS (SELECT id FROM private UNION SELECT value FROM json_each(@cited))
           SELECT 'note:' || id FROM out
           UNION SELECT 'highlight:' || id FROM highlight WHERE owner_id = @owner AND note_id IN out
           UNION SELECT 'reflection:' || id FROM reflection WHERE owner_id = @owner AND (from_anecdote OR note_id IN private
             OR id IN (SELECT reflection_id FROM reflection_evidence WHERE note_id IN private))`,
          { cited: JSON.stringify(cited) },
        )
      : null;
    return ({ kind, record }) =>
      kinds.has(kind) &&
      !unasked?.has(`${kind}:${record}`) &&
      !(kind === "note" && notes && !notes.has(record)) &&
      !(inBook && !inBook.has(`${kind}:${record}`)) &&
      !left.some((one) => one.kind === kind && one.id === record) &&
      !(kind === "highlight" && marks?.has(record));
  }

  /** Whether a passage that a page kept still reads the same, so nothing removed is shown again. */
  holds({ id, text, quote }: KeptPassage): boolean {
    const [kind, record, place] = id.split(":");
    const known = RECORD_KINDS.find((one) => one === kind);
    const now = known && record ? readRecord(this.app, known, record) : null;
    if (now?.passages[Number(place)]?.text !== text) return false;
    return quote === null || (now.quote !== null && firstWords(now.quote) === quote);
  }

  /** Whether a passage still reads as it did, for work that took a while. */
  isCurrent({ record, found, hash, place }: Hit): boolean {
    const now = readRecord(this.app, record.kind, record.id);
    const passage = now?.passages[place];
    if (!now || !passage || hashOf(passage.text) !== hash) return false;
    return found.quote === null || (now.quote !== null && firstWords(now.quote) === found.quote);
  }
}

const MOST_QUOTED = 600;
const firstWords = (text: string) => (text.length > MOST_QUOTED ? `${text.slice(0, MOST_QUOTED)}…` : text);

/**
 * The search of this library. The app holds it, because the start-up code and the routes are separate bundles and two
 * searches must never share one index file. Tests can bring their own way to read meaning.
 */
export function finderOf(app: App, embedder?: Embedder): Finder {
  return (app.finder ??= new Finder(app, embedder)) as Finder;
}
