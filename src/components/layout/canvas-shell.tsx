import Link from "next/link";
import type { MouseEvent, ReactNode } from "react";

import { ChevronLeftIcon } from "@/components/layout/nav-items";
import { Button } from "@/components/ui/button";
import { EditorBrandMark } from "@/components/layout/brand";

type CanvasShellProps = {
  backHref: string;
  backLabel: string;
  children: ReactNode;
  nextDisabled?: boolean;
  nextHref?: string;
  nextLabel?: string;
  nextLoading?: boolean;
  /** Runs before the Back link navigates; it can prevent the navigation. */
  onBack?: (event: MouseEvent<HTMLAnchorElement>) => void;
  onNext?: () => void;
  stepLabel: string;
  title: string;
};

export function CanvasShell({
  backHref,
  backLabel,
  children,
  nextDisabled = true,
  nextHref,
  nextLabel,
  nextLoading = false,
  onBack,
  onNext,
  stepLabel,
  title,
}: CanvasShellProps) {
  const nextButtonLabel = nextLoading ? "Loading..." : (nextLabel ?? "Next");

  return (
    <div className="min-h-screen bg-(--page)">
      <header className="workspace-topbar sticky top-0 z-20 shadow-(--shadow-xs)">
        <div className="flex min-h-[4.5rem] items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link
            className="btn-quiet min-h-11 px-3.5"
            href={backHref}
            onClick={onBack}
          >
            <ChevronLeftIcon aria-hidden="true" className="-ml-1 size-4" />
            {backLabel}
          </Link>
          <div className="flex min-w-0 flex-1 items-center justify-center gap-3 text-center">
            <span className="hidden shrink-0 sm:block">
              <EditorBrandMark />
            </span>
            <div className="min-w-0">
              <p className="truncate text-base font-extrabold tracking-[-0.02em] text-(--fg) sm:text-lg">
                {title}
              </p>
              <p className="section-eyebrow mt-0.5">{stepLabel}</p>
            </div>
          </div>
          {nextHref && !nextDisabled && !nextLoading ? (
            <Button asChild>
              <Link href={nextHref}>{nextButtonLabel}</Link>
            </Button>
          ) : (
            <Button disabled={nextDisabled || nextLoading} onClick={onNext}>
              {nextButtonLabel}
            </Button>
          )}
        </div>
      </header>
      <main className="min-h-[calc(100vh-73px)]">{children}</main>
    </div>
  );
}
