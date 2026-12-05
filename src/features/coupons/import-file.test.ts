import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  createXlsxCouponTemplate,
  inferCouponColumnMapping,
  parseCouponFile,
  validateCouponRows,
} from "./import-file";

describe("coupon import file parsing", () => {
  it("preserves leading zeroes and parses quoted CSV values", async () => {
    const parsed = await parseCouponFile(
      "peserta.csv",
      Buffer.from(
        'coupon_number,holder_name,notes\r\n0001,"Nama, Peserta","catatan ""khusus"""\r\n',
      ),
    );

    expect(parsed.headers).toEqual(["coupon_number", "holder_name", "notes"]);
    expect(parsed.rows[0]).toMatchObject({
      rowNumber: 2,
      values: {
        coupon_number: "0001",
        holder_name: "Nama, Peserta",
        notes: 'catatan "khusus"',
      },
    });
  });

  it("reads XLSX display values and infers standard columns", async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Kupon");
    sheet.addRow(["Nomor Kupon", "Nama", "Blok"]);
    sheet.addRow(["0007", "Peserta", "Timur"]);
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    const parsed = await parseCouponFile("peserta.xlsx", buffer);

    expect(inferCouponColumnMapping(parsed.headers)).toEqual({
      couponNumber: "Nomor Kupon",
      holderName: "Nama",
      blockKey: "Blok",
    });
    expect(parsed.rows[0].values["Nomor Kupon"]).toBe("0007");
  });

  it("automatically maps buyer columns and ignores empty trailing XLSX columns", async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Kupon");
    sheet.addRow([
      "NO SUMBER",
      "PIC",
      "NOMOR KUPON",
      "NAMA PEMBELI",
      "NOMINAL",
      "KETERANGAN",
      "HADIAH",
    ]);
    sheet.addRow([1, "PIC", "0001", "Nama Pembeli", 200000, "LUNAS", ""]);
    sheet.getColumn(26).width = 12;

    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    const parsed = await parseCouponFile("data-kupon.xlsx", buffer);

    expect(parsed.headers).toEqual([
      "NO SUMBER",
      "PIC",
      "NOMOR KUPON",
      "NAMA PEMBELI",
      "NOMINAL",
      "KETERANGAN",
      "HADIAH",
    ]);
    expect(inferCouponColumnMapping(parsed.headers)).toMatchObject({
      couponNumber: "NOMOR KUPON",
      holderName: "NAMA PEMBELI",
    });
    expect(parsed.rows[0].values).toMatchObject({
      "NOMOR KUPON": "0001",
      "NAMA PEMBELI": "Nama Pembeli",
    });
  });

  it("creates an XLSX template with coupon numbers stored as text", async () => {
    const buffer = await createXlsxCouponTemplate();
    const parsed = await parseCouponFile("template.xlsx", buffer);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Uint8Array.from(buffer).buffer);

    expect(parsed.headers).toEqual([
      "coupon_number",
      "holder_name",
      "phone",
      "email",
      "block",
      "notes",
    ]);
    expect(parsed.rows.map((row) => row.values.coupon_number)).toEqual([
      "0001",
      "0002",
      "0003",
    ]);
    expect(workbook.worksheets[0]?.getCell("A2").numFmt).toBe("@");
  });
});

