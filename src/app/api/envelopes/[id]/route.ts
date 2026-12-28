import { NextResponse } from "next/server";

import { requireVerifiedSenderSession } from "@/lib/auth/route-session";
import { changeLibrary, LibraryError } from "@/lib/document-library";
import { logRouteError } from "@/lib/security/logging";
import { getClientIpAddress, getRequestPathname } from "@/lib/security/request";

type EnvelopeRouteContext = {
  params: Promise<{
    id: string;
  }>;
};

export async function DELETE(request: Request, context: EnvelopeRouteContext) {
  const sessionResult = await requireVerifiedSenderSession(request);

  if (sessionResult instanceof Response) {
    return sessionResult;
  }

  const session = sessionResult;
  const { id } = await context.params;

  try {
    await changeLibrary(session.user.id, {
      action: "trash",
      kind: "document",
      ids: [id],
    });

    return NextResponse.json(
      {
        deletedEnvelopeId: id,
        redirectPath: "/dashboard",
      },
      { status: 200 },
    );
  } catch (error) {
    if (error instanceof LibraryError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }

    logRouteError(error, {
      category: "draft_envelope_delete_failure",
      ipAddress: getClientIpAddress(request.headers),
      message: "Unexpected failure while deleting a draft envelope.",
      path: getRequestPathname(request),
      userId: session.user.id,
    });

    return NextResponse.json(
      { error: "Unable to delete this draft envelope." },
      { status: 500 },
    );
  }
}
