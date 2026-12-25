import type { Direction } from "@/ui/switch";
import type { WorldKind } from "@/features/worlds/shared/worlds";
import type { Sort, Status } from "./library";
import type { Medium } from "./media";

/** What the Library page shows before the reader filters it. Other pages change one of these to open part of it. */
export const LIBRARY_START = {
  q: "",
  medium: "" as Medium | "",
  /** One kind of talk, such as a sermon. */
  form: "",
  status: "" as Status | "",
  tag: "",
  /** The year something was finished, such as "2025". */
  year: "",
  kind: "all" as WorldKind,
  sort: "recent" as Sort,
  dir: "desc" as Direction,
  hidden: false,
};
