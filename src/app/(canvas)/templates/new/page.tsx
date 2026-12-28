import { TemplateDesigner } from "@/components/templates/template-designer";
import { getAuthSession } from "@/lib/auth/server";
import { supportsDirectUploads } from "@/lib/services/storage";
import { buildPendingUploadPrefix } from "@/lib/services/storage-keys";
import { getMaxSignersPerEnvelope } from "@/lib/signer-limit";

export default async function NewTemplate({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string }>;
}) {
  const params = await searchParams;
  const session = supportsDirectUploads() ? await getAuthSession() : null;
  return (
    <TemplateDesigner
      startWriting={params.mode === "write"}
      maxRoles={getMaxSignersPerEnvelope()}
      uploadPrefix={session ? buildPendingUploadPrefix(session.user.id) : null}
    />
  );
}
