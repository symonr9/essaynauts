import Link from "next/link";
import type { ComponentProps } from "react";
import { Icon, type IconName } from "./icon";

interface IconLinkProps extends Omit<ComponentProps<typeof Link>, "children"> {
  icon: IconName;
  /** Its accessible name and its tooltip. */
  label: string;
}

/** A link that shows only its icon, like a button with `iconOnly`. */
export function IconLink({ icon, label, ...props }: IconLinkProps) {
  return (
    <Link className="button" data-icon-only="" aria-label={label} data-tip={label} {...props}>
      <Icon name={icon} />
    </Link>
  );
}
