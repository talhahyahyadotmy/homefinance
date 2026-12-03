import type { FinanceReport } from "./finance-report";

export type ZipEntryInspection = {
  name: string;
  size: number;
  crc32: number;
  data: Buffer;
  text: string;
  utf8Flag: boolean;
  localHeaderOffset: number;
};

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const ZIP_UTF8_FLAG = 0x0800;
const ZIP_DOS_DATE_1980_01_01 = 33; // (0 << 9) | (1 << 5) | 1
const ZIP_VERSION_20 = 20;

export function zipFiles(files: Record<string, string | Buffer>): Buffer {
  const entries = Object.entries(files);
  if (entries.length > 0xffff) {
    throw new RangeError("ZIP entry count exceeds 16-bit limit");
  }

  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;

  for (const [name, value] of entries) {
    const nameByteLen = Buffer.byteLength(name, "utf8");
    if (nameByteLen === 0 || nameByteLen > 0xffff) {
      throw new RangeError(`Invalid ZIP entry name length for "${name}"`);
    }
    const n = Buffer.from(name, "utf8");
    const b = typeof value === "string" ? Buffer.from(value, "utf8") : Buffer.from(value);
    const dataByteLen = b.length;
    if (dataByteLen > 0xffffffff || offset > 0xffffffff) {
      throw new RangeError("ZIP entry or archive exceeds 32-bit size limit");
    }

    const checksum = crc32(b);

    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); // Local file header signature
    h.writeUInt16LE(ZIP_VERSION_20, 4); // Version needed to extract
    h.writeUInt16LE(ZIP_UTF8_FLAG, 6); // General purpose bit flag (UTF-8)
    h.writeUInt16LE(0, 8); // Compression method: STORE
    h.writeUInt16LE(0, 10); // Last mod file time
    h.writeUInt16LE(ZIP_DOS_DATE_1980_01_01, 12); // Last mod file date
    h.writeUInt32LE(checksum, 14);
    h.writeUInt32LE(dataByteLen, 18); // Compressed size
    h.writeUInt32LE(dataByteLen, 22); // Uncompressed size
    h.writeUInt16LE(nameByteLen, 26); // File name length
    h.writeUInt16LE(0, 28); // Extra field length

    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); // Central directory file header signature
    c.writeUInt16LE(ZIP_VERSION_20, 4); // Version made by
    c.writeUInt16LE(ZIP_VERSION_20, 6); // Version needed to extract
    c.writeUInt16LE(ZIP_UTF8_FLAG, 8); // General purpose bit flag (UTF-8)
    c.writeUInt16LE(0, 10); // Compression method: STORE
    c.writeUInt16LE(0, 12); // Last mod file time
    c.writeUInt16LE(ZIP_DOS_DATE_1980_01_01, 14); // Last mod file date
    c.writeUInt32LE(checksum, 16);
    c.writeUInt32LE(dataByteLen, 20); // Compressed size
    c.writeUInt32LE(dataByteLen, 24); // Uncompressed size
    c.writeUInt16LE(nameByteLen, 28); // File name length
    c.writeUInt16LE(0, 30); // Extra field length
    c.writeUInt16LE(0, 32); // File comment length
    c.writeUInt16LE(0, 34); // Disk number start
    c.writeUInt16LE(0, 36); // Internal file attributes
    c.writeUInt32LE(0, 38); // External file attributes
    c.writeUInt32LE(offset, 42); // Relative offset of local header

    local.push(h, n, b);
    central.push(c, n);
    offset += h.length + n.length + b.length;
  }

  const directory = Buffer.concat(central);
  if (directory.length > 0xffffffff || offset > 0xffffffff) {
    throw new RangeError("ZIP central directory exceeds 32-bit limit");
  }

  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); // End of central directory signature
  end.writeUInt16LE(0, 4); // Number of this disk
  end.writeUInt16LE(0, 6); // Disk where central directory starts
  end.writeUInt16LE(entries.length, 8); // Records on this disk
  end.writeUInt16LE(entries.length, 10); // Total records
  end.writeUInt32LE(directory.length, 12); // Size of central directory
  end.writeUInt32LE(offset, 16); // Offset of start of central directory
  end.writeUInt16LE(0, 20); // Comment length

  return Buffer.concat([...local, directory, end]);
}

