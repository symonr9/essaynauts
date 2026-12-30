"use client";

import { useState } from "react";
import type { EpisodePage } from "@/features/lookup/shared/lookup";
import { useSettings } from "@/features/settings/client/settings-context";
import { Button, Dialog, Field } from "@/ui/controls";
import { Paged } from "@/ui/paged";
import { SearchBox } from "@/ui/search-box";
import { useResource } from "@/ui/use-resource";
import { shownDate } from "../shared/dates";
import type { Book } from "../shared/library";
import { type Medium, wordsFor } from "../shared/media";

/** One entry holds every episode of these, so a Note says which one it is about. */
export const hasEpisodes = (medium: Medium) => medium === "show" || medium === "talk";

interface EpisodeFieldProps {
  work: { id: string; title: string; medium: Medium };
  /** One of several works a Note is about, so its name tells the fields apart. */
  isLinked?: boolean;
  value: string;
  onChange: (value: string) => void;
  /** Open the list of episodes. The page keeps it outside of its form, because it has a form of its own. */
  onChoose: () => void;
}

/** Which episode or part of a work. The episodes of a podcast can be chosen from a list. */
export function EpisodeField({ work, isLinked, value, onChange, onChoose }: EpisodeFieldProps) {
  const { settings } = useSettings();
  const { data } = useResource<Book>(work.medium === "talk" ? `/books/${work.id}` : null);
  const isPodcast = data?.id === work.id && data.form === "podcast";
  const words = wordsFor(work.medium).chapter;
  const isUntyped = data?.id === work.id && data.medium === "talk" && !data.form;
  return (
    <Field
      label={
        <>
          {isPodcast ? "Episode" : words.label}
          {isLinked && <span className="visually-hidden"> of {work.title}</span>}
        </>
      }
      hint={isUntyped ? "To pick from a list, set its type to Podcast." : words.hint}
    >
      {(control) => (
        <div className="with-action">
          <input
            {...control}
            maxLength={200}
            autoComplete="off"
            value={value}
            onChange={(event) => onChange(event.target.value)}
          />
          {isPodcast && settings.bookSearch && (
            <Button
              icon="list"
              iconOnly={`Choose an episode of ${work.title}`}
              data-tip="Choose an episode"
              onClick={onChoose}
            />
          )}
        </div>
      )}
    </Field>
  );
}

interface EpisodePickerProps {
  /** The podcast, or null while the list is closed. */
  work: { id: string; title: string } | null;
  chosen: string;
  onPick: (title: string) => void;
  onClose: () => void;
}

/** The episodes of a podcast, with their show notes. */
export function EpisodePicker({ work, chosen, onPick, onClose }: EpisodePickerProps) {
  return (
    <Dialog title="Choose an episode" open={work !== null} onClose={onClose}>
      {work && (
        <Episodes
          show={work.title}
          work={work.id}
          chosen={chosen}
          onPick={(title) => {
            onPick(title);
            onClose();
          }}
        />
      )}
    </Dialog>
  );
}

interface EpisodesProps {
  show: string;
  work: string;
  chosen: string;
  onPick: (title: string) => void;
}

function Episodes({ show, work, chosen, onPick }: EpisodesProps) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  return (
    <>
      <p className="quiet">{show}</p>
      <form
        className="row row-end"
        onSubmit={(event) => {
          event.preventDefault();
          setQuery(search.trim());
        }}
      >
        <SearchBox label="Search episodes and show notes" value={search} onChange={setSearch} first wide />
      </form>
      <Paged<EpisodePage>
        path={`/lookup/episodes?${new URLSearchParams({ book: work, q: query })}`}
        what="episodes"
      >
        {({ episodes, guess, isCut, next }) => (
          <>
            {guess && (
              <p className="small quiet">
                From “{guess.title}”{guess.host && ` by ${guess.host}`}. If that’s another show, type the
                episode instead.
              </p>
            )}
            {episodes.length > 0 ? (
              <ul className="stack-tight pick-list">
                {episodes.map(({ title, date, minutes, notes }, index) => (
                  <li key={index}>
                    <Button
                      className="button-wide"
                      aria-pressed={title === chosen}
                      onClick={() => onPick(title)}
                    >
                      <span>
                        {title}
                        <span className="small quiet">
                          {date && ` · ${shownDate(date)}`}
                          {minutes !== null && ` · ${minutes} min`}
                        </span>
                      </span>
                    </Button>
                    {notes && (
                      <details className="show-notes small">
                        <summary>
                          Show notes<span className="visually-hidden"> for {title}</span>
                        </summary>
                        <p>{notes}</p>
                      </details>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="quiet">No episodes match. Try fewer words.</p>
            )}
            {isCut && next === null && (
              <p className="small quiet">
                We couldn’t load every episode. If yours isn’t here, type its name instead.
              </p>
            )}
          </>
        )}
      </Paged>
    </>
  );
}
