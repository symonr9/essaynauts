/** Runs before the reader follows a link. Return false to stay, for example when a save failed. */
type Guard = () => Promise<boolean>;

let active: Guard | null = null;

export function guardLeaving(guard: Guard): () => void {
  active = guard;
  return () => {
    if (active === guard) active = null;
  };
}

export const mayLeave = () => (active ? active() : Promise.resolve(true));
export const isGuarded = () => active !== null;
