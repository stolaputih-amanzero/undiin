import { parse as parseCsv } from "csv-parse/sync";
import ExcelJS from "exceljs";
import { parseCouponParts } from "./block-distribution";

export type CouponColumnMapping = {
  couponNumber: string;
  holderName?: string;
  phone?: string;
  email?: string;
  blockKey?: string;
  status?: string;
  notes?: string;
};

export type CouponBlockMode = "none" | "column" | "automatic";

export type CouponImportOptions = {
  mapping: CouponColumnMapping;
  blockMode: CouponBlockMode;
  blockSize: number;
  expandRanges?: boolean;
};

export type ParsedCouponRow = {
  rowNumber: number;
  values: Record<string, string>;
};

export type ValidatedCouponRow = {
  rowNumber: number;
  couponNumber: string;
  normalizedNumber: string;
  holderName: string | null;
  phone: string | null;
  email: string | null;
  blockKey: string | null;
  couponStatus: "ACTIVE" | "INACTIVE";
  metadata: Record<string, unknown> | null;
  errors: string[];
  isValid: boolean;
};

export class CouponFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CouponFileError";
  }
}

const ACTIVE_STATUS_VALUES = new Set([
  "PAID",
  "LUNAS",
  "ACTIVE",
  "AKTIF",
  "TERJUAL",
  "SOLD",
  "OK",
  "YES",
  "YA",
  "Y",
  "1",
  "TRUE",
]);

const MAX_EXPANDED_COUPONS = 100_000;
const MAX_RANGE_SPAN_PER_ROW = 10_000;

