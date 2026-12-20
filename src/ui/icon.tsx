const PATHS = {
  logo: "M12 3a9 9 0 1 0 9 9M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M18 4.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3M6.5 17a1 1 0 1 0 0 2 1 1 0 0 0 0-2",
  home: "M4 11 12 4l8 7M6 10v10h12V10M10 20v-6h4v6",
  library: "M5 4v16M9 4v16M13 5l5 15M4 20h16",
  quote: "M10 7H5v6h4c0 2-1 3.5-3 4M19 7h-5v6h4c0 2-1 3.5-3 4",
  prompt: "M9 18h6M10 21h4M8.5 15a6 6 0 1 1 7 0c-.7.6-.9 1.3-1 3h-5c-.1-1.700-.3-2.400-1-3",
  essay: "M13 4H6v16h12v-8M9 12h4M9 16h6M12 12l7.500-8 1.500 1.500-7 7.500z",
  journal: "M12 21v-9M12 12c0-4-3-5-7-5 0 4 3 5 7 5M12 10c0-4 3-6 7-6 0 4-3 6-7 6M7 21h10",
  worlds: "M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10M3 15c3 2 15-4 18-8-1-2-6-1-11 2s-8 5-7 6",
  subject: "M6 6h5v5H6zM13 13h5v5h-5zM11 8.500h4.500V13",
  trash: "M5 7h14M10 4h4M7 7l1 13h8l1-13M10 11v5M14 11v5",
  settings: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4M9 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4",
  moon: "M19 14.500A8 8 0 0 1 9.500 5 8 8 0 1 0 19 14.500",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2",
  plus: "M12 5v14M5 12h14",
  check: "m5 12 5 5 9-10",
  warn: "M12 4 3 20h18zM12 10v4M12 17v.500",
  info: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 11v5M12 8v.500",
  close: "m6 6 12 12M18 6 6 18",
  search: "M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12M16 16l4 4",
  download: "M12 4v11M7 11l5 5 5-5M5 20h14",
  lock: "M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3",
  back: "M19 12H5M11 6l-6 6 6 6",
  next: "M5 12h14M13 6l6 6-6 6",
  panel: "M4 5h16v14H4zM15 5v14",
  focus: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5",
  bold: "M7 5h6a3.500 3.500 0 0 1 0 7H7zM7 12h7a3.500 3.500 0 0 1 0 7H7z",
  italic: "M10 5h7M7 19h7M14 5l-4 14",
  strike: "M5 12h14M16 7c-1-2-7-3-8 0M8 17c1 2 8 3 8-1",
  list: "M9 6h11M9 12h11M9 18h11M4.500 6h.1M4.500 12h.1M4.500 18h.1",
  ordered: "M10 6h10M10 12h10M10 18h10M4 5l1-.500V9M4 14h2l-2 3h2",
  task: "M4 6h4v4H4zM11 8h9M4 15h4v4H4zM11 17h9",
  link: "M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1",
  code: "m8 7-5 5 5 5M16 7l5 5-5 5",
  table: "M4 5h16v14H4zM4 10h16M4 14.500h16M10 5v14",
  image: "M4 5h16v14H4zM8.500 9a1 1 0 1 0 0 .1M4 17l5-5 4 4 3-3 4 4",
  footnote: "M4 18 9 6l5 12M6 14h6M17 5l2-1v6",
  star: "m12 4 2.500 5.200 5.500.800-4 4 1 5.700-5-2.700-5 2.700 1-5.700-4-4 5.500-.800z",
  move: "M9 5h.1M15 5h.1M9 12h.1M15 12h.1M9 19h.1M15 19h.1",
  external: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6",
} as const;

export type IconName = keyof typeof PATHS;

/** Decorative line icon. Put the meaning in visible text or the control's accessible name. */
export function Icon({ name }: { name: IconName }) {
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
      <path d={PATHS[name]} />
    </svg>
  );
}
