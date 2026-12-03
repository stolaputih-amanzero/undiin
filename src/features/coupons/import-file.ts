import { parse as parseCsv } from "csv-parse/sync";
import ExcelJS from "exceljs";

export type CouponColumnMapping = {
  couponNumber: string;
  holderName?: string;
  phone?: string;
  email?: string;
  blockKey?: string;
  notes?: string;
};

export type CouponBlockMode = "none" | "column" | "automatic";

export type CouponImportOptions = {
  mapping: CouponColumnMapping;
  blockMode: CouponBlockMode;
  blockSize: number;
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
        values.push(row.getCell(column).text);
      }
      records.push(values);
    });
  } else {
    throw new CouponFileError("Format file harus CSV atau XLSX.");
  }

  const headerRecord = records[0];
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

  const rows = records.slice(1).flatMap((record, index) => {
    if (!record.some((value) => value.trim())) {
      return [];
    }
    if (record.slice(headers.length).some((value) => value.trim())) {
      throw new CouponFileError(
        `Baris data ${index + 2} memiliki kolom tambahan yang tidak ada pada header.`,
      );
    }

    const values: Record<string, string> = {};
    for (let column = 0; column < headers.length; column += 1) {
      values[headers[column]] = (record[column] ?? "").trim();
    }
    return [{ rowNumber: index + 2, values }];
  });

  if (rows.length === 0) {
    throw new CouponFileError("File tidak berisi baris kupon.");
  }
  if (rows.length > 25_000) {
    throw new CouponFileError("Maksimal 25.000 baris kupon per file.");
  }

  return { headers, rows };
}

function headerKey(value: string): string {
  return value
    .trim()
    .toLocaleLowerCase()
    .replace(/[\s_-]+/g, "");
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
    ],
    phone: ["phone", "phonenumber", "telepon", "telp", "nohp", "handphone"],
    email: ["email", "emailaddress"],
    blockKey: ["block", "blockkey", "blok", "kodeblok"],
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

export function validateCouponRows(
  rows: ParsedCouponRow[],
  options: CouponImportOptions,
  existingNumbers: ReadonlySet<string>,
): ValidatedCouponRow[] {
  const seenNumbers = new Set<string>();

  return rows.map(({ rowNumber, values }) => {
    const couponNumber = (values[options.mapping.couponNumber] ?? "").trim();
    const normalizedNumber = couponNumber.toLocaleUpperCase("en-US");
    const holderName = values[options.mapping.holderName ?? ""]?.trim() || null;
    const phone = values[options.mapping.phone ?? ""]?.trim() || null;
    const email =
      values[options.mapping.email ?? ""]?.trim().toLocaleLowerCase("en-US") ||
      null;
    let blockKey =
      options.blockMode === "column"
        ? values[options.mapping.blockKey ?? ""]?.trim() || null
        : null;
    const note = values[options.mapping.notes ?? ""]?.trim();
    const errors: string[] = [];

    if (!couponNumber) {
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

    if (options.blockMode === "automatic" && couponNumber) {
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

    return {
      rowNumber,
      couponNumber,
      normalizedNumber,
      holderName,
      phone,
      email,
      blockKey,
      metadata: note ? { notes: note } : null,
      errors,
      isValid: errors.length === 0,
    };
  });
}
