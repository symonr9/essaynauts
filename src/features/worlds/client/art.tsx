"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef } from "react";
import { describeHabitat, drawHabitat, type Look } from "../shared/menagerie/creatures";
import type { MotifKey } from "../shared/motifs";
import { drawGlobe, type PlanetRecipe, planetColors, type Stage } from "../shared/planet";
import { type Raster, silhouette, toRgba } from "../shared/raster";
import { drawScene, nowhere } from "../shared/scene";
import { drawSpecimen, specimenColors } from "../shared/specimens";
import { tint } from "../shared/tuning";
import { drawWonder, type WonderRecipe } from "../shared/wonders";
import { shownName, type Specimen, type World } from "../shared/worlds";
import { useOpensWorld } from "./world-open";

interface PixelsProps {
  raster: Raster;
  palette: readonly string[];
  className: string;
  /** Leave out where the text beside the picture already says the same. */
  label?: string;
}

/** Paint exact pixels at their native size. The style sheet enlarges them without smoothing. */
export function Pixels({ raster, palette, className, label }: PixelsProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const { width, height } = raster;
    // Where a picture cannot be drawn, the text beside it is enough.
    canvas.current
      ?.getContext("2d")
      ?.putImageData(new ImageData(toRgba(raster, palette), width, height), 0, 0);
  }, [raster, palette]);
  return (
    <canvas
      ref={canvas}
      className={`art ${className}`}
      width={raster.width}
      height={raster.height}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}

type Size = "tiny" | "small" | "medium" | "large";

interface GlobeProps {
  recipe: PlanetRecipe | null;
  /** A model is making its design, so only its outline shows. */
  isForming?: boolean;
  stage: Stage;
  moons?: number;
  influence?: MotifKey | null;
  size?: Size;
  label?: string;
}

/** One quiet color for everything that forms. It shows on a light and a dark page. */
const SHADE = ["#71679c"];

export function Globe({
  recipe,
  isForming,
  stage,
  moons = 0,
  influence = null,
  size = "small",
  label,
}: GlobeProps) {
  const painting = useMemo(() => {
    if (!recipe) return null;
    const raster = drawGlobe(recipe, stage, moons, influence);
    return isForming
      ? { raster: silhouette(raster), palette: SHADE }
      : { raster, palette: planetColors(recipe) };
  }, [recipe, isForming, stage, moons, influence]);
  const className = `art-globe-${size}`;
  return painting ? (
    <Pixels {...painting} className={className} label={label} />
  ) : (
    <span className={`art-missing ${className}`} aria-hidden="true" />
  );
}

interface PortraitProps {
  specimen: Specimen;
  size?: Size;
  label?: string;
  /** Show its gesture a few times, then rest. */
  moving?: boolean;
}

export function Portrait({ specimen: { recipe, isForming }, size = "small", label, moving }: PortraitProps) {
  const [poses, palette] = useMemo(
    () =>
      recipe
        ? isForming
          ? ([[silhouette(drawSpecimen(recipe, 0))], SHADE] as const)
          : ([
              [0, 1].slice(0, moving ? 2 : 1).map((pose) => drawSpecimen(recipe, pose as 0 | 1)),
              specimenColors(recipe),
            ] as const)
        : [null, []],
    [recipe, isForming, moving],
  );
  const className = `art-sprite-${size}`;
  if (!recipe || !poses) return <span className={`art-missing ${className}`} aria-hidden="true" />;
  const still = <Pixels raster={poses[0]} palette={palette} className={className} label={label} />;
  if (!moving || !poses[1]) return still;
  return (
    <span className="gesture">
      {still}
      <Pixels raster={poses[1]} palette={palette} className={className} />
    </span>
  );
}

/** A creature made from an essay's keywords, where it lives. */
export function Habitat({ look, small }: { look: Look; small?: boolean }) {
  const [still, moved] = useMemo(() => [drawHabitat(look, tint), drawHabitat(look, tint, 1)], [look]);
  const className = small ? "art-habitat art-habitat-small" : "art-habitat";
  return (
    <span className="gesture">
      <Pixels {...still} className={className} label={describeHabitat(look)} />
      <Pixels {...moved} className={className} />
    </span>
  );
}

/** An artifact or a celestial event. The text beside it says what it is. */
export function WonderArt({ recipe, size = "small" }: { recipe: WonderRecipe | null; size?: Size }) {
  const raster = useMemo(() => recipe && drawWonder(recipe), [recipe]);
  const className = `art-sprite-${size}`;
  if (!recipe || !raster) return <span className={`art-missing ${className}`} aria-hidden="true" />;
  return <Pixels raster={raster} palette={recipe.colors} className={className} />;
}

/** A place kept for a creature. It is the same plain shape for every essay, because nothing is decided yet. */
export const Unshaped = ({ size = "small" }: { size?: Size }) => (
  <span className={`art-unshaped art-sprite-${size}`} aria-hidden="true" />
);

interface SceneProps {
  home: { recipe: PlanetRecipe; influence: MotifKey | null; stage: Stage } | null;
  residents: Specimen[];
  label: string;
  /** Drawn at half the usual size, such as in a modal. */
  small?: boolean;
}

export function Scene({ home, residents, label, small }: SceneProps) {
  const painting = useMemo(() => {
    const recipes = residents.flatMap(({ recipe, isForming }) => (isForming ? [] : (recipe ?? [])));
    const first = recipes[0];
    const recipe = home?.recipe ?? (first && nowhere(first.motif, first.name));
    return recipe && drawScene(recipe, home?.stage ?? 0, recipes, 0, home?.influence);
  }, [home, residents]);
  if (!painting) return null;
  return (
    <div className={small ? "scene scene-small" : "scene"}>
      <Pixels {...painting} className="" label={label} />
    </div>
  );
}

/** A small picture and name that lead to the Field Journal. */
export function SpecimenLink({ specimen }: { specimen: Specimen }) {
  return (
    <Link className="art-link" href={`/journal/${specimen.id}`}>
      <span className="sky">
        <Portrait specimen={specimen} />
      </span>
      {shownName(specimen)}
    </Link>
  );
}

/** Where a book shows its world. */
export const worldPath = (bookId: string) => `/library/${bookId}?tab=world`;

/** A small world that leads to its place in the book. */
export function WorldLink({ world, label }: { world: World; label: string }) {
  const { recipe, isForming, stage, influence, moons, bookId } = world;
  const opens = useOpensWorld(bookId);
  return (
    <Link className="art-link" href={worldPath(bookId)} aria-label={label} title={label} onClick={opens}>
      <span className="sky">
        <Globe recipe={recipe} isForming={isForming} stage={stage} influence={influence} moons={moons} />
      </span>
    </Link>
  );
}