export function inspectZipEntries(input: Buffer | Uint8Array): ZipEntryInspection[] {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (buf.length < 22) {
    throw new Error("Invalid ZIP: buffer shorter than End of Central Directory");
  }

  // Locate End of Central Directory (supports optional trailing ZIP comment up to 65535 bytes).
  const minEocdOffset = Math.max(0, buf.length - 22 - 0xffff);
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= minEocdOffset; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      const commentLen = buf.readUInt16LE(i + 20);
      if (i + 22 + commentLen === buf.length) {
        eocdOffset = i;
        break;
      }
    }
  }
  if (eocdOffset < 0) {
    throw new Error("Invalid ZIP: End of Central Directory signature not found");
  }

  const diskNum = buf.readUInt16LE(eocdOffset + 4);
  const cdDisk = buf.readUInt16LE(eocdOffset + 6);
  const diskEntries = buf.readUInt16LE(eocdOffset + 8);
  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdSize = buf.readUInt32LE(eocdOffset + 12);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);

  if (diskNum !== 0 || cdDisk !== 0 || diskEntries !== totalEntries) {
    throw new Error("Invalid ZIP: multi-disk archives are not supported");
  }
  if (cdOffset + cdSize !== eocdOffset) {
    throw new Error("Invalid ZIP: central directory bounds do not match EOCD");
  }

  const results: ZipEntryInspection[] = [];
  let cursor = cdOffset;

  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > eocdOffset) {
      throw new Error(`Invalid ZIP: truncated central directory entry #${i}`);
    }
    if (buf.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error(`Invalid ZIP: bad central directory signature at entry #${i}`);
    }

    const flags = buf.readUInt16LE(cursor + 8);
    const method = buf.readUInt16LE(cursor + 10);
    const expectedCrc = buf.readUInt32LE(cursor + 16);
    const compSize = buf.readUInt32LE(cursor + 20);
    const uncompSize = buf.readUInt32LE(cursor + 24);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const localHeaderOffset = buf.readUInt32LE(cursor + 42);

    if (method !== 0) {
      throw new Error(`Invalid ZIP: unsupported compression method ${method} at entry #${i}`);
    }
    if (compSize !== uncompSize) {
      throw new Error(`Invalid ZIP: compressed/uncompressed size mismatch at entry #${i}`);
    }

    const nameStart = cursor + 46;
    const nameEnd = nameStart + nameLen;
    const nextCursor = nameEnd + extraLen + commentLen;
    if (nextCursor > eocdOffset) {
      throw new Error(`Invalid ZIP: central directory entry #${i} exceeds bounds`);
    }

    const cdNameBytes = buf.subarray(nameStart, nameEnd);
    const name = cdNameBytes.toString("utf8");

    if (localHeaderOffset + 30 > cdOffset) {
      throw new Error(`Invalid ZIP: local header out of bounds for "${name}"`);
    }
    if (buf.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      throw new Error(`Invalid ZIP: bad local file header signature for "${name}"`);
    }

    const localFlags = buf.readUInt16LE(localHeaderOffset + 6);
    const localMethod = buf.readUInt16LE(localHeaderOffset + 8);
    const localCrc = buf.readUInt32LE(localHeaderOffset + 14);
    const localCompSize = buf.readUInt32LE(localHeaderOffset + 18);
    const localUncompSize = buf.readUInt32LE(localHeaderOffset + 22);
    const localNameLen = buf.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buf.readUInt16LE(localHeaderOffset + 28);

    if (
      localFlags !== flags ||
      localMethod !== method ||
      localCrc !== expectedCrc ||
      localCompSize !== compSize ||
      localUncompSize !== uncompSize ||
      localNameLen !== nameLen
    ) {
      throw new Error(`Invalid ZIP: local header metadata mismatch for "${name}"`);
    }

    const localNameStart = localHeaderOffset + 30;
    const localNameEnd = localNameStart + localNameLen;
    const dataStart = localNameEnd + localExtraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > cdOffset) {
      throw new Error(`Invalid ZIP: payload out of bounds for "${name}"`);
    }

    const localNameBytes = buf.subarray(localNameStart, localNameEnd);
    if (!localNameBytes.equals(cdNameBytes)) {
      throw new Error(`Invalid ZIP: local filename does not match central directory for "${name}"`);
    }

    const data = Buffer.from(buf.subarray(dataStart, dataEnd));
    const computedCrc = crc32(data);
    if (computedCrc !== expectedCrc) {
      throw new Error(
        `Invalid ZIP: CRC-32 mismatch for "${name}" (expected ${expectedCrc.toString(16)}, got ${computedCrc.toString(16)})`,
      );
    }

    results.push({
      name,
      size: uncompSize,
      crc32: expectedCrc,
      data,
      text: data.toString("utf8"),
      utf8Flag: (flags & ZIP_UTF8_FLAG) !== 0,
      localHeaderOffset,
    });

    cursor = nextCursor;
  }

  if (cursor !== eocdOffset) {
    throw new Error("Invalid ZIP: trailing unparsed bytes in central directory");
  }

  return results;
}

