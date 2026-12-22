"use client";

import { useRouter } from "next/navigation";
import { ActionMenu, type MenuItem } from "@/ui/menu";

/** What can be done with a book from its page or any list. */
export function BookMenu({ id, title, more = [] }: { id: string; title: string; more?: MenuItem[] }) {
  const router = useRouter();
  const open = (path: string) => () => router.push(path);
  return (
    <ActionMenu
      className="card-menu"
      label={`Actions for ${title}`}
      items={[
        { label: "Save a Quote", icon: "quote", onSelect: open(`/notes/new?kind=quote&book=${id}`) },
        { label: "Add a Note", icon: "plus", onSelect: open(`/notes/new?kind=thought&book=${id}`) },
        { label: "Start an essay", icon: "essay", onSelect: open(`/essays/new?book=${id}`) },
        ...more,
      ]}
    />
  );
}