describe("coupon import validation", () => {
  const mapping = {
    couponNumber: "coupon_number",
    holderName: "holder_name",
    email: "email",
    blockKey: "block",
    notes: "notes",
  };

  it("flags empty, malformed, in-file, and database duplicates", async () => {
    const { rows } = await parseCouponFile(
      "peserta.csv",
      Buffer.from(
        "coupon_number,holder_name,email,block,notes\n" +
          "0001,Nama,nama@example.com,A,ok\n" +
          "0001,Nama Lain,,A,\n" +
          "bad value,Nama,,B,\n" +
          ",Nama,,,\n" +
          "0002,Nama,,,\n",
      ),
    );

    const validated = validateCouponRows(
      rows,
      { mapping, blockMode: "column", blockSize: 1_000 },
      new Set(["0002"]),
    );

    expect(validated.map((row) => row.isValid)).toEqual([
      true,
      false,
      false,
      false,
      false,
    ]);
    expect(validated[1].errors).toContain(
      "Nomor kupon duplikat di dalam file.",
    );
    expect(validated[4].errors).toContain(
      "Nomor kupon sudah terdaftar pada acara ini.",
    );
    expect(validated[0]).toMatchObject({
      couponNumber: "0001",
      normalizedNumber: "0001",
      blockKey: "A",
      metadata: { notes: "ok" },
    });
  });

  it("assigns automatic blocks from numeric coupon ranges", async () => {
    const { rows } = await parseCouponFile(
      "peserta.csv",
      Buffer.from("coupon_number\n0001\n1000\n1001\n27001\n"),
    );
    const validated = validateCouponRows(
      rows,
      {
        mapping: { couponNumber: "coupon_number" },
        blockMode: "automatic",
        blockSize: 1_000,
      },
      new Set(),
    );

    expect(validated.map((row) => row.blockKey)).toEqual(["A", "A", "B", "AB"]);
    expect(validated.every((row) => row.isValid)).toBe(true);
  });

  it("auto-detects header below title rows, expands coupon ranges, maps REMARKS to ACTIVE/INACTIVE, and skips footer summary rows", async () => {
    const csv = [
      "BUYERS' DATA PERSATUAN WANITA KAWANUA JAKARTA,,,,,,",
      ",,,,,,",
      "NO.,COUPON NO.,BUYER'S NAMES,AMOUNT,PAID,REMARKS,PRIZE",
      "1,0001 - 0010,LEPHINA TUMATAR,200000,200000,PAID,",
      "34,0331 - 0340 ,,,,,",
      "62A,0611 - 0615,LANNY ARSYAD,100000,100000,PAID,",
      "267A,2661 - 2665,,,,,",
      ",,,Coupon sold,Coupon paid,,",
      ",,,58300000,58300000,0,",
      ",,,291.5,291.5,0,",
      ",,,8.5,0,,",
    ].join("\n");

    const parsed = await parseCouponFile("pwkj.csv", Buffer.from(csv));
    expect(parsed.headers).toEqual([
      "NO.",
      "COUPON NO.",
      "BUYER'S NAMES",
      "AMOUNT",
      "PAID",
      "REMARKS",
      "PRIZE",
    ]);

    const inferred = inferCouponColumnMapping(parsed.headers);
    expect(inferred).toMatchObject({
      couponNumber: "COUPON NO.",
      holderName: "BUYER'S NAMES",
      status: "REMARKS",
    });

    const validated = validateCouponRows(
      parsed.rows,
      {
        mapping: {
          couponNumber: inferred.couponNumber!,
          holderName: inferred.holderName,
          status: inferred.status,
        },
        blockMode: "none",
        blockSize: 1_000,
        expandRanges: true,
      },
      new Set(),
    );

    // 10 (PAID) + 10 (empty) + 5 (PAID) + 5 (empty) = 30 coupons; 4 footer rows skipped
    expect(validated).toHaveLength(30);
    expect(validated.every((r) => r.isValid)).toBe(true);
    expect(validated.filter((r) => r.couponStatus === "ACTIVE")).toHaveLength(15);
    expect(validated.filter((r) => r.couponStatus === "INACTIVE")).toHaveLength(15);
    expect(validated[0]).toMatchObject({
      couponNumber: "0001",
      holderName: "LEPHINA TUMATAR",
      couponStatus: "ACTIVE",
    });
    expect(validated[10]).toMatchObject({
      couponNumber: "0331",
      holderName: null,
      couponStatus: "INACTIVE",
      metadata: { importStatus: "INACTIVE" },
    });
  });
});
