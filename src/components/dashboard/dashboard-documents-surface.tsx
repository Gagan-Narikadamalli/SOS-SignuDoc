import {
  LibraryMenuItems,
  type LibraryManager,
} from "@/components/library/library-controls";
import type { LibraryView } from "@/lib/library-types";
import {
  PlusIcon,
  SearchIcon,
  Grid2X2,
  List,
  Ellipsis,
  FileText,
  Pencil,
  Download,
  Clock3,
  CheckCircle2,
  XCircle,
  Ban,
  FilePenLine,
  Folder,
} from "lucide-react";
import Link from "next/link";
import type { ChangeEventHandler, ReactNode } from "react";

import { cn } from "@/lib/cn";
import type { DashboardEnvelopeListItem } from "@/lib/envelopes";
import {
  DocumentThumbnail,
  SampleDocumentPage,
} from "@/components/shared/document-thumbnail";
import { ShellButton, StaticShellButton } from "@/components/shared/form-shell";
import { PageHeader } from "@/components/shared/page-header";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export type DashboardShellState = "default" | "empty" | "error";

/**
 * Whose envelopes the dashboard lists: one's own, one's teams' too, or, for
 * an administrator, everyone's.
 */
export type DashboardView = "all" | "mine" | "team";

const dashboardViews: readonly DashboardView[] = ["mine", "team", "all"];

const viewLabels: Record<DashboardView, string> = {
  all: "Everyone's",
  mine: "Mine",
  team: "My team",
};

/** The view named in the address, or one's own envelopes. */
export function parseDashboardView(value: string): DashboardView {
  return dashboardViews.find((view) => view === value) ?? "mine";
}

/** The dashboard's address for one view. */
export function dashboardViewHref(view: DashboardView): string {
  return view === "mine" ? "/dashboard" : `/dashboard?view=${view}`;
}

/** Links to the pages before and after this one, when there are any. */
export type DashboardPagination = {
  newerHref?: string;
  olderHref?: string;
};

export type DashboardFilter =
  | "All"
  | "Draft"
  | "Sent"
  | "Completed"
  | "Declined"
  | "Voided"
  | "Expired"
  | "Expiring soon";

type EnvelopeStatus = "draft" | "sent" | "completed" | "declined" | "voided";

export const filterOptions: readonly DashboardFilter[] = [
  "All",
  "Draft",
  "Sent",
  "Completed",
  "Declined",
  "Voided",
  "Expired",
  "Expiring soon",
];

export const dashboardStatusFilterMap: Record<
  Exclude<DashboardFilter, "All" | "Expired" | "Expiring soon">,
  EnvelopeStatus
> = {
  Completed: "completed",
  Declined: "declined",
  Draft: "draft",
  Sent: "sent",
  Voided: "voided",
};

export type DashboardSort = "newest" | "oldest" | "name" | "name-desc";
export type DashboardDisplay = "list" | "grid";
export function parseDashboardFilter(value: string): DashboardFilter {
  return (
    filterOptions.find((f) => f.toLowerCase() === value.toLowerCase()) ?? "All"
  );
}
export function parseDashboardSort(value: string): DashboardSort {
  return value === "oldest" || value === "name" || value === "name-desc"
    ? value
    : "newest";
}
export function dashboardHref({
  view = "mine",
  search = "",
  filter = "All",
  sort = "newest",
  display = "list",
  page = 1,
  library = "active",
  folder = "",
  dateFrom = "",
  dateTo = "",
}: {
  view?: DashboardView;
  search?: string;
  filter?: DashboardFilter;
  sort?: DashboardSort;
  display?: DashboardDisplay;
  page?: number;
  library?: LibraryView;
  folder?: string;
  dateFrom?: string;
  dateTo?: string;
} = {}) {
  const params = new URLSearchParams();
  if (view !== "mine") params.set("view", view);
  if (search.trim()) params.set("q", search.trim().slice(0, 160));
  if (filter !== "All") params.set("status", filter.toLowerCase());
  if (sort !== "newest") params.set("sort", sort);
  if (display !== "list") params.set("display", display);
  if (page > 1) params.set("page", String(page));
  if (library !== "active") params.set("library", library);
  if (folder) params.set("folder", folder);
  if (dateFrom) params.set("from", dateFrom);
  if (dateTo) params.set("to", dateTo);
  return params.size ? "/dashboard?" + params : "/dashboard";
}

