import { NextResponse } from "next/server";
import { requireVerifiedSenderSession } from "@/lib/auth/route-session";
import { EnvelopeMutationError, prepareManualCompletionDrafts, prepareManualSigningDrafts } from "@/lib/envelopes";
import { applyRateLimit, buildRateLimitKey } from "@/lib/security/route-controls";
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await requireVerifiedSenderSession(request);
  if (session instanceof Response) return session;
  const { id } = await context.params;
  const limited = await applyRateLimit({category: "envelope_nudge", key: buildRateLimitKey(["gmail-drafts", session.user.id, id]), limit: 10, request, userId: session.user.id, windowMs: 60 * 60 * 1000});
  if (limited) return limited;
  try {
    const body = await request.json().catch(() => null);
    const drafts = body?.kind === "completion" ? await prepareManualCompletionDrafts(session.user.id, id) : await prepareManualSigningDrafts(session.user.id, id, session.user.email, session.user.name || session.user.email);
    return NextResponse.json({ drafts }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof EnvelopeMutationError ? error.message : "Unable to prepare Gmail drafts." }, { status: error instanceof EnvelopeMutationError ? error.statusCode : 500, headers: { "cache-control": "private, no-store" } });
  }
}
