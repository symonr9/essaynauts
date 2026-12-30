"use client";

import { type ReactNode, useRef, useState } from "react";
import { Dialog } from "@/ui/controls";
import { Loaded } from "@/ui/loaded";
import { useResource } from "@/ui/use-resource";
import { describePlanet, weatherOf } from "../shared/planet";
import { TIER_LABEL } from "../shared/random";
import type { BookWorld } from "../shared/worlds";
import { Globe } from "./art";
import { ChangeWorld } from "./change-world";
import { Forming } from "./design-line";
import { OpenWorld } from "./world-open";

/**
 * On a page wrapped in this, a link to a work's planet opens it in a modal instead of leaving the page. The link keeps
 * its address, so opening it in a new tab still works.
 */
export function WorldModals({ children }: { children: ReactNode }) {
  const [bookId, setBookId] = useState<string | null>(null);
  return (
    <OpenWorld value={setBookId}>
      {children}
      {bookId && <WorldModal key={bookId} bookId={bookId} onClose={() => setBookId(null)} />}
    </OpenWorld>
  );
}

/** A work's planet and what can be seen on it. The rest is on the World tab. */
function WorldModal({ bookId, onClose }: { bookId: string; onClose: () => void }) {
  const resource = useResource<BookWorld>(`/worlds/${bookId}`);
  const world = resource.data?.world;
  const view = useRef<HTMLDivElement>(null);
  return (
    <Dialog title={world ? `The world of ${world.title}` : "This world"} open onClose={onClose}>
      <Loaded resource={resource} what="this world">
        {({ world: found, isDynamic }) => {
          const text = found?.recipe && describePlanet(found.recipe, found.stage, found.influence);
          if (!found?.recipe || !text) {
            return <p>Couldn’t show this world’s picture. Your library and discoveries are safe.</p>;
          }
          return (
            <div ref={view} className="journal-spread" data-compact="" data-creature tabIndex={-1}>
              <div className="sky">
                <Globe
                  recipe={found.recipe}
                  isForming={found.isForming}
                  stage={found.stage}
                  moons={found.moons}
                  influence={found.influence}
                  size="medium"
                />
              </div>
              <div className="stack-tight">
                {found.isForming ? (
                  <Forming kind="planet" id={bookId} hasDesign={found.recipe.drawn !== undefined} />
                ) : (
                  <>
                    {found.recipe.drawn && <h3>{found.recipe.drawn.name}</h3>}
                    <p className="row">
                      <span className="badge">{TIER_LABEL[found.recipe.tier]}</span>
                      <span className="quiet">{weatherOf(found.recipe)}</span>
                    </p>
                    <p>{text.landscape}</p>
                    <p>{text.change}</p>
                    <p>{text.feature}</p>
                    {text.influence && <p>{text.influence}</p>}
                    <p className="small quiet">{text.why}</p>
                  </>
                )}
                <ChangeWorld world={found} isDynamic={isDynamic} around={view} onChange={resource.set} />
              </div>
            </div>
          );
        }}
      </Loaded>
    </Dialog>
  );
}
