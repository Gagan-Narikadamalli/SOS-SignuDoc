import { TemplatesShell } from "@/components/templates/templates-shell";
import { getAuthSession } from "@/lib/auth/server";
import { getDb } from "@/lib/db/connection";
import { listTemplatesForUser } from "@/lib/templates";

export default async function TemplatesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const params = await searchParams;
  const search = ((Array.isArray(params.q) ? params.q[0] : params.q) ?? "")
    .trim()
    .slice(0, 160);
  let templates: Awaited<ReturnType<typeof listTemplatesForUser>> = [];
  let initialState: "error" | undefined;

  try {
    const session = await getAuthSession();

    templates = session
      ? await listTemplatesForUser(session.user.id, getDb())
      : [];
  } catch {
    initialState = "error";
  }

  return (
    <TemplatesShell
      key={search}
      initialSearch={search}
      initialState={initialState}
      templates={templates}
    />
  );
}
