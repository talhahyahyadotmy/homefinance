import { extractText, getDocumentProxy } from "unpdf";

const MAX_PDF_BYTES = 5 * 1024 * 1024; // 5 MB safety limit
const MAX_TEXT_CHARS = 24_000;

export type PdfExtractResult =
  | { ok: true; text: string; pages: number }
  | { ok: false; needsPassword: boolean; error: string };

/**
 * Extract plain digital text from a PDF byte buffer in memory (zero disk/storage writes).
 * Handles password-protected Malaysian utility/telco e-Bill PDFs gracefully.
 */
export async function extractPdfTextFromBytes(
  bytes: Uint8Array,
  password?: string,
): Promise<PdfExtractResult> {
  if (!bytes || bytes.byteLength === 0) {
    return { ok: false, needsPassword: false, error: "Fail PDF kosong." };
  }
  if (bytes.byteLength > MAX_PDF_BYTES) {
    return {
      ok: false,
      needsPassword: false,
      error: "Saiz fail PDF melebihi had 5 MB.",
    };
  }

  // Basic PDF magic header check (%PDF-)
  const header = String.fromCharCode(...bytes.subarray(0, 5));
  if (header !== "%PDF-") {
    return {
      ok: false,
      needsPassword: false,
      error: "Fail yang dimuat naik bukan dokumen PDF yang sah.",
    };
  }

  try {
    const cleanPass = typeof password === "string" && password.length > 0 ? password : undefined;
    const pdf = await getDocumentProxy(new Uint8Array(bytes), cleanPass ? { password: cleanPass } : {});
    try {
      const { totalPages, text } = await extractText(pdf, { mergePages: true });
      const normalized = String(text ?? "").replace(/\s+\n/g, "\n").trim().slice(0, MAX_TEXT_CHARS);
      if (!normalized) {
        return {
          ok: false,
          needsPassword: false,
          error:
            "Tiada teks digital ditemui dalam PDF ini (mungkin gambar imbasan/scan). Sila isi maklumat secara manual.",
        };
      }
      return { ok: true, text: normalized, pages: totalPages };
    } finally {
      if (typeof pdf.cleanup === "function") {
        await pdf.cleanup().catch(() => undefined);
      }
    }
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    const msg = err instanceof Error ? err.message : String(err);
    if (
      name === "PasswordException" ||
      /password/i.test(msg)
    ) {
      return {
        ok: false,
        needsPassword: true,
        error: password
          ? "Kata laluan PDF tidak tepat. Cuba masukkan kata laluan penyata (cth: 6 digit IC)."
          : "PDF ini dikunci dengan kata laluan. Masukkan kata laluan PDF di bawah untuk membukanya.",
      };
    }
    return {
      ok: false,
      needsPassword: false,
      error: "Gagal membaca fail PDF ini. Pastikan fail tidak rosak dan cuba lagi.",
    };
  }
}
