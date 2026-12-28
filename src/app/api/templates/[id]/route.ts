import { NextResponse } from "next/server";

import { requireVerifiedSenderSession } from "@/lib/auth/route-session";
import { changeLibrary, LibraryError } from "@/lib/document-library";
import { logRouteError } from "@/lib/security/logging";
import { getClientIpAddress, getRequestPathname } from "@/lib/security/request";
import { z } from "zod";
import {
  duplicateTemplate,
  saveTemplateDesign,
  readTemplatePdf,
  TemplateError,
} from "@/lib/templates";

type TemplateRouteContext = {
  params: Promise<{
    id: string;
  }>;
};

export async function DELETE(request: Request, context: TemplateRouteContext) {
  const sessionResult = await requireVerifiedSenderSession(request);

  if (sessionResult instanceof Response) {
    return sessionResult;
  }

  const session = sessionResult;
  const { id } = await context.params;

  try {
    await changeLibrary(session.user.id, {
      action: "trash",
      kind: "template",
      ids: [id],
    });

    return NextResponse.json({ deletedTemplateId: id }, { status: 200 });
  } catch (error) {
    if (error instanceof LibraryError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }

    logRouteError(error, {
      category: "template_delete_failure",
      ipAddress: getClientIpAddress(request.headers),
      message: "Unexpected failure while deleting a template.",
      path: getRequestPathname(request),
      userId: session.user.id,
    });

    return NextResponse.json(
      { error: "Unable to delete this template." },
      { status: 500 },
    );
  }
}

export async function GET(request: Request, context: TemplateRouteContext) {
  const session = await requireVerifiedSenderSession(request);
  if (session instanceof Response) return session;
  const { id } = await context.params;
  const pdf = await readTemplatePdf(session.user.id, id);
  if (!pdf) return new Response(null, { status: 404 });
  return new Response(new Blob([new Uint8Array(pdf)]).stream(), {
    headers: {
      "Content-Type": "application/pdf",
      "Cache-Control": "private, no-store",
      "Content-Disposition": "inline; filename=template.pdf",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function PUT(request: Request, context: TemplateRouteContext) {
  const session = await requireVerifiedSenderSession(request);
  if (session instanceof Response) return session;
  const { id } = await context.params;
  try {
    const input = z
      .object({
        name: z.string(),
        roles: z.array(z.unknown()),
        fields: z.array(z.unknown()),
        revision: z.number().int().nonnegative(),
      })
      .parse(await request.json().catch(() => null));
    return NextResponse.json(
      await saveTemplateDesign(session.user.id, input, {
        id,
        revision: input.revision,
      }),
    );
  } catch (error) {
    if (error instanceof TemplateError)
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode },
      );
    if (error instanceof z.ZodError)
      return NextResponse.json(
        { error: error.issues[0]?.message },
        { status: 400 },
      );
    throw error;
  }
}

export async function POST(request: Request, context: TemplateRouteContext) {
  const session = await requireVerifiedSenderSession(request);
  if (session instanceof Response) return session;
  const { id } = await context.params;
  try {
    const { name } = z
      .object({ name: z.string() })
      .parse(await request.json().catch(() => null));
    return NextResponse.json(
      await duplicateTemplate(session.user.id, id, name),
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof TemplateError)
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode },
      );
    if (error instanceof z.ZodError)
      return NextResponse.json(
        { error: "Enter a template name of up to 160 characters." },
        { status: 400 },
      );
    throw error;
  }
}
