import "server-only";
import { DOC_TYPE_MAP, MAX_DOC_BYTES } from "@/lib/constants";

/** Lowercase file extension without the dot ("" if none). */
export function extOf(name: string) {
  const i = name.lastIndexOf(".");
  return i >= 0 ? name.slice(i + 1).toLowerCase() : "";
}

/** Storage-safe basename — strips anything outside [A-Za-z0-9.-_], which also
 *  neutralises path separators and traversal sequences. */
export function safeStorageName(name: string) {
  return name.replace(/[^a-zA-Z0-9.\-_]/g, "_");
}

const PDF = "application/pdf";
const DOC = "application/msword";
const DOCX =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const JPEG = "image/jpeg";
const PNG = "image/png";

function startsWith(bytes: Uint8Array, sig: number[], offset = 0) {
  if (bytes.length < offset + sig.length) return false;
  return sig.every((b, i) => bytes[offset + i] === b);
}

/** True if `needle` (ASCII) appears anywhere in the first `limit` bytes. */
function containsAscii(bytes: Uint8Array, needle: string, limit = bytes.length) {
  const n = Array.from(needle, (c) => c.charCodeAt(0));
  const end = Math.min(bytes.length, limit) - n.length;
  outer: for (let i = 0; i <= end; i++) {
    for (let j = 0; j < n.length; j++) if (bytes[i + j] !== n[j]) continue outer;
    return true;
  }
  return false;
}

/**
 * Identify a file from its leading bytes ("magic numbers"), ignoring its name
 * and the browser-supplied MIME type, which are both under the uploader's
 * control. Returns the real MIME type, or null when it is none we accept.
 */
export function sniffMime(bytes: Uint8Array): string | null {
  // %PDF- (allow a little leading junk, which some generators emit)
  if (containsAscii(bytes, "%PDF-", 1024)) return PDF;
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return PNG;
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return JPEG;
  // Legacy Word: OLE2 compound document
  if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return DOC;
  // DOCX is a ZIP whose entries include word/… (plain .zip / .xlsx are rejected)
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]) && containsAscii(bytes, "word/")) {
    return DOCX;
  }
  return null;
}

export type CheckedFile =
  | { ok: true; bytes: Uint8Array; mime: string }
  | { ok: false; error: string };

/**
 * Server-side validation for an uploaded verification document. The single
 * source of truth shared by the public application form and the tutor
 * document uploader.
 *
 * Checks, in order: known document type, size (≤ 5 MB, never trusting the
 * client), extension in the allowlist, and finally the REAL type from the
 * file's bytes, which must also be allowed for this document. A renamed
 * app.exe → cv.pdf fails the last check. On success the bytes and the sniffed
 * MIME are returned, so the caller stores exactly what was checked.
 */
export async function checkDocFile(docType: string, file: File): Promise<CheckedFile> {
  const spec = DOC_TYPE_MAP[docType];
  if (!spec) return { ok: false, error: "Unknown document type." };
  const allowed = spec.exts.map((e) => e.toUpperCase()).join(", ");

  if (file.size > MAX_DOC_BYTES) {
    return { ok: false, error: `${spec.label}: "${file.name}" is larger than 5 MB.` };
  }
  if (!spec.exts.includes(extOf(file.name))) {
    return { ok: false, error: `${spec.label} must be a ${allowed} file.` };
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  // file.size comes from the multipart header; re-check the real byte count.
  if (bytes.byteLength > MAX_DOC_BYTES) {
    return { ok: false, error: `${spec.label}: "${file.name}" is larger than 5 MB.` };
  }
  const mime = sniffMime(bytes);
  if (!mime || !spec.mimes.includes(mime)) {
    return {
      ok: false,
      error: `${spec.label}: "${file.name}" is not a real ${allowed} file.`,
    };
  }
  return { ok: true, bytes, mime };
}