const documentsDescription = "Manage and track your documents.";

const statusLabelMap: Record<EnvelopeStatus, string> = {
  completed: "Completed",
  declined: "Declined",
  draft: "Draft",
  sent: "Sent",
  voided: "Voided",
};

const statusPillClasses: Record<EnvelopeStatus, string> = {
  completed: "pill-success",
  declined: "pill-danger",
  draft: "pill-neutral",
  sent: "pill-accent",
  voided: "pill-neutral",
};

type DashboardDocumentsHeaderProps = {
  interactive?: boolean;
  folderAction?: ReactNode;
  /** Shown when there is more than one view to choose from. */
  view?: DashboardView;
  /** The views this person can choose from. */
  views?: readonly DashboardView[];
};

type DashboardDocumentsPanelProps = {
  manager?: LibraryManager;
  library?: LibraryView;
  folder?: string;
  dateFrom?: string;
  dateTo?: string;
  onDatesChange?: (from: string, to: string) => void;
  envelopes: readonly DashboardEnvelopeListItem[];
  filteredEnvelopes: readonly DashboardEnvelopeListItem[];
  interactive?: boolean;
  isError?: boolean;
  onFilterChange?: (filter: DashboardFilter) => void;
  onReset?: () => void;
  onRetry?: () => void;
  onSearchChange?: ChangeEventHandler<HTMLInputElement>;
  onSortChange?: (sort: DashboardSort) => void;
  onDisplayChange?: (display: DashboardDisplay) => void;
  display?: DashboardDisplay;
  sort?: DashboardSort;
  pending?: boolean;
  pagination?: DashboardPagination;
  searchValue: string;
  selectedFilter: DashboardFilter;
  view?: DashboardView;
};

type EnvelopeGridProps = {
  manager?: LibraryManager;
  envelopes: readonly DashboardEnvelopeListItem[];
  interactive: boolean;
  display: DashboardDisplay;
};

type NoResultsStateProps = {
  interactive: boolean;
  onReset?: () => void;
};

type ErrorBannerProps = {
  interactive: boolean;
  onRetry?: () => void;
};

export function DashboardDocumentsHeader({
  interactive = true,
  folderAction,
  view,
  views = [],
}: DashboardDocumentsHeaderProps) {
  const label = (
    <>
      <PlusIcon
        aria-hidden="true"
        className="size-[1.125rem]"
        strokeWidth={2.4}
      />
      New envelope
    </>
  );

  return (
    <>
      <PageHeader
        action={
          interactive ? (
            <div className="flex flex-wrap items-center gap-2">
              {folderAction}
              <ShellButton href="/envelopes/new">{label}</ShellButton>
            </div>
          ) : (
            <StaticShellButton>{label}</StaticShellButton>
          )
        }
        description={
          view === "all"
            ? "Every envelope in your organization, whoever sent it."
            : view === "team"
              ? "Your envelopes, and the ones your teammates have sent."
              : documentsDescription
        }
        title={
          view === "all"
            ? "All envelopes"
            : view === "team"
              ? "Team envelopes"
              : "Documents"
        }
      />
      {view && interactive && views.length > 1 ? (
        <nav aria-label="Whose envelopes" className="segmented self-start">
          {views.map((option) => (
            <Link
              aria-current={view === option ? "page" : undefined}
              className="segmented-item"
              data-active={view === option}
              href={dashboardViewHref(option)}
              key={option}
            >
              {viewLabels[option]}
            </Link>
          ))}
        </nav>
      ) : null}
    </>
  );
}

