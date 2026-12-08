import { NextResponse } from "next/server";
import { requireVerifiedSenderSession } from "@/lib/auth/route-session";
import { getSenderFieldLayout, saveSenderFieldLayout, TemplateError } from "@/lib/templates";
import { ZodError } from "zod";
type Context = { params: Promise<{ id: string }> };
const headers = { "cache-control": "private, no-store" };
function failure(error: unknown) {
  return NextResponse.json({ error: error instanceof TemplateError ? error.message : error instanceof ZodError ? error.issues[0]?.message : "Unable to load or save the sender field layout." }, { status: error instanceof TemplateError ? error.statusCode : error instanceof ZodError ? 400 : 500, headers });
}
export async function GET(request: Request, context: Context) {
  const session = await requireVerifiedSenderSession(request);
  if (session instanceof Response) return session;
  try { return NextResponse.json(await getSenderFieldLayout(session.user.id, (await context.params).id), { headers }); } catch (error) { return failure(error); }
}
export async function PUT(request: Request, context: Context) {
  const session = await requireVerifiedSenderSession(request);
  if (session instanceof Response) return session;
  try { const fields = await saveSenderFieldLayout(session.user.id, (await context.params).id, await request.json()); return NextResponse.json({fields}, {headers}); } catch (error) { return failure(error); }
}
