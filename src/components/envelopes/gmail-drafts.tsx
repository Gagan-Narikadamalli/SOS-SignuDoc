"use client";

export type GmailDraft = { to: string; subject: string; body: string };
export function gmailComposeUrl(draft: GmailDraft): string {
  const params = new URLSearchParams({ view: "cm", fs: "1", to: draft.to, su: draft.subject, body: draft.body });
  return "https://mail.google.com/mail/?" + params.toString();
}
export function GmailDraftList({ drafts }: { drafts: readonly GmailDraft[] }) {
  return <div className="space-y-2 my-3"><p className="text-sm font-semibold">Open each draft in your desired Gmail account and click Send. No email is sent automatically.</p>{drafts.map((draft, index) => <a key={index} href={gmailComposeUrl(draft)} target="_blank" rel="noopener noreferrer" className="flex items-center justify-between rounded-lg border border-(--border) px-3 py-2 text-sm font-semibold text-(--fg) hover:underline"><span className="break-all">{draft.to}</span><span className="ml-2 shrink-0">Open Gmail ↗</span></a>)}</div>;
}