export async function createXlsxCouponTemplate(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet("Kupon");
  worksheet.addRow([
    "coupon_number",
    "holder_name",
    "phone",
    "email",
    "block",
    "notes",
  ]);
  worksheet.addRow(["0001", "", "", "", "", ""]);
  worksheet.addRow(["0002", "", "", "", "", ""]);
  worksheet.addRow(["0003", "", "", "", "", ""]);
  worksheet.getRow(1).font = { bold: true };
  worksheet.getColumn(1).numFmt = "@";
  worksheet.columns = [
    { width: 20 },
    { width: 28 },
    { width: 20 },
    { width: 30 },
    { width: 16 },
    { width: 30 },
  ];

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

function headerKey(value: string): string {
  return value
    .trim()
    .toLocaleLowerCase()
    .replace(/[\s_'.-]+/g, "");
}

const KNOWN_HEADER_KEYS = new Set([
  "couponnumber",
  "couponno",
  "nomorkupon",
  "nomorku",
  "kupon",
  "holdername",
  "name",
  "nama",
  "namapeserta",
  "namapembeli",
  "namapemegang",
  "buyer",
  "buyername",
  "buyersname",
  "buyersnames",
  "phone",
  "phonenumber",
  "telepon",
  "telp",
  "nohp",
  "handphone",
  "email",
  "emailaddress",
  "block",
  "blockkey",
  "blok",
  "kodeblok",
  "remarks",
  "remark",
  "status",
  "statusbayar",
  "paid",
  "notes",
  "note",
  "catatan",
  "keterangan",
]);

/**
 * Scans the first 10 rows to locate the true header row so spreadsheets with
 * title banners and blank spacer rows above the table (e.g. "BUYERS' DATA ...")
 * are parsed smoothly without manual editing.
 */
function findHeaderRowIndex(records: string[][]): number {
  const scanLimit = Math.min(records.length, 10);
  let bestIndex = 0;
  let bestScore = -1;

  for (let i = 0; i < scanLimit; i++) {
    const row = records[i];
    if (!row) continue;
    const nonEmpty = row.map((v) => v.trim()).filter(Boolean);
    if (nonEmpty.length === 0) continue;

    let knownMatches = 0;
    for (const cell of nonEmpty) {
      if (KNOWN_HEADER_KEYS.has(headerKey(cell))) {
        knownMatches += 1;
      }
    }

    // Strongly prefer rows that match known column names;
    // avoid picking single-cell title rows like "BUYERS' DATA ..."
    const score = knownMatches * 10 + (nonEmpty.length >= 2 ? 2 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestIndex = i;
    }
  }

  return bestIndex;
}

export async function parseCouponFile(
  filename: string,
  buffer: Buffer,
): Promise<{ headers: string[]; rows: ParsedCouponRow[] }> {
  const extension = filename.split(".").at(-1)?.toLowerCase();
  let records: string[][];

  if (extension === "csv") {
    try {
      records = parseCsv(buffer.toString("utf8"), {
        bom: true,
        relax_column_count: true,
        skip_empty_lines: false,
      }) as string[][];
    } catch (error) {
      if (error instanceof Error) {
        throw new CouponFileError(`CSV tidak dapat dibaca: ${error.message}`);
      }
      throw error;
    }
  } else if (extension === "xlsx") {
    const workbook = new ExcelJS.Workbook();
    try {
      const excelBuffer = Uint8Array.from(buffer).buffer;
      await workbook.xlsx.load(excelBuffer);
    } catch (error) {
      if (error instanceof Error) {
        throw new CouponFileError(`XLSX tidak dapat dibaca: ${error.message}`);
      }
      throw error;
    }
    const worksheet = workbook.worksheets[0];
    if (!worksheet) {
      throw new CouponFileError("File XLSX tidak memiliki worksheet.");
    }
    if (worksheet.rowCount > 25_001 || worksheet.columnCount > 100) {
      throw new CouponFileError(
        "Worksheet maksimal berisi 25.000 baris dan 100 kolom.",
      );
    }

    records = [];
    worksheet.eachRow({ includeEmpty: true }, (row) => {
      const values: string[] = [];
      for (let column = 1; column <= worksheet.columnCount; column += 1) {
        const cell = row.getCell(column);
        let text = "";
        try {
          text = cell.text ?? "";
        } catch {
          const val = cell.value;
          if (val !== null && val !== undefined && typeof val !== "object") {
            text = String(val);
          } else if (
            val &&
            typeof val === "object" &&
            "result" in val &&
            val.result !== undefined &&
            val.result !== null
          ) {
            text = String(val.result);
          }
        }
        values.push(text);
      }
      records.push(values);
    });
  } else {
    throw new CouponFileError("Format file harus CSV atau XLSX.");
  }

  const headerRowIndex = findHeaderRowIndex(records);
  const headerRecord = records[headerRowIndex];
  if (!headerRecord) {
    throw new CouponFileError("File tidak memiliki baris header.");
  }

  const headerWidth = headerRecord.reduce(
    (lastNonEmptyColumn, value, index) =>
      value.trim() ? index + 1 : lastNonEmptyColumn,
    0,
  );
  if (headerWidth === 0) {
    throw new CouponFileError("Nama setiap kolom pada header harus diisi.");
  }
  const headers = headerRecord
    .slice(0, headerWidth)
    .map((value) => value.trim());
  if (headers.some((header) => !header)) {
    throw new CouponFileError("Nama setiap kolom pada header harus diisi.");
  }
  if (
    new Set(headers.map((header) => header.toLocaleLowerCase())).size !==
    headers.length
  ) {
    throw new CouponFileError("Nama kolom pada header tidak boleh duplikat.");
  }
  if (headers.length > 100) {
    throw new CouponFileError("File memiliki terlalu banyak kolom.");
  }

  const rows = records.slice(headerRowIndex + 1).flatMap((record, index) => {
    if (!record.some((value) => value.trim())) {
      return [];
    }
    if (record.slice(headers.length).some((value) => value.trim())) {
      throw new CouponFileError(
        `Baris data ${headerRowIndex + index + 2} memiliki kolom tambahan yang tidak ada pada header.`,
      );
    }

    const values: Record<string, string> = {};
    for (let column = 0; column < headers.length; column += 1) {
      values[headers[column]] = (record[column] ?? "").trim();
    }
    return [{ rowNumber: headerRowIndex + index + 2, values }];
  });

  if (rows.length === 0) {
    throw new CouponFileError("File tidak berisi baris kupon.");
  }
  if (rows.length > 25_000) {
    throw new CouponFileError("Maksimal 25.000 baris kupon per file.");
  }

  return { headers, rows };
}

export function inferCouponColumnMapping(
  headers: string[],
): Partial<CouponColumnMapping> {
  const aliases: Record<keyof CouponColumnMapping, string[]> = {
    couponNumber: [
      "couponnumber",
      "couponno",
      "nomorkupon",
      "nomorku",
      "kupon",
    ],
    holderName: [
      "holdername",
      "name",
      "nama",
      "namapeserta",
      "namapembeli",
      "namapemegang",
      "buyer",
      "buyername",
      "buyersname",
      "buyersnames",
    ],
    phone: ["phone", "phonenumber", "telepon", "telp", "nohp", "handphone"],
    email: ["email", "emailaddress"],
    blockKey: ["block", "blockkey", "blok", "kodeblok"],
    status: ["remarks", "remark", "status", "statusbayar"],
    notes: ["notes", "note", "catatan", "keterangan"],
  };
  const mapping: Partial<CouponColumnMapping> = {};

  for (const [field, fieldAliases] of Object.entries(aliases) as Array<
    [keyof CouponColumnMapping, string[]]
  >) {
    const header = headers.find((candidate) =>
      fieldAliases.includes(headerKey(candidate)),
    );
    if (header) {
      mapping[field] = header;
    }
  }

  return mapping;
}

function blockLabel(index: number): string {
  let number = index + 1;
  let label = "";
  while (number > 0) {
    number -= 1;
    label = String.fromCharCode(65 + (number % 26)) + label;
    number = Math.floor(number / 26);
  }
  return label;
}

/**
 * Attempts to parse a bundled coupon range such as "0001 - 0010", "0611-0615",
 * or "KPN-0001 - KPN-0010". Returns null if the string is a single coupon number.
 */
export function parseCouponRangeCell(raw: string):
  | { kind: "SINGLE" }
  | { kind: "ERROR"; message: string }
  | { kind: "RANGE"; numbers: string[] } {
  const trimmed = raw.trim();
  // Match explicit range separator: " - ", " – ", " — ", " s/d ", or digits-digits
  const rangeMatch =
    /^(.+?)\s*(?:\s+[-–—]\s+|\s+s\/d\s+|\s+sd\s+)\s*(.+)$/i.exec(trimmed) ??
    /^(\d+)\s*[-–—]\s*(\d+)$/.exec(trimmed);

  if (!rangeMatch) {
    return { kind: "SINGLE" };
  }

  const startRaw = rangeMatch[1].trim();
  const endRaw = rangeMatch[2].trim();
  const start = parseCouponParts(startRaw);
  const end = parseCouponParts(endRaw);

  if (!start || !end) {
    return { kind: "SINGLE" };
  }
  if (start.prefix !== end.prefix || start.suffix !== end.suffix) {
    return {
      kind: "ERROR",
      message: `Format rentang kupon tidak cocok ("${startRaw}" sampai "${endRaw}").`,
    };
  }
  if (start.numericValue > end.numericValue) {
    return {
      kind: "ERROR",
      message: `Rentang kupon terbalik: nomor awal (${startRaw}) lebih besar dari akhir (${endRaw}).`,
    };
  }

  const span = end.numericValue - start.numericValue + 1;
  if (span > MAX_RANGE_SPAN_PER_ROW) {
    return {
      kind: "ERROR",
      message: `Rentang kupon terlalu besar (${span} kupon; maksimal ${MAX_RANGE_SPAN_PER_ROW} per baris).`,
    };
  }

  const padWidth = Math.max(start.digitLength, end.digitLength);
  const numbers: string[] = [];
  for (let n = start.numericValue; n <= end.numericValue; n++) {
    numbers.push(
      `${start.prefix}${String(n).padStart(padWidth, "0")}${start.suffix}`,
    );
  }
  return { kind: "RANGE", numbers };
}

export function resolveImportCouponStatus(
  rawStatusValue: string | undefined,
  hasStatusColumn: boolean,
): "ACTIVE" | "INACTIVE" {
  if (!hasStatusColumn) {
    return "ACTIVE";
  }
  const normalized = (rawStatusValue ?? "").trim().toLocaleUpperCase("en-US");
  if (!normalized) {
    return "INACTIVE";
  }
  return ACTIVE_STATUS_VALUES.has(normalized) ? "ACTIVE" : "INACTIVE";
}

export function extractCandidateNormalizedNumbers(
  rows: ParsedCouponRow[],
  options: Pick<CouponImportOptions, "mapping" | "expandRanges">,
): string[] {
  const candidates = new Set<string>();
  const shouldExpand = options.expandRanges ?? false;

  for (const { values } of rows) {
    const rawCoupon = (values[options.mapping.couponNumber] ?? "").trim();
    if (!rawCoupon) continue;

    if (shouldExpand) {
      const parsedRange = parseCouponRangeCell(rawCoupon);
      if (parsedRange.kind === "RANGE") {
        for (const num of parsedRange.numbers) {
          candidates.add(num.toLocaleUpperCase("en-US"));
        }
        continue;
      }
    }

    const normalized = rawCoupon.toLocaleUpperCase("en-US");
    if (/^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/.test(normalized)) {
      candidates.add(normalized);
    }
  }

  return [...candidates];
}

export function validateCouponRows(
  rows: ParsedCouponRow[],
  options: CouponImportOptions,
  existingNumbers: ReadonlySet<string>,
): ValidatedCouponRow[] {
  const seenNumbers = new Set<string>();
  const shouldExpand = options.expandRanges ?? false;
  const hasStatusColumn = Boolean(options.mapping.status);
  const validated: ValidatedCouponRow[] = [];

  for (const { rowNumber, values } of rows) {
    const rawCouponCell = (values[options.mapping.couponNumber] ?? "").trim();
    const holderName = values[options.mapping.holderName ?? ""]?.trim() || null;
    const phone = values[options.mapping.phone ?? ""]?.trim() || null;
    const email =
      values[options.mapping.email ?? ""]?.trim().toLocaleLowerCase("en-US") ||
      null;
    const note = values[options.mapping.notes ?? ""]?.trim() || null;
    const rawStatusValue = options.mapping.status
      ? values[options.mapping.status]
      : undefined;
    const couponStatus = resolveImportCouponStatus(
      rawStatusValue,
      hasStatusColumn,
    );

    // Automatically skip trailing summary/footer rows (e.g. "Coupon sold", totals)
    // where BOTH couponNumber AND holderName are empty.
    if (!rawCouponCell && !holderName) {
      continue;
    }

    let numbersToValidate: string[] = [rawCouponCell];
    let rangeError: string | null = null;

    if (shouldExpand && rawCouponCell) {
      const rangeResult = parseCouponRangeCell(rawCouponCell);
      if (rangeResult.kind === "RANGE") {
        numbersToValidate = rangeResult.numbers;
      } else if (rangeResult.kind === "ERROR") {
        rangeError = rangeResult.message;
      }
    }

    if (validated.length + numbersToValidate.length > MAX_EXPANDED_COUPONS) {
      throw new CouponFileError(
        `Total hasil pecahan kupon melebihi batas maksimal ${MAX_EXPANDED_COUPONS.toLocaleString("id-ID")} kupon per import.`,
      );
    }

    for (const couponNumber of numbersToValidate) {
      const normalizedNumber = couponNumber.toLocaleUpperCase("en-US");
      let blockKey =
        options.blockMode === "column"
          ? values[options.mapping.blockKey ?? ""]?.trim() || null
          : null;
      const errors: string[] = [];

      if (rangeError) {
        errors.push(rangeError);
      } else if (!couponNumber) {
        errors.push("Nomor kupon wajib diisi.");
      } else if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/.test(couponNumber)) {
        errors.push(
          "Nomor kupon hanya boleh berisi huruf, angka, titik, garis bawah, garis miring, atau tanda hubung.",
        );
      }

      if (holderName && holderName.length > 200) {
        errors.push("Nama peserta maksimal 200 karakter.");
      }
      if (phone && (phone.length > 32 || !/^[+0-9(). -]+$/.test(phone))) {
        errors.push("Nomor telepon tidak valid.");
      }
      if (
        email &&
        (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      ) {
        errors.push("Alamat email tidak valid.");
      }
      if (blockKey && blockKey.length > 100) {
        errors.push("Nama blok maksimal 100 karakter.");
      }
      if (note && note.length > 2_000) {
        errors.push("Catatan maksimal 2.000 karakter.");
      }

      if (
        !rangeError &&
        couponNumber &&
        /^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/.test(couponNumber)
      ) {
        if (seenNumbers.has(normalizedNumber)) {
          errors.push("Nomor kupon duplikat di dalam file.");
        } else {
          seenNumbers.add(normalizedNumber);
        }
        if (existingNumbers.has(normalizedNumber)) {
          errors.push("Nomor kupon sudah terdaftar pada acara ini.");
        }
      }

      if (options.blockMode === "automatic" && couponNumber && !rangeError) {
        if (!/^\d+$/.test(couponNumber)) {
          errors.push(
            "Blok otomatis memerlukan nomor kupon yang hanya berisi angka.",
          );
        } else {
          const numericNumber = Number(couponNumber);
          if (
            !Number.isSafeInteger(numericNumber) ||
            numericNumber < 1 ||
            !Number.isInteger(options.blockSize) ||
            options.blockSize < 1 ||
            options.blockSize > 1_000_000
          ) {
            errors.push("Nomor kupon atau ukuran blok otomatis tidak valid.");
          } else {
            blockKey = blockLabel(
              Math.floor((numericNumber - 1) / options.blockSize),
            );
          }
        }
      }

      const metadataObj: Record<string, unknown> = {};
      if (note) metadataObj.notes = note;
      if (couponStatus === "INACTIVE") {
        metadataObj.importStatus = "INACTIVE";
        // Clear blockKey on inactive coupons so dead coupons never pollute blocks
        blockKey = null;
      }

      validated.push({
        rowNumber,
        couponNumber,
        normalizedNumber,
        holderName,
        phone,
        email,
        blockKey,
        couponStatus,
        metadata: Object.keys(metadataObj).length > 0 ? metadataObj : null,
        errors,
        isValid: errors.length === 0,
      });
    }
  }

  return validated;
}