export function DashboardDocumentsPanel({
  manager,
  library = "active",
  folder = "",
  dateFrom = "",
  dateTo = "",
  onDatesChange,
  envelopes,
  filteredEnvelopes,
  interactive = true,
  isError = false,
  onFilterChange,
  onReset,
  onRetry,
  onSearchChange,
  onSortChange,
  onDisplayChange,
  display = "grid",
  sort = "newest",
  pending = false,
  pagination,
  searchValue,
  selectedFilter,
  view,
}: DashboardDocumentsPanelProps) {
  const hasSeededEnvelopes = envelopes.length > 0;

  return (
    <section
      className="space-y-4"
      data-animate="enter"
      data-animate-delay="1"
      aria-busy={pending}
    >
      <div className="panel space-y-3 p-3 sm:p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div
            aria-label="Filter documents"
            className="flex max-w-full flex-wrap items-center gap-1"
            role="group"
          >
            {filterOptions.map((filter) => {
              const isActive = filter === selectedFilter;

              if (!interactive) {
                return (
                  <span
                    className="segmented-item"
                    data-active={isActive}
                    key={filter}
                  >
                    {filter}
                  </span>
                );
              }

              return (
                <button
                  aria-pressed={isActive}
                  className="segmented-item !min-h-9"
                  key={filter}
                  onClick={() => onFilterChange?.(filter)}
                  type="button"
                >
                  {filter}
                </button>
              );
            })}
          </div>

          {/* Search submits against the full document list, not only this page. */}
          <SearchForm interactive={interactive}>
            {library !== "active" && (
              <input type="hidden" name="library" value={library} />
            )}
            {folder && <input type="hidden" name="folder" value={folder} />}
            {dateFrom && <input type="hidden" name="from" value={dateFrom} />}
            {dateTo && <input type="hidden" name="to" value={dateTo} />}
            {selectedFilter !== "All" && (
              <input
                type="hidden"
                name="status"
                value={selectedFilter.toLowerCase()}
              />
            )}
            {sort !== "newest" && (
              <input type="hidden" name="sort" value={sort} />
            )}
            {display !== "list" && interactive && (
              <input type="hidden" name="display" value={display} />
            )}
            {view && view !== "mine" ? (
              <input name="view" type="hidden" value={view} />
            ) : null}
            <label className="flex min-h-[2.625rem] w-full items-center gap-2.5 rounded-lg border border-(--border-strong) bg-white px-3 text-(--tertiary) transition focus-within:ring-3 focus-within:ring-ring/50">
              <SearchIcon aria-hidden="true" className="size-4 shrink-0" />
              <input
                aria-label="Search by title or email..."
                className="min-w-0 flex-1 bg-transparent py-2 text-sm text-(--fg) outline-none placeholder:text-(--placeholder)"
                name="q"
                onChange={interactive ? onSearchChange : undefined}
                placeholder="Search by title or email..."
                readOnly={!interactive}
                tabIndex={interactive ? undefined : -1}
                type="search"
                maxLength={160}
                value={searchValue}
              />
            </label>
            {interactive && (
              <button className="btn-quiet shrink-0" type="submit">
                Search
              </button>
            )}
          </SearchForm>
        </div>
        {interactive && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-(--border) pt-3">
            <p className="text-xs font-medium text-(--secondary)" role="status">
              {pending
                ? "Loading documents…"
                : `${filteredEnvelopes.length} ${filteredEnvelopes.length === 1 ? "document" : "documents"}${pagination?.newerHref || pagination?.olderHref ? " on this page" : ""}`}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {onDatesChange && (
                <>
                  <label className="text-xs">
                    From{" "}
                    <input
                      type="date"
                      aria-label="Created from"
                      className="field-input !min-h-9 w-auto text-xs"
                      value={dateFrom}
                      max={dateTo || undefined}
                      onChange={(e) => onDatesChange(e.target.value, dateTo)}
                    />
                  </label>
                  <label className="text-xs">
                    To{" "}
                    <input
                      type="date"
                      aria-label="Created to"
                      className="field-input !min-h-9 w-auto text-xs"
                      value={dateTo}
                      min={dateFrom || undefined}
                      onChange={(e) => onDatesChange(dateFrom, e.target.value)}
                    />
                  </label>
                </>
              )}
              <select
                aria-label="Sort documents"
                className="field-input !min-h-9 w-auto text-xs"
                value={sort}
                onChange={(e) =>
                  onSortChange?.(parseDashboardSort(e.target.value))
                }
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="name">Name A–Z</option>
                <option value="name-desc">Name Z–A</option>
              </select>
              <div
                className="segmented !p-0.5"
                role="group"
                aria-label="Document layout"
              >
                <button
                  type="button"
                  className="segmented-item !px-2"
                  aria-label="List view"
                  aria-pressed={display === "list"}
                  onClick={() => onDisplayChange?.("list")}
                >
                  <List className="size-4" />
                </button>
                <button
                  type="button"
                  className="segmented-item !px-2"
                  aria-label="Grid view"
                  aria-pressed={display === "grid"}
                  onClick={() => onDisplayChange?.("grid")}
                >
                  <Grid2X2 className="size-4" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {isError ? (
        <ErrorBanner interactive={interactive} onRetry={onRetry} />
      ) : null}

      {filteredEnvelopes.length > 0 ? (
        <EnvelopeGrid
          envelopes={filteredEnvelopes}
          manager={manager}
          interactive={interactive}
          display={display}
        />
      ) : !isError &&
        (hasSeededEnvelopes ||
          searchValue ||
          selectedFilter !== "All" ||
          pagination?.newerHref ||
          manager) ? (
        <NoResultsState interactive={interactive} onReset={onReset} />
      ) : null}

      {!isError &&
      interactive &&
      (pagination?.newerHref || pagination?.olderHref) ? (
        <div className="flex flex-wrap items-center justify-between gap-3 px-1">
          <p className="text-xs text-(--secondary)">Browse documents</p>
          {interactive && (pagination?.newerHref || pagination?.olderHref) ? (
            <nav aria-label="Pages" className="flex items-center gap-2">
              {pagination.newerHref ? (
                <ShellButton href={pagination.newerHref} variant="secondary">
                  Previous
                </ShellButton>
              ) : null}
              {pagination.olderHref ? (
                <ShellButton href={pagination.olderHref} variant="secondary">
                  Next
                </ShellButton>
              ) : null}
            </nav>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/** A real form on the dashboard; in the landing page's picture, a box. */
function SearchForm({
  children,
  interactive,
}: {
  children: ReactNode;
  interactive: boolean;
}) {
  const className = "flex w-full min-w-0 gap-2 xl:max-w-sm";

  if (!interactive) {
    return <div className={className}>{children}</div>;
  }

  return (
    <form action="/dashboard" className={className} method="get" role="search">
      {children}
    </form>
  );
}

function ErrorBanner({ interactive, onRetry }: ErrorBannerProps) {
  return (
    <div
      className="flex flex-col gap-4 rounded-2xl bg-(--danger-soft) px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
      role="alert"
    >
      <p className="text-sm font-semibold text-(--danger)">
        We couldn&apos;t load your documents. Please try again.
      </p>
      {interactive ? (
        <ShellButton onClick={onRetry} variant="secondary">
          Retry
        </ShellButton>
      ) : (
        <StaticShellButton variant="secondary">Retry</StaticShellButton>
      )}
    </div>
  );
}

const statusIcon = {
  draft: FilePenLine,
  sent: Clock3,
  completed: CheckCircle2,
  declined: XCircle,
  voided: Ban,
};

export function StatusPill({
  envelope,
}: {
  envelope: DashboardEnvelopeListItem;
}) {
  const Icon = envelope.expired ? Clock3 : statusIcon[envelope.status];
  return (
    <span
      aria-label={`Status: ${envelope.expired ? "Expired" : statusLabelMap[envelope.status]}`}
      className={cn(
        "pill",
        envelope.expired ? "pill-warning" : statusPillClasses[envelope.status],
      )}
    >
      <Icon className="size-3.5" aria-hidden="true" />
      {envelope.statusLabel}
    </span>
  );
}

function EnvelopeGrid({
  envelopes,
  interactive,
  display,
  manager,
}: EnvelopeGridProps) {
  const list = interactive && display === "list";
  return (
    <div className={list ? "panel overflow-hidden" : ""}>
      {list && (
        <div
          aria-hidden="true"
          className={cn(
            "hidden grid-cols-[minmax(0,1fr)_156px_120px_44px] gap-4 border-b border-(--border) bg-(--surface) px-4 py-3 text-xs font-semibold text-(--secondary) md:grid",
            manager && "pl-12",
          )}
        >
          <span>Document</span>
          <span>Status</span>
          <span>Created</span>
          <span />
        </div>
      )}
      <ul
        className={
          list
            ? "divide-y divide-(--border)"
            : "grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] gap-4"
        }
      >
        {envelopes.map((envelope) => (
          <li
            className={cn(
              "relative min-w-0",
              list && "document-list-row transition-colors",
              !!manager && list && "pl-8",
            )}
            key={envelope.id}
          >
            {manager && envelope.canManage && (
              <input
                type="checkbox"
                aria-label={"Select " + envelope.title}
                className={cn(
                  "absolute left-3 z-10 size-4",
                  list ? "top-1/2 -translate-y-1/2" : "top-3",
                )}
                checked={manager.selected.includes(envelope.id)}
                onChange={() => manager.toggle(envelope.id)}
              />
            )}
            <EnvelopeCard
              envelope={envelope}
              folderName={
                manager?.folders.find((f) => f.id === envelope.folderId)?.name
              }
              interactive={interactive}
              list={list}
            />
            {interactive && (
              <EnvelopeActions
                envelope={envelope}
                list={list}
                manager={manager}
              />
            )}
          </li>
        ))}
        {!interactive && (
          <li className="min-w-0">
            <UploadCard interactive={false} />
          </li>
        )}
      </ul>
    </div>
  );
}

function EnvelopeActions({
  envelope,
  list,
  manager,
}: {
  envelope: DashboardEnvelopeListItem;
  list: boolean;
  manager?: LibraryManager;
}) {
  return (
    <div
      className={cn(
        "absolute right-2 z-10",
        list ? "top-1/2 -translate-y-1/2 md:right-3" : "top-2",
      )}
    >
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            className="btn-quiet !min-h-8 !w-9 !px-0 shadow-xs"
            type="button"
            aria-label={`Actions for ${envelope.title}`}
          >
            <Ellipsis className="size-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          {envelope.libraryState !== "trash" && (
            <>
              <DropdownMenuItem asChild>
                <Link href={`/envelopes/${envelope.id}`}>
                  <FileText />
                  View details
                </Link>
              </DropdownMenuItem>
              {envelope.status === "draft" && (
                <DropdownMenuItem asChild>
                  <Link href={`/envelopes/${envelope.id}/prepare`}>
                    <Pencil />
                    Edit draft
                  </Link>
                </DropdownMenuItem>
              )}
              {envelope.status === "completed" && (
                <DropdownMenuItem asChild>
                  <a
                    href={`/api/envelopes/${envelope.id}/download?type=signed`}
                    download
                  >
                    <Download />
                    Signed PDF
                  </a>
                </DropdownMenuItem>
              )}
            </>
          )}
          {manager && (
            <LibraryMenuItems
              manager={manager}
              item={{ ...envelope, name: envelope.title }}
            />
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function EnvelopeCard({
  envelope,
  folderName,
  interactive,
  list,
}: {
  envelope: DashboardEnvelopeListItem;
  folderName?: string;
  interactive: boolean;
  list: boolean;
}) {
  const thumbnail = (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden bg-(--surface)",
        list
          ? "h-[62px] w-[47px] rounded-md border border-(--border) p-1"
          : "h-44 rounded-lg p-3",
      )}
    >
      {interactive && envelope.libraryState !== "trash" ? (
        <DocumentThumbnail envelopeId={envelope.id} title={envelope.title} />
      ) : (
        <SampleDocumentPage seed={envelope.id} />
      )}
    </span>
  );
  const metadata = (
    <span className="block min-w-0 space-y-1">
      <span
        role="heading"
        aria-level={2}
        title={envelope.title}
        className="block truncate text-sm font-bold leading-snug text-(--fg)"
      >
        {envelope.favorite ? "★ " : ""}
        {envelope.title}
      </span>
      {envelope.senderLabel && (
        <span className="block truncate text-xs text-(--secondary)">
          <span className="sr-only">Sent by </span>
          {envelope.senderLabel}
        </span>
      )}
      <span className="block truncate text-xs text-(--tertiary)">
        {envelope.contextLine}
        {envelope.location ? " · " + envelope.location : ""}
      </span>
      {folderName && (
        <span
          className="flex min-w-0 items-center gap-1 text-xs text-(--secondary)"
          title={folderName}
        >
          <Folder aria-hidden="true" className="size-3.5 shrink-0" />
          <span className="truncate">{folderName}</span>
        </span>
      )}
    </span>
  );
  const content = list ? (
    <>
      <span className="flex min-w-0 items-center gap-3">
        {thumbnail}
        {metadata}
      </span>
      <span className="flex flex-wrap items-center gap-2 md:block">
        <StatusPill envelope={envelope} />
        <span className="text-xs text-(--tertiary) md:hidden">
          {envelope.createdAtLabel}
        </span>
      </span>
      <span className="hidden text-xs text-(--tertiary) md:block">
        {envelope.createdAtLabel}
      </span>
      <span className="hidden md:block" aria-hidden="true" />
    </>
  ) : (
    <>
      {thumbnail}
      {metadata}
      <span className="mt-auto flex flex-wrap items-center justify-between gap-2">
        <StatusPill envelope={envelope} />
        <span className="text-xs text-(--tertiary)">
          {envelope.createdAtLabel}
        </span>
      </span>
    </>
  );
  const className = list
    ? "grid min-w-0 grid-cols-1 items-center gap-2 py-3 pl-3 pr-14 md:grid-cols-[minmax(0,1fr)_156px_120px_44px] md:gap-4 md:px-4"
    : "group panel flex h-full min-w-0 flex-col gap-3 p-3 transition-shadow hover:shadow-(--shadow-lift)";
  return interactive && envelope.libraryState !== "trash" ? (
    <Link className={className} href={`/envelopes/${envelope.id}`}>
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  );
}

/** The last tile in the grid: the way to add the next document. */
function UploadCard({ interactive }: { interactive: boolean }) {
  const content = (
    <>
      <span className="inline-flex size-11 items-center justify-center rounded-[0.875rem] bg-(--accent-soft) text-(--accent)">
        <PlusIcon aria-hidden="true" className="size-5" strokeWidth={2.4} />
      </span>
      Upload a PDF
    </>
  );
  const className =
    "flex h-full min-h-[17.5rem] flex-col items-center justify-center gap-2.5 rounded-[1.25rem] border-2 border-dashed border-(--border-strong) text-sm font-bold text-(--secondary)";

  if (!interactive) {
    return <div className={className}>{content}</div>;
  }

  return (
    <Link
      className={cn(
        className,
        "transition hover:border-(--accent) hover:bg-(--accent-softer) hover:text-(--accent-ink)",
      )}
      href="/envelopes/new"
    >
      {content}
    </Link>
  );
}

function NoResultsState({ interactive, onReset }: NoResultsStateProps) {
  return (
    <div className="panel px-6 py-12 text-center">
      <div className="mx-auto max-w-md space-y-3">
        <h2 className="text-xl font-extrabold tracking-[-0.02em] text-(--fg)">
          No documents match your search
        </h2>
        <p className="text-sm leading-6 text-(--secondary)">
          Try a different title, signer email, or status filter.
        </p>
        <div className="flex justify-center pt-2">
          {interactive ? (
            <ShellButton onClick={onReset} variant="secondary">
              Reset filters
            </ShellButton>
          ) : (
            <StaticShellButton variant="secondary">
              Reset filters
            </StaticShellButton>
          )}
        </div>
      </div>
    </div>
  );
}
