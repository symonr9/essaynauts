"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { describeHabitat, drawHabitat, type Look } from "../shared/menagerie/creatures";
import type { MarkMade } from "../shared/marks";
import type { MotifKey } from "../shared/motifs";
import type { PlanetRecipe, Stage } from "../shared/planet";
import type { Growing, Planet } from "../shared/planets";
import { type Raster, silhouette, toRgba } from "../shared/raster";
import { drawScene, nowhere } from "../shared/scene";
import { drawPlanet, type Settlers } from "../shared/settlers";
import { drawSpecimen, type Grown, type Picture, specimenColors } from "../shared/specimens";
import { tint } from "../shared/tuning";
import { drawWonder, type WonderRecipe } from "../shared/wonders";
import { shownName, type Specimen } from "../shared/worlds";
import { drawYoung } from "../shared/youth";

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
  /** Who shows on the planet itself. */
  settlers?: Settlers;
  /** What events left on it. */
  marks?: MarkMade[];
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
  settlers,
  marks,
  size = "small",
  label,
}: GlobeProps) {
  const painting = useMemo(() => {
    if (!recipe) return null;
    const drawn = drawPlanet(recipe, stage, moons, influence, isForming ? undefined : settlers, marks);
    return isForming ? { raster: silhouette(drawn.raster), palette: SHADE } : drawn;
  }, [recipe, isForming, stage, moons, influence, settlers, marks]);
  const className = `art-globe-${size}`;
  return painting ? (
    <Pixels {...painting} className={className} label={label} />
  ) : (
    <span className={`art-missing ${className}`} aria-hidden="true" />
  );
}

interface PortraitProps {
  /** A find, or anything else that has a picture of the same kind. */
  specimen: { recipe: Picture | null; isForming?: boolean };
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

/** A plant that is still growing, as far as its Notes have brought it. */
export function Sapling({ growing, size = "small" }: { growing: Growing; size?: Size }) {
  const { picture, youth, notes, goal } = growing;
  const raster = useMemo(
    () => drawYoung(youth, picture?.kind === "flora" ? picture.growth : undefined, notes / goal),
    [youth, picture, notes, goal],
  );
  const className = `art-sprite-${size}`;
  if (!picture) return <span className={`art-missing ${className}`} aria-hidden="true" />;
  return <Pixels raster={raster} palette={specimenColors(picture)} className={className} />;
}

/** A creature made from an essay's keywords, where it lives. */
export function Habitat({ look, grown, small }: { look: Look; grown?: Grown; small?: boolean }) {
  const [still, moved] = useMemo(
    () => [drawHabitat(look, tint, 0, grown), drawHabitat(look, tint, 1, grown)],
    [look, grown],
  );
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
export function SpecimenLink({ specimen, children }: { specimen: Specimen; children?: ReactNode }) {
  return (
    <Link className="art-link" href={`/journal/${specimen.id}`}>
      <span className="sky">
        <Portrait specimen={specimen} />
      </span>
      {children ? (
        <span>
          {shownName(specimen)}
          {children}
        </span>
      ) : (
        shownName(specimen)
      )}
    </Link>
  );
}

/** Where a planet has its own page. */
export const planetPath = (id: string) => `/planets/${id}`;

/** One planet as it stands now, with who lives there. */
export function PlanetArt({
  planet,
  ...look
}: {
  planet: Planet;
  size?: GlobeProps["size"];
  label?: string;
}) {
  const { recipe, isForming, stage, moons, influence, settlers, marks } = planet;
  return <Globe {...{ recipe, isForming, stage, moons, influence, settlers, marks }} {...look} />;
}

/** One observer for every picture, so a long list costs no more than a short one. */
let eye: IntersectionObserver | undefined;
const waiting = new WeakMap<Element, () => void>();
function whenNear(element: Element, show: () => void): () => void {
  eye ??= new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        eye!.unobserve(target);
        waiting.get(target)?.();
        waiting.delete(target);
      }
    },
    { rootMargin: "400px" },
  );
  waiting.set(element, show);
  eye.observe(element);
  return () => {
    eye!.unobserve(element);
    waiting.delete(element);
  };
}

/** Draw a picture once it is almost in view. Its place is kept, so nothing moves. */
export function Later({ className, children }: { className: string; children: () => ReactNode }) {
  const place = useRef<HTMLSpanElement>(null);
  const [isNear, setNear] = useState(false);
  useEffect(() => (place.current ? whenNear(place.current, () => setNear(true)) : undefined), []);
  return isNear ? children() : <span ref={place} className={`art-later ${className}`} aria-hidden="true" />;
}
