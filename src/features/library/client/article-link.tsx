"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { ArticleReply, FoundArticle } from "@/features/lookup/shared/lookup";
import { api, ApiError, messageOf } from "@/ui/api";
import { Button, Field, Message } from "@/ui/controls";
import { MAX_ADDRESS } from "../shared/address";
import { oneOf, type Paged } from "../shared/media";

interface ArticleLinkProps {
  medium: Paged;
  value: string;
  /** Without lookups the address is kept and nothing is asked. */
  canAsk: boolean;
  disabled: boolean;
  onChange: (url: string) => void;
  onFound: (found: FoundArticle) => void;
  onBusy: (isBusy: boolean) => void;
}

/** The address of an article or a talk, and a button that asks its page for the details. */
export function ArticleLink({
  medium,
  value,
  canAsk,
  disabled,
  onChange,
  onFound,
  onBusy,
}: ArticleLinkProps) {
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [known, setKnown] = useState<ArticleReply["inLibrary"]>(null);
  const field = useRef<HTMLInputElement>(null);
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);
  const work = (next: boolean) => {
    setIsBusy(next);
    onBusy(next);
  };
  const ask = async (again: boolean) => {
    if (isBusy || disabled) return;
    setError(null);
    setKnown(null);
    if (!value.trim()) return setError(`Paste the web address of ${oneOf(medium)} first.`);
    const controller = new AbortController();
    running.current = controller;
    work(true);
    try {
      const { found, inLibrary } = await api<ArticleReply>(
        "POST",
        "/lookup/article",
        { url: value, medium, again },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setKnown(inLibrary);
      if (found) onFound(found);
    } catch (reason) {
      if (controller.signal.aborted) return;
      // Another tab asked about a link since. This one can be asked again.
      const isReplaced = reason instanceof ApiError && reason.code === "lookup_replaced";
      setError(isReplaced ? "Another tab asked for a page. Try again." : messageOf(reason));
    }
    work(false);
  };
  return (
    <form
      className="stack-tight"
      // The server explains a wrong address, and it accepts one without https://.
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (canAsk) void ask(false);
      }}
    >
      <Field
        label="Web address"
        hint={
          canAsk
            ? `Paste a link, then choose Get details to fill in the form.${
                medium === "talk"
                  ? " For a podcast, use the page of the show. Each Note can name its episode."
                  : ""
              }`
            : "Library search is off in Settings, so fill in the details yourself."
        }
        error={error}
      >
        {(control) => (
          <input
            {...control}
            ref={field}
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            maxLength={MAX_ADDRESS}
            readOnly={isBusy || disabled}
            value={value}
            onChange={(event) => {
              setError(null);
              setKnown(null);
              onChange(event.target.value);
            }}
          />
        )}
      </Field>
      {canAsk && (
        <div>
          <Button type="submit" icon="search" busy={isBusy}>
            Get details
          </Button>
        </div>
      )}
      <div role="status">
        {isBusy && <p className="small quiet">Reading the page…</p>}
        {known && (
          <Message>
            <p>
              {known.hidden ? "You hid this one: " : "This is already in your library: "}
              <Link href={`/library/${known.id}`}>{known.title}</Link>
            </p>
          </Message>
        )}
      </div>
      {known && canAsk && (
        <div>
          <Button
            kind="quiet"
            onClick={() => {
              // This button goes away, so focus needs another place.
              field.current?.focus();
              void ask(true);
            }}
          >
            Add it again anyway
          </Button>
        </div>
      )}
    </form>
  );
}
