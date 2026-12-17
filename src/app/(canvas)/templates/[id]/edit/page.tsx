import { notFound } from "next/navigation";
import { TemplateDesigner } from "@/components/templates/template-designer";
import { getAuthSession } from "@/lib/auth/server";
import { getTemplateDesign } from "@/lib/templates";
import { getMaxSignersPerEnvelope } from "@/lib/signer-limit";

export default async function EditTemplate({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ preview?: string }>;
}) {
  const { id } = await params;
  const session = await getAuthSession();
  const existing = session?.user.emailVerified
    ? await getTemplateDesign(session.user.id, id)
    : null;
  if (!existing) notFound();
  return (
    <TemplateDesigner
      existing={existing}
      key={id}
      maxRoles={getMaxSignersPerEnvelope()}
      preview={(await searchParams).preview === "1"}
    />
  );
}
