"use client";

import { api } from "@/ui/api";
import { Confirm } from "@/ui/controls";
import type { IconName } from "@/ui/icon";
import type { MenuItem } from "@/ui/menu";
import { displayTitle } from "../shared/essays";

export type MoveName = "archive" | "unarchive" | "trash" | "restore";
interface Move {
  action: string;
  /** What its button says once the question is asked, when that is more exact. */
  confirm?: string;
  icon: IconName;
  title: (name: string) => string;
  text: string;
  tone: "primary" | "danger";
  done: string;
}

/** Each move asks first. Trash is the only one that takes an essay out of reach, so it alone reads as danger. */
export const MOVES: Record<MoveName, Move> = {
  archive: {
    action: "Archive",
    icon: "archive",
    title: (name) => `Archive "${name}"?`,
    text: "Archived essays keep their status and links. You can unarchive it at any time.",
    tone: "primary",
    done: "is archived.",
  },
  unarchive: {
    action: "Unarchive",
    icon: "unarchive",
    title: (name) => `Unarchive "${name}"?`,
    text: "It goes back to your essays with its status and links.",
    tone: "primary",
    done: "is back with your essays.",
  },
  trash: {
    action: "Delete",
    confirm: "Move to Trash",
    icon: "trash",
    title: (name) => `Delete "${name}"?`,
    text: "It moves to Trash with its links, reflections and Fauna. You can restore it, or delete it forever there.",
    tone: "danger",
    done: "is in Trash.",
  },
  restore: {
    action: "Restore",
    icon: "restore",
    title: (name) => `Restore "${name}"?`,
    text: "It comes back with its links, reflections and Fauna.",
    tone: "primary",
    done: "is restored.",
  },
};

export const moveItem = (name: MoveName, onSelect: () => void): MenuItem => ({
  label: MOVES[name].action,
  icon: MOVES[name].icon,
  onSelect,
  ...(name === "trash" && { danger: true, divided: true }),
});

export const moveEssay = (id: string, name: MoveName) => api("POST", `/essays/${id}/move/${name}`);

interface MoveQuestionProps {
  essay: { title: string } | null;
  name: MoveName;
  onClose: () => void;
  onConfirm: () => void;
}

/** Ask before an essay moves. It shows while there is an essay to ask about. */
export function MoveQuestion({ essay, name, onClose, onConfirm }: MoveQuestionProps) {
  const { title, text, action, confirm, tone } = MOVES[name];
  return (
    <Confirm
      title={essay ? title(displayTitle(essay.title)) : ""}
      open={essay !== null}
      action={confirm ?? action}
      tone={tone}
      cancel="Keep it here"
      onClose={onClose}
      onConfirm={onConfirm}
    >
      <p>{text}</p>
    </Confirm>
  );
}
