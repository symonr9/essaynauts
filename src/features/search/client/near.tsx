"use client";

import { Fold } from "@/ui/fold";
import { useResource } from "@/ui/use-resource";
import type { Found, RootKind } from "../shared/search";
import { FoundList } from "./found";

/** What else in the library is close in meaning. It shows nothing until there is something to show. */
export function Near({ kind, id }: { kind: RootKind; id: string }) {
  const { data } = useResource<{ results: Found[] }>(`/search/near/${kind}/${id}`);
  if (!data?.results.length) return null;
  return (
    <Fold id="related" title="Related">
      <FoundList results={data.results} label="Related" />
    </Fold>
  );
}
