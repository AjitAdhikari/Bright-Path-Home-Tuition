import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { getAdminId } from "@/lib/admin-auth";

/**
 * Open a tutor verification document: GET /admin/documents/<kind>/<id>
 *   kind = "applicant" (applicant_documents) | "tutor" (tutor_documents)
 *   ?download=1 forces a download; otherwise PDFs and images open inline.
 *
 * Why a route instead of handing the browser a signed storage URL: a signed
 * URL works for anyone who has it until it expires, so a copied link would
 * open logged out. Here every request re-checks that the caller is an admin
 * (from `profiles`, not metadata), and the file is streamed back by the
 * server. The bucket stays private and no storage URL ever reaches the
 * browser, so a copied link only works for a signed-in admin.
 */
const TABLE = { applicant: "applicant_documents", tutor: "tutor_documents" } as const;
const INLINE_OK = new Set(["application/pdf", "image/jpeg", "image/png"]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type DocRow = {
  doc_type: string;
  storage_path: string;
  file_name: string | null;
  mime_type: string | null;
  applicant_id?: string;
};

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ kind: string; id: string }> }
) {
  const { kind, id } = await params;
  if (!(await getAdminId())) {
    return new NextResponse("Not found", { status: 404 });
  }
  if (!(kind in TABLE) || !UUID_RE.test(id)) {
    return new NextResponse("Not found", { status: 404 });
  }

  const admin = createAdminClient();
  const { data } = await admin
    .from(TABLE[kind as keyof typeof TABLE])
    .select(
      kind === "applicant"
        ? "doc_type, storage_path, file_name, mime_type, applicant_id"
        : "doc_type, storage_path, file_name, mime_type"
    )
    .eq("id", id)
    .maybeSingle();
  const doc = data as DocRow | null;
  if (!doc) return new NextResponse("Not found", { status: 404 });

  const bucket = admin.storage.from("tutor-documents");
  let { data: blob } = await bucket.download(doc.storage_path);

  // Applications approved before the path fix kept a stale storage_path (the
  // file was moved to the tutor's folder). Follow it to its new home.
  if (!blob && kind === "applicant" && doc.applicant_id) {
    const { data: ap } = await admin
      .from("tutor_applicants")
      .select("provisioned_user_id")
      .eq("id", doc.applicant_id)
      .maybeSingle();
    const uid = (ap as { provisioned_user_id: string | null } | null)?.provisioned_user_id;
    const base = doc.storage_path.split("/").pop();
    if (uid && base) {
      const moved = `${uid}/${base}`;
      ({ data: blob } = await bucket.download(moved));
      if (blob) {
        await admin
          .from("applicant_documents")
          .update({ storage_path: moved })
          .eq("id", id);
      }
    }
  }
  if (!blob) return new NextResponse("File not found in storage", { status: 404 });

  const mime = doc.mime_type ?? "application/octet-stream";
  const inline = !req.nextUrl.searchParams.has("download") && INLINE_OK.has(mime);
  const name = (doc.file_name ?? `${doc.doc_type}`).replace(/["\r\n\\]/g, "_");

  const headers: Record<string, string> = {
    "Content-Type": inline ? mime : "application/octet-stream",
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${name}"; filename*=UTF-8''${encodeURIComponent(name)}`,
    // Never cache a private document in a shared cache or the back/forward cache.
    "Cache-Control": "private, no-store, max-age=0",
    "X-Content-Type-Options": "nosniff",
  };
  // Images open as a sandboxed, opaque-origin document. (Not PDFs: Chrome
  // refuses to render a PDF under a sandbox CSP. Only real PDFs get here, as
  // uploads are checked by their bytes.)
  if (inline && mime.startsWith("image/")) {
    headers["Content-Security-Policy"] = "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'";
  }

  return new NextResponse(blob.stream(), { headers });
}
