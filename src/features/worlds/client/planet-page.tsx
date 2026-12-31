"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { PageHeader } from "@/features/help/client/page-header";
import { shownDay } from "@/features/library/shared/dates";
import { api } from "@/ui/api";
import { BackLink } from "@/ui/back-link";
import { Button } from "@/ui/controls";
import { Icon } from "@/ui/icon";
import { Loaded } from "@/ui/loaded";
import { ActionMenu } from "@/ui/menu";
import { ListSlot, PageTop } from "@/ui/page-top";
import { focusBar, PickItem, Selectable, useListSelection } from "@/ui/selection";
import { rescueFocus, SLOW_LIST } from "@/ui/rescue-focus";
import { MoreHere, useMore } from "@/ui/use-more";
import { useResource } from "@/ui/use-resource";
import { describePlanet, type PlanetText, weatherOf } from "../shared/planet";
import type { Planet, PlanetDetails } from "../shared/planets";
import { TIER_LABEL } from "../shared/random";
import { type JournalPage, KIND_LABEL, shownName, type Specimen } from "../shared/worlds";
import { AddFinds } from "./add-finds";
import { PlanetArt, Portrait } from "./art";
import { ChangePlanet } from "./change-planet";
import { Forming } from "./design-line";
import { FavoriteButton } from "./favorite";
import { Influence } from "./influence";
import { moveNow, placeFinds } from "./placing";
import { PlanetLog } from "./planet-log";
import { PlanetName } from "./planet-name";
import { Settling } from "./settling";

export function PlanetPageView({ id }: { id: string }) {
  return (
    <>
      <PageTop back={<BackLink home="/planets" />} />
      <Settling>
        <Place id={id} />
      </Settling>
    </>
  );
}

function Place({ id }: { id: string }) {
  const resource = useResource<PlanetDetails>(`/planets/${id}`);
  const isNew = resource.data?.planet.isNew;
  useEffect(() => {
    // Opening it is seeing it. What it has grown by itself is saved with that.
    if (isNew !== undefined) void api("POST", "/planets/seen", { ids: [id] }).catch(() => {});
  }, [id, isNew]);
  return (
    <Loaded resource={resource} what="this planet">
      {(details) => <Details details={details} onChange={resource.set} />}
    </Loaded>
  );
}

interface DetailsProps {
  details: PlanetDetails;
  onChange: (next: PlanetDetails) => void;
}

function Details({ details, onChange }: DetailsProps) {
  const { planet, capacity } = details;
  const { id, name, recipe, isForming, stage, influence, residents } = planet;
  const [isAdding, setAdding] = useState(false);
  const text = recipe && !isForming ? describePlanet(recipe, stage, influence) : null;
  return (
    <>
      <PageHeader
        joined
        title={
          <PlanetName planet={planet} onSaved={onChange}>
            {name}
          </PlanetName>
        }
        lead={text?.landscape}
        actions={
          <>
            <FavoriteButton find={planet} name={name} of="planet" />
            <Button kind="primary" icon="plus" onClick={() => setAdding(true)}>
              Add Flora or Fauna
            </Button>
          </>
        }
      />
      <div className="planet-view">
        <About details={details} text={text} onChange={onChange} />
        <section className="panel stack-tight planet-lives" aria-labelledby="lives-title">
          <div className="row row-between">
            <h2 id="lives-title">Lives here</h2>
            <div className="row">
              <span className="small quiet" role="status">
                {residents} of {capacity}
              </span>
              <ListSlot />
            </div>
          </div>
          <Residents planet={planet} />
        </section>
        <PlanetLog id={id} />
      </div>
      <Sources details={details} />
      {recipe && !isForming && !influence && (
        <Influence planetId={id} own={recipe.motif} onChosen={onChange} />
      )}
      {isAdding && (
        <AddFinds planet={planet} room={Math.max(0, capacity - residents)} onClose={() => setAdding(false)} />
      )}
    </>
  );
}

interface AboutProps extends DetailsProps {
  text: PlanetText | null;
}

