"use client";

import type { ReactNode, Ref } from "react";
import { HelpButton } from "./help-button";
import type { HelpTopicId } from "../shared/topics";
import { Icon, type IconName } from "@/ui/icon";

interface PageHeaderProps {
  title: ReactNode;
  /** The same icon as the page's place in the navigation rail. */
  icon?: IconName;
  help?: HelpTopicId;
  /** Controls at the end of the title row. */
  actions?: ReactNode;
  /** A short line under the title. Keep it to one sentence. */
  lead?: ReactNode;
  headingRef?: Ref<HTMLHeadingElement>;
}

/** The title row every page starts with. */
export function PageHeader({ title, icon, help, actions, lead, headingRef }: PageHeaderProps) {
  return (
    <header className="page-header">
      <div className="page-title-row">
        <h1 className="page-title" ref={headingRef} tabIndex={headingRef ? -1 : undefined}>
          {icon && <Icon name={icon} />}
          <span>{title}</span>
        </h1>
        {help && <HelpButton topic={help} />}
        {actions && <div className="page-actions">{actions}</div>}
      </div>
      {lead && <p className="quiet page-lead">{lead}</p>}
    </header>
  );
}
