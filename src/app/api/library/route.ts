import { requireVerifiedSenderSession } from "@/lib/auth/route-session";
import {
  changeLibrary,
  LibraryError,
  libraryActionSchema,
} from "@/lib/document-library";
import { logRouteError } from "@/lib/security/logging";
import { getClientIpAddress, getRequestPathname } from "@/lib/security/request";

export async function POST(request: Request) {
  const session = await requireVerifiedSenderSession(request);
  if (session instanceof Response) return session;
  const parsed = libraryActionSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success)
    return Response.json({ error: "Invalid library action." }, { status: 400 });
  try {
    return Response.json(await changeLibrary(session.user.id, parsed.data), {
      headers: { "cache-control": "private, no-store" },
    });
  } catch (error) {
    if (error instanceof LibraryError)
      return Response.json({ error: error.message }, { status: error.status });
    logRouteError(error, {
      category: "library_action_failure",
      message: "Library operation failed.",
      ipAddress: getClientIpAddress(request.headers),
      path: getRequestPathname(request),
      userId: session.user.id,
    });
    return Response.json(
      { error: "Unable to update the library. Please retry." },
      { status: 500 },
    );
  }
}