function About({ details, text, onChange }: AboutProps) {
  const { planet, foundAt, isDynamic } = details;
  const { id, name, recipe, isForming } = planet;
  const view = useRef<HTMLElement>(null);
  return (
    <section
      ref={view}
      tabIndex={-1}
      className="panel stack-tight planet-about"
      data-creature
      aria-label="This planet"
    >
      <div className="planet-picture">
        <PlanetArt
          planet={planet}
          size="large"
          label={isForming ? `The silhouette of ${name}` : `The planet ${name}`}
        />
      </div>
      {recipe && isForming ? (
        <Forming kind="planet" id={id} hasDesign={recipe.drawn !== undefined} />
      ) : recipe && text ? (
        <>
          <p className="row">
            <span className="badge">{TIER_LABEL[recipe.tier]}</span>
            <span className="badge">{recipe.drawn ? "Dynamic" : "Preset"}</span>
            <span className="small quiet">{weatherOf(recipe)}</span>
          </p>
          <p>{text.change}</p>
          <p>{text.feature}</p>
          {text.influence && <p>{text.influence}</p>}
          <p className="small quiet">
            {text.why} Found on {shownDay(foundAt)}.
          </p>
        </>
      ) : (
        <p>Couldn’t show this planet’s picture. Everyone on it is safe.</p>
      )}
      <ChangePlanet planet={planet} isDynamic={isDynamic} onChange={onChange} around={view} />
    </section>
  );
}

function Residents({ planet }: { planet: Planet }) {
  const list = useMore<JournalPage>(`/journal?planet=${planet.id}&sort=found`);
  const finds = list.pages?.flatMap(({ specimens }) => specimens) ?? [];
  const around = useRef<HTMLDivElement>(null);
  const selection = useListSelection(
    finds.map(({ id }) => id),
    () => {},
  );
  const chosen = finds.filter(({ id }) => selection.isChosen(id));
  const after = () => {
    selection.clear();
    focusBar(around.current);
  };
  /** The tile that was moved leaves, so focus goes to the list. */
  const stay = () => rescueFocus(() => around.current?.querySelector<HTMLElement>(".selectable"), SLOW_LIST);
  if (list.pages && !finds.length) return <p className="quiet">Nobody lives here yet.</p>;
  return (
    <div ref={around}>
      <Selectable
        selection={selection}
        what="residents"
        items={[
          {
            label: "Move to another planet",
            icon: "move",
            onSelect: () => placeFinds(chosen, { onPlaced: after }),
          },
          {
            label: "Take off this planet",
            icon: "unplace",
            onSelect: () => {
              moveNow(chosen, null);
              after();
            },
          },
        ]}
      >
        <ul className="planet-tiles">
          {finds.map((find) => {
            const name = shownName(find);
            return (
              <li key={find.id} className="card planet-tile">
                <Portrait specimen={find} />
                <Link className="card-link" href={`/journal/${find.id}`} draggable={false}>
                  {name}
                </Link>
                <span className="small quiet">{KIND_LABEL[find.kind]}</span>
                {selection.isSelecting ? (
                  <PickItem id={find.id} name={name} selection={selection} />
                ) : (
                  <Actions find={find} onMoved={stay} />
                )}
              </li>
            );
          })}
        </ul>
        <MoreHere list={list} what="residents" />
      </Selectable>
    </div>
  );
}

function Actions({ find, onMoved }: { find: Specimen; onMoved: () => void }) {
  return (
    <ActionMenu
      className="card-menu"
      label={`Actions for ${shownName(find)}`}
      items={[
        {
          label: "Move to another planet",
          icon: "move",
          onSelect: () => placeFinds([find], { onPlaced: onMoved }),
        },
        {
          label: "Take off this planet",
          icon: "unplace",
          onSelect: () => {
            moveNow([find], null);
            onMoved();
          },
        },
      ]}
    />
  );
}

/** The works that led to it. Hidden ones are only counted. */
function Sources({ details: { sources, hidden } }: { details: PlanetDetails }) {
  const id = useId();
  return (
    <section className="stack-tight" aria-labelledby={id}>
      <h2 id={id}>Inspired by</h2>
      <ul className="planet-sources">
        {sources.map(({ id: bookId, title }) => (
          <li key={bookId}>
            <Link className="art-link" href={`/library/${bookId}`}>
              <Icon name="library" />
              {title}
            </Link>
          </li>
        ))}
        {hidden > 0 && (
          <li className="quiet">
            {hidden} hidden {hidden === 1 ? "work" : "works"}
          </li>
        )}
        {!sources.length && !hidden && <li className="quiet">Works that are no longer in your library</li>}
      </ul>
    </section>
  );
}
