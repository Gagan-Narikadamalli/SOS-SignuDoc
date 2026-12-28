import Link from "next/link";
import { ArrowUpRight, FileText, LayoutTemplate } from "lucide-react";
import type { DashboardEnvelopeListItem } from "@/lib/envelopes";
import type { TemplateListItem } from "@/lib/templates";
import { StatusPill } from "@/components/dashboard/dashboard-documents-surface";

export function DocumentResults({
  documents,
  empty = "No documents found.",
}: {
  documents: readonly DashboardEnvelopeListItem[];
  empty?: string;
}) {
  if (!documents.length)
    return (
      <p className="px-5 py-8 text-center text-sm text-(--secondary)">
        {empty}
      </p>
    );
  return (
    <ul className="divide-y divide-(--border)">
      {documents.map((doc) => (
        <li key={doc.id}>
          <Link
            href={`/envelopes/${doc.id}`}
            className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3.5 transition-colors hover:bg-(--accent-softer)"
          >
            <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-(--surface) text-(--accent-ink)">
              <FileText aria-hidden="true" className="size-5" />
            </div>
            <div className="min-w-[9rem] flex-1">
              <span
                className="block truncate text-sm font-bold text-(--fg)"
                title={doc.title}
              >
                {doc.title}
              </span>
              <span className="block truncate text-xs text-(--secondary)">
                {doc.contextLine}
              </span>
              {doc.senderLabel && (
                <span className="block truncate text-xs text-(--secondary)">
                  Sender: {doc.senderLabel}
                </span>
              )}
            </div>
            <div className="ml-auto flex shrink-0 flex-wrap items-center gap-2">
              <StatusPill envelope={doc} />
              <span className="hidden text-xs text-(--secondary) md:block">
                {doc.createdAtLabel}
              </span>
              <ArrowUpRight
                className="size-4 text-(--tertiary)"
                aria-hidden="true"
              />
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function TemplateResults({
  templates,
  empty = "No templates found.",
}: {
  templates: readonly TemplateListItem[];
  empty?: string;
}) {
  if (!templates.length)
    return (
      <p className="px-5 py-8 text-center text-sm text-(--secondary)">
        {empty}
      </p>
    );
  return (
    <ul className="divide-y divide-(--border)">
      {templates.map((template) => (
        <li key={template.id}>
          <Link
            href={`/templates/${template.id}/use`}
            className="flex items-center gap-3 px-4 py-4 transition-colors hover:bg-(--accent-softer)"
          >
            <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-(--accent-soft) text-(--accent-ink)">
              <LayoutTemplate aria-hidden="true" className="size-5" />
            </div>
            <div className="min-w-0 flex-1">
              <span
                className="block truncate text-sm font-bold text-(--fg)"
                title={template.name}
              >
                {template.name}
              </span>
              <span className="block truncate text-xs text-(--secondary)">
                {template.pageCountLabel} · {template.fieldCountLabel}
              </span>
            </div>
            <ArrowUpRight
              className="size-4 shrink-0 text-(--tertiary)"
              aria-hidden="true"
            />
          </Link>
        </li>
      ))}
    </ul>
  );
}
