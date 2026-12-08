import { NextResponse } from "next/server";
import { requireVerifiedSenderSession } from "@/lib/auth/route-session";
import { getTemplateSourceForSender, TemplateError } from "@/lib/templates";
export async function GET(request: Request, context: {params: Promise<{id: string}>}) {
 const session = await requireVerifiedSenderSession(request);
 if (session instanceof Response) return session;
 try {
  const source = await getTemplateSourceForSender(session.user.id, (await context.params).id);
  return new Response(source.pdf.slice().buffer as ArrayBuffer, {headers: {"content-type":"application/pdf","cache-control":"private, no-store","x-content-type-options":"nosniff"}});
 } catch (error) { return NextResponse.json({error: error instanceof TemplateError ? error.message : "Unable to load PDF."}, {status: error instanceof TemplateError ? error.statusCode : 500}); }
}
