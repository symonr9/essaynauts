"use client";

import type { ReactNode, Ref } from "react";
import { HelpButton } from "./help-button";
import type { HelpTopicId } from "../shared/topics";
import { BackLink } from "@/ui/back-link";
import { Icon, type IconName } from "@/ui/icon";
import { useWindow } from "@/ui/in-window";
import { InPageTop, PageTop, WINDOW_TITLE } from "@/ui/page-top";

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
  /** Where Back leads when the reader opened this page directly. Shows a back link above the title. */
  back?: string;
  /** A row under the title, such as search, sort and view. It stays in view with the title. */
  tools?: ReactNode;
  /** Join the top that the page already shows, such as one holding a back link while this page loads. */
  joined?: boolean;
}

/** The title row every page starts with. It stays at the top of the window while the page scrolls. */
export function PageHeader(props: PageHeaderProps) {
  const { title, icon, help, actions, lead, headingRef, back, tools, joined } = props;
  const around = useWindow();
  const content = (
    <>
      <header className="page-header">
        <div className="page-title-row">
          <h1
            id={around ? WINDOW_TITLE : undefined}
            className="page-title"
            ref={headingRef}
            tabIndex={headingRef ? -1 : undefined}
          >
            {icon && <Icon name={icon} />}
            <span>{title}</span>
          </h1>
          {help && <HelpButton topic={help} />}
          {actions && <div className="page-actions">{actions}</div>}
        </div>
        {lead && <p className="quiet page-lead">{lead}</p>}
      </header>
      {tools}
    </>
  );
  if (joined) return <InPageTop slot="head">{content}</InPageTop>;
  return <PageTop back={back && <BackLink home={back} />}>{content}</PageTop>;
}
