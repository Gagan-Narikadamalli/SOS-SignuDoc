import type { ReactNode } from "react";

type PageHeaderProps = {
  action?: ReactNode;
  description?: string;
  title: string;
};

/** The heading that opens a page: its title, one line about it, one action. */
export function PageHeader({ action, description, title }: PageHeaderProps) {
  return (
    <div
      className="flex flex-col gap-3 pb-2 sm:flex-row sm:items-center sm:justify-between"
      data-animate="enter"
    >
      <div className="min-w-0 space-y-1.5">
        <h1 className="text-[clamp(1.5rem,2.4vw,1.875rem)] font-bold leading-[1.15] tracking-[-0.03em] text-(--fg)">
          {title}
        </h1>
        {description ? (
          <p className="max-w-2xl text-sm leading-6 text-(--secondary)">
            {description}
          </p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
