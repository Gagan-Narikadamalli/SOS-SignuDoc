import { listLibraryFolders } from "@/lib/document-library";
import {
  parseLibraryView,
  parseFolder,
  type LibraryFolder,
} from "@/lib/library-types";
import { TemplatesShell } from "@/components/templates/templates-shell";
import { getAuthSession } from "@/lib/auth/server";
import { getDb } from "@/lib/db/connection";
import { listTemplatesForUser } from "@/lib/templates";

export default async function TemplatesPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string | string[];
    library?: string;
    folder?: string;
    sort?: string;
  }>;
}) {
  const params = await searchParams;
  const search = ((Array.isArray(params.q) ? params.q[0] : params.q) ?? "")
    .trim()
    .slice(0, 160);
  const library = parseLibraryView(params.library);
  const folder = parseFolder(params.folder);
  let folders: LibraryFolder[] = [];
  let templates: Awaited<ReturnType<typeof listTemplatesForUser>> = [];
  let initialState: "error" | undefined;

  try {
    const session = await getAuthSession();

    templates = session
      ? await listTemplatesForUser(session.user.id, getDb(), {
          library,
          folder,
        })
      : [];
    if (session) folders = await listLibraryFolders(session.user.id, getDb());
  } catch {
    initialState = "error";
  }

  return (
    <TemplatesShell
      key={search + ":" + library + ":" + folder}
      library={library}
      folder={folder}
      folders={folders}
      initialSort={params.sort}
      initialSearch={search}
      initialState={initialState}
      templates={templates}
    />
  );
}
