import { TemplateDesigner } from "@/components/templates/template-designer";
import { getAuthSession } from "@/lib/auth/server";
import { supportsDirectUploads } from "@/lib/services/storage";
import { buildPendingUploadPrefix } from "@/lib/services/storage-keys";
import { getMaxSignersPerEnvelope } from "@/lib/signer-limit";

export default async function NewTemplate() {
  const session = supportsDirectUploads() ? await getAuthSession() : null;
  return (
    <TemplateDesigner
      maxRoles={getMaxSignersPerEnvelope()}
      uploadPrefix={session ? buildPendingUploadPrefix(session.user.id) : null}
    />
  );
}
