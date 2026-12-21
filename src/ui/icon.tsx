import {
  Archive,
  ArchiveRestore,
  ArrowDownAZ,
  ArrowLeft,
  ArrowRight,
  Bold,
  BookOpen,
  BookOpenText,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clock,
  Code,
  Copy,
  Download,
  EllipsisVertical,
  Eye,
  ExternalLink,
  Filter,
  Focus,
  GripVertical,
  House,
  Image as ImageIcon,
  Info,
  Italic,
  Leaf,
  Library,
  Lightbulb,
  LayoutGrid,
  LayoutList,
  Link as LinkIcon,
  List,
  ListChecks,
  ListOrdered,
  Lock,
  type LucideIcon,
  Map as MapIcon,
  Moon,
  Network,
  Orbit,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  PawPrint,
  PenLine,
  Plus,
  Quote,
  Rows3,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Sprout,
  Star,
  Strikethrough,
  Sun,
  Superscript,
  Table,
  Trash2,
  TriangleAlert,
  Undo2,
  X,
  Scale,
  ClockArrowUp,
  UserPen,
} from "lucide-react";

const ICONS = {
  home: House,
  library: Library,
  quote: Quote,
  prompt: Lightbulb,
  essay: PenLine,
  journal: Sprout,
  worlds: Orbit,
  subject: Network,
  trash: Trash2,
  settings: Settings,
  moon: Moon,
  sun: Sun,
  plus: Plus,
  check: Check,
  warn: TriangleAlert,
  info: Info,
  close: X,
  search: Search,
  download: Download,
  lock: Lock,
  back: ArrowLeft,
  next: ArrowRight,
  panel: PanelRightClose,
  "panel-open": PanelRightOpen,
  "rail-close": PanelLeftClose,
  "rail-open": PanelLeftOpen,
  focus: Focus,
  bold: Bold,
  italic: Italic,
  strike: Strikethrough,
  list: List,
  ordered: ListOrdered,
  task: ListChecks,
  link: LinkIcon,
  code: Code,
  table: Table,
  image: ImageIcon,
  footnote: Superscript,
  star: Star,
  move: GripVertical,
  external: ExternalLink,
  more: EllipsisVertical,
  help: CircleHelp,
  filter: Filter,
  adjust: SlidersHorizontal,
  grid: LayoutGrid,
  cards: LayoutList,
  rows: Rows3,
  map: MapIcon,
  clock: Clock,
  "a-z": ArrowDownAZ,
  book: BookOpen,
  "journal-book": BookOpenText,
  fauna: PawPrint,
  flora: Leaf,
  archive: Archive,
  unarchive: ArchiveRestore,
  restore: Undo2,
  copy: Copy,
  preview: Eye,
  challenge: Scale,
  new: Sparkles,
  "chevron-down": ChevronDown,
  "chevron-left": ChevronLeft,
  "chevron-right": ChevronRight,
  author: UserPen,
  oldest: ClockArrowUp,
} satisfies Record<string, LucideIcon>;

/** The brand mark is the application's own drawing. */
const LOGO =
  "M12 3a9 9 0 1 0 9 9M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M18 4.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3M6.5 17a1 1 0 1 0 0 2 1 1 0 0 0 0-2";

export type IconName = keyof typeof ICONS | "logo";

/** Decorative line icon. Put the meaning in visible text or the control's accessible name. */
export function Icon({ name }: { name: IconName }) {
  if (name === "logo") {
    return (
      <svg
        className="icon"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d={LOGO} />
      </svg>
    );
  }
  const Drawing = ICONS[name];
  return <Drawing className="icon" strokeWidth={1.75} aria-hidden="true" focusable="false" />;
}
