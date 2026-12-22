"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef } from "react";
import { drawFauna, type Outline } from "../shared/fauna";
import type { MotifKey } from "../shared/motifs";
import { drawGlobe, type PlanetRecipe, planetColors, type Stage } from "../shared/planet";
import { type Raster, silhouette, toRgba } from "../shared/raster";
import { drawScene, nowhere } from "../shared/scene";
import { drawSpecimen } from "../shared/specimens";
import { drawWonder, type WonderRecipe } from "../shared/wonders";
import { shownName, type Specimen, type World } from "../shared/worlds";

interface PixelsProps {
  raster: Raster;
  palette: readonly string[];
  className: string;
  /** Leave out where the text beside the picture already says the same. */
  label?: string;
}

/** Paint exact pixels at their native size. The style sheet enlarges them without smoothing. */
function Pixels({ raster, palette, className, label }: PixelsProps) {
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

type Size = "small" | "medium" | "large";

interface GlobeProps {
  recipe: PlanetRecipe | null;
  stage: Stage;
  moons?: number;
  influence?: MotifKey | null;
  size?: Size;
  label?: string;
}

export function Globe({ recipe, stage, moons = 0, influence = null, size = "small", label }: GlobeProps) {
  const painting = useMemo(
    () => recipe && { raster: drawGlobe(recipe, stage, moons, influence), palette: planetColors(recipe) },
    [recipe, stage, moons, influence],
  );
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

export function Portrait({ specimen: { recipe }, size = "small", label, moving }: PortraitProps) {
  const poses = useMemo(
    () => recipe && ([drawSpecimen(recipe, 0), drawSpecimen(recipe, 1)] as const),
    [recipe],
  );
  const className = `art-sprite-${size}`;
  if (!recipe || !poses) return <span className={`art-missing ${className}`} aria-hidden="true" />;
  const still = <Pixels raster={poses[0]} palette={recipe.colors} className={className} label={label} />;
  if (!moving) return still;
  return (
    <span className="gesture">
      {still}
      <Pixels raster={poses[1]} palette={recipe.colors} className={className} />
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

/** One flat color, so nothing but the outline shows. */
const SHADOW = ["#8b80ad"];

export function Shadow({ outline, size = "small" }: { outline: Outline; size?: Size }) {
  const raster = useMemo(() => silhouette(drawFauna(outline)), [outline]);
  return <Pixels raster={raster} palette={SHADOW} className={`art-sprite-${size}`} />;
}

interface SceneProps {
  home: { recipe: PlanetRecipe; influence: MotifKey | null; stage: Stage } | null;
  residents: Specimen[];
  label: string;
}

export function Scene({ home, residents, label }: SceneProps) {
  const painting = useMemo(() => {
    const recipes = residents.flatMap(({ recipe }) => recipe ?? []);
    const first = recipes[0];
    const recipe = home?.recipe ?? (first && nowhere(first.motif, first.name));
    return recipe && drawScene(recipe, home?.stage ?? 0, recipes, 0, home?.influence);
  }, [home, residents]);
  if (!painting) return null;
  return (
    <div className="scene">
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
  const { recipe, stage, influence, moons, bookId } = world;
  return (
    <Link className="art-link" href={worldPath(bookId)} aria-label={label} title={label}>
      <span className="sky">
        <Globe recipe={recipe} stage={stage} influence={influence} moons={moons} />
      </span>
    </Link>
  );
}
