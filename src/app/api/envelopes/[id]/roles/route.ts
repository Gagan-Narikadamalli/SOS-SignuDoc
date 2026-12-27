import { NextResponse } from "next/server";
import { z } from "zod";
import { requireVerifiedSenderSession } from "@/lib/auth/route-session";
import { addDraftRecipientRole, EnvelopeMutationError } from "@/lib/envelopes";
import { logRouteError } from "@/lib/security/logging";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await requireVerifiedSenderSession(request);
  if (session instanceof Response) return session;
  const { id } = await params;
  const parsed = z
    .object({ name: z.string().trim().max(120).optional() })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ error: "Invalid role name." }, { status: 400 });
  try {
    return NextResponse.json(
      await addDraftRecipientRole(session.user.id, id, parsed.data.name),
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof EnvelopeMutationError)
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode },
      );
    logRouteError(error, {
      category: "draft_recipient_role_failure",
      message: "Unable to add a draft recipient role.",
      userId: session.user.id,
    });
    return NextResponse.json(
      { error: "Unable to add recipient role." },
      { status: 500 },
    );
  }
}
