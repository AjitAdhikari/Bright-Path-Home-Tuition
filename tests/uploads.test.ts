import { test } from "node:test";
import assert from "node:assert/strict";
import { sniffMime, checkDocFile } from "@/lib/uploads";

const PDF = new TextEncoder().encode("%PDF-1.7\n1 0 obj << >> endobj\n%%EOF");
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]);
const EXE = new TextEncoder().encode("MZ\x90\x00\x03\x00\x00\x00This program cannot be run in DOS mode");
const OLE = Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]);
const DOCX = new TextEncoder().encode("PK\x03\x04\x14\x00\x06\x00[Content_Types].xml....word/document.xml");
const ZIP = new TextEncoder().encode("PK\x03\x04\x14\x00\x06\x00notes.txt");

const file = (bytes: Uint8Array, name: string, type = "") => new File([bytes], name, { type });

test("sniffMime identifies files by their bytes", () => {
  assert.equal(sniffMime(PDF), "application/pdf");
  assert.equal(sniffMime(PNG), "image/png");
  assert.equal(sniffMime(JPG), "image/jpeg");
  assert.equal(sniffMime(OLE), "application/msword");
  assert.equal(
    sniffMime(DOCX),
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  );
  assert.equal(sniffMime(EXE), null);
  assert.equal(sniffMime(ZIP), null); // a plain zip is not a DOCX
});

test("CV: real PDF accepted, stored with the sniffed type", async () => {
  const r = await checkDocFile("cv", file(PDF, "cv.pdf", "application/pdf"));
  assert.ok(r.ok);
  assert.equal(r.mime, "application/pdf");
});

test("CV: app.exe renamed to cv.pdf is rejected (magic bytes)", async () => {
  const r = await checkDocFile("cv", file(EXE, "cv.pdf", "application/pdf"));
  assert.equal(r.ok, false);
  assert.match((r as { error: string }).error, /not a real/);
});

test("CV: photo.jpg and app.exe rejected by extension (QA BT-08)", async () => {
  assert.equal((await checkDocFile("cv", file(JPG, "photo.jpg", "image/jpeg"))).ok, false);
  assert.equal((await checkDocFile("cv", file(EXE, "app.exe"))).ok, false);
});

test("CV: a 6 MB PDF is rejected (QA BT-09)", async () => {
  const big = new Uint8Array(6 * 1024 * 1024);
  big.set(PDF);
  const r = await checkDocFile("cv", file(big, "big.pdf", "application/pdf"));
  assert.equal(r.ok, false);
  assert.match((r as { error: string }).error, /5 MB/);
});

test("ID: JPG/PNG/PDF accepted; a JPG with a PNG name is checked by bytes", async () => {
  assert.ok((await checkDocFile("citizenship", file(JPG, "id.jpg"))).ok);
  assert.ok((await checkDocFile("citizenship", file(PNG, "id.png"))).ok);
  // Extension and bytes disagree but both are allowed types → stored as JPEG.
  const r = await checkDocFile("citizenship", file(JPG, "id.png", "image/png"));
  assert.ok(r.ok);
  assert.equal(r.mime, "image/jpeg");
  // A DOCX is a valid CV but not a valid ID document.
  assert.equal((await checkDocFile("citizenship", file(DOCX, "id.docx"))).ok, false);
});