const XML_ILLEGAL_CHARS_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g;
const FORMULA_INJECTION_RE = /^(?:[=+@\-\t\r]|[\s\u0000-\u001f]+[=+@-])/;
const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

function xmlEscape(value: string): string {
  return value
    .replace(XML_ILLEGAL_CHARS_RE, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function sanitizeSpreadsheetText(value: unknown): string {
  if (value === null || value === undefined) return "";
  const cleaned = String(value).replace(XML_ILLEGAL_CHARS_RE, "");
  const guarded =
    typeof value === "string" && FORMULA_INJECTION_RE.test(cleaned) ? "'" + cleaned : cleaned;
  return xmlEscape(guarded);
}

function formatExactCellNumber(value: number): string {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError("Expected safe integer for XLSX numeric cell");
  }
  return BigInt(value === 0 ? 0 : value).toString();
}

function colRef(index: number): string {
  let n = index + 1;
  let ref = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    ref = String.fromCharCode(65 + rem) + ref;
    n = Math.floor((n - 1) / 26);
  }
  return ref;
}

const NS_MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const NS_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const NS_PKG = "http://schemas.openxmlformats.org/package/2006/relationships";

function sheet(rows: unknown[][]): string {
  return (
    XML_DECLARATION +
    '<worksheet xmlns="' +
    NS_MAIN +
    '"><sheetData>' +
    rows
      .map(
        (row, rowIdx) =>
          '<row r="' +
          (rowIdx + 1) +
          '">' +
          row
            .map((v, colIdx) => {
              const ref = colRef(colIdx) + (rowIdx + 1);
              if (typeof v === "number") {
                return '<c r="' + ref + '"><v>' + formatExactCellNumber(v) + "</v></c>";
              }
              return (
                '<c r="' +
                ref +
                '" t="inlineStr"><is><t xml:space="preserve">' +
                sanitizeSpreadsheetText(v) +
                "</t></is></c>"
              );
            })
            .join("") +
          "</row>",
      )
      .join("") +
    "</sheetData></worksheet>"
  );
}

export function reportXlsx(r: FinanceReport): Buffer {
  const cols = [
    "id",
    "occurred_on",
    "description",
    "kind",
    "category",
    "amount_sen",
    "cash_in_sen",
    "cash_out_sen",
    "expense_sen",
    "principal_repaid_sen",
    "recorded_by",
    "paid_by",
  ] as const;
  const names = ["Summary", "Categories", "Contributions", "Transactions"];
  const rows: unknown[][][] = [
    [["Metric", "Value"], ...Object.entries(r.summary)],
    [
      ["Category", "Cash out (sen)", "Known expense (sen)"],
      ...r.categories.map((x) => [x.category, x.cash_out_sen, x.known_expense_sen]),
    ],
    [
      ["Category", "Owner kind", "Owner ID", "Amount (sen)"],
      ...r.contributions.map((x) => [x.category, x.owner_kind, x.owner_user_id, x.amount_sen]),
    ],
    [Array.from(cols), ...r.transactions.map((x) => cols.map((k) => x[k]))],
  ];

  const files: Record<string, string> = {
    "[Content_Types].xml":
      XML_DECLARATION +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      names
        .map(
          (_, i) =>
            '<Override PartName="/xl/worksheets/sheet' +
            (i + 1) +
            '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>',
        )
        .join("") +
      "</Types>",
    "_rels/.rels":
      XML_DECLARATION +
      '<Relationships xmlns="' +
      NS_PKG +
      '"><Relationship Id="rId1" Type="' +
      NS_REL +
      '/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    "xl/workbook.xml":
      XML_DECLARATION +
      '<workbook xmlns="' +
      NS_MAIN +
      '" xmlns:r="' +
      NS_REL +
      '"><sheets>' +
      names
        .map(
          (n, i) =>
            '<sheet name="' + xmlEscape(n) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>',
        )
        .join("") +
      "</sheets></workbook>",
    "xl/_rels/workbook.xml.rels":
      XML_DECLARATION +
      '<Relationships xmlns="' +
      NS_PKG +
      '">' +
      names
        .map(
          (_, i) =>
            '<Relationship Id="rId' +
            (i + 1) +
            '" Type="' +
            NS_REL +
            '/worksheet" Target="worksheets/sheet' +
            (i + 1) +
            '.xml"/>',
        )
        .join("") +
      "</Relationships>",
  };

  rows.forEach((sheetRows, i) => {
    files["xl/worksheets/sheet" + (i + 1) + ".xml"] = sheet(sheetRows);
  });

  return zipFiles(files);
}
