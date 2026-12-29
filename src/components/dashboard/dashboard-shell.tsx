"use client";

import {
  CreateFolderButton,
  LibraryControls,
  useLibraryManager,
} from "@/components/library/library-controls";
import type { LibraryFolder, LibraryView } from "@/lib/library-types";
import { PlusIcon } from "lucide-react";
import { useState, useTransition, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";

import type { DashboardEnvelopeListItem } from "@/lib/envelopes";
import {
  DashboardDocumentsHeader,
  DashboardDocumentsPanel,
  dashboardHref,
  type DashboardDisplay,
  type DashboardSort,
  type DashboardFilter,
  type DashboardPagination,
  type DashboardShellState,
  type DashboardView,
} from "@/components/dashboard/dashboard-documents-surface";
import { DocumentThumbnail } from "@/components/shared/document-thumbnail";
import { ShellButton } from "@/components/shared/form-shell";

type DashboardShellProps = {
  envelopes?: readonly DashboardEnvelopeListItem[];
  library?: LibraryView;
  folders?: LibraryFolder[];
  folder?: string;
  dateFrom?: string;
  dateTo?: string;
  /** The search the page was loaded with, run on the server. */
  initialSearch?: string;
  initialState?: DashboardShellState;
  selectedFilter?: DashboardFilter;
  sort?: DashboardSort;
  display?: DashboardDisplay;
  pagination?: DashboardPagination;
  /** Whose envelopes are listed, when there is a choice. */
  view?: DashboardView;
  /** The views this person can choose from. */
  views?: readonly DashboardView[];
};

export function DashboardShell({
  envelopes: providedEnvelopes,
  library = "active",
  folders = [],
  folder = "",
  dateFrom = "",
  dateTo = "",
  initialSearch = "",
  initialState = "default",
  selectedFilter = "All",
  sort = "newest",
  display = "list",
  pagination,
  view,
  views,
}: DashboardShellProps) {
  const [searchValue, setSearchValue] = useState(initialSearch);
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const envelopes =
    initialState === "empty"
      ? ([] as readonly DashboardEnvelopeListItem[])
      : (providedEnvelopes ?? []);
  const isError = initialState === "error";
  const manager = useLibraryManager(
    "document",
    folders,
    envelopes.map((e) => ({ ...e, name: e.title })),
  );

  function navigate(patch: {
    filter?: DashboardFilter;
    sort?: DashboardSort;
    display?: DashboardDisplay;
    search?: string;
    library?: LibraryView;
    folder?: string;
    dateFrom?: string;
    dateTo?: string;
  }) {
    startTransition(() =>
      router.push(
        dashboardHref({
          view: view ?? "mine",
          search: searchValue,
          filter: selectedFilter,
          sort,
          display,
          library,
          folder,
          dateFrom,
          dateTo,
          ...patch,
          ...((patch.library && patch.library !== "active") || patch.folder
            ? { view: "mine" as const }
            : {}),
        }),
      ),
    );
  }
  function handleSearchChange(event: ChangeEvent<HTMLInputElement>) {
    setSearchValue(event.target.value);
  }
  function handleResetFilters() {
    navigate({
      filter: "All",
      search: "",
      sort: "newest",
      dateFrom: "",
      dateTo: "",
    });
    setSearchValue("");
  }

  function handleRetry() {
    window.location.reload();
  }

  return (
    <div className="space-y-5">
      <DashboardDocumentsHeader
        view={view}
        views={views}
        folderAction={!isError && <CreateFolderButton manager={manager} />}
      />
      {!isError && (
        <LibraryControls
          manager={manager}
          view={library}
          folder={folder}
          onNavigate={(library, folder) =>
            navigate({ library, folder, filter: "All" })
          }
        />
      )}

      {initialState === "empty" ? (
        view === "all" ? (
          <EmptyInstallState />
        ) : (
          <EmptyDashboardState />
        )
      ) : (
        <DashboardDocumentsPanel
          manager={manager}
          library={library}
          folder={folder}
          dateFrom={dateFrom}
          dateTo={dateTo}
          onDatesChange={(dateFrom, dateTo) => navigate({ dateFrom, dateTo })}
          envelopes={envelopes}
          filteredEnvelopes={envelopes}
          isError={isError}
          onFilterChange={(filter) => navigate({ filter })}
          onSortChange={(sort) => navigate({ sort })}
          onDisplayChange={(display) => navigate({ display })}
          pending={pending}
          display={display}
          sort={sort}
          onReset={handleResetFilters}
          onRetry={handleRetry}
          onSearchChange={handleSearchChange}
          pagination={pagination}
          searchValue={searchValue}
          view={view}
          selectedFilter={selectedFilter}
        />
      )}
    </div>
  );
}

function EmptyInstallState() {
  return (
    <section
      className="panel px-6 py-14 text-center sm:py-20"
      data-animate="enter"
      data-animate-delay="1"
    >
      <h2 className="text-2xl font-extrabold tracking-[-0.03em] text-(--fg)">
        No envelopes yet
      </h2>
      <p className="mt-2 text-[0.9375rem] leading-6 text-(--secondary)">
        Nobody in your organization has started an envelope.
      </p>
    </section>
  );
}

function EmptyDashboardState() {
  return (
    <section
      className="panel px-6 py-14 sm:py-20"
      data-animate="enter"
      data-animate-delay="1"
    >
      <div className="mx-auto flex max-w-md flex-col items-center gap-5 text-center">
        <span className="flex h-28 items-center justify-center">
          <DocumentThumbnail title="" />
        </span>
        <div className="space-y-2">
          <h2 className="text-2xl font-extrabold tracking-[-0.03em] text-(--fg)">
            No documents yet
          </h2>
          <p className="text-[0.9375rem] leading-6 text-(--secondary)">
            Upload a PDF and send it for signatures in minutes.
          </p>
        </div>
        <ShellButton href="/envelopes/new">
          <PlusIcon
            aria-hidden="true"
            className="size-[1.125rem]"
            strokeWidth={2.4}
          />
          New envelope
        </ShellButton>
      </div>
    </section>
  );
}
