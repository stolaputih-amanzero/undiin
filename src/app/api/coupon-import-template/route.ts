import { createXlsxCouponTemplate } from "@/features/coupons/import-file";

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const format = requestUrl.searchParams.get("format");

  if (format === "xlsx") {
    const workbook = await createXlsxCouponTemplate();
    return new Response(new Uint8Array(workbook), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="template-kupon.xlsx"',
        "Cache-Control": "no-store",
      },
    });
  }
  if (format && format !== "csv") {
    return Response.json(
      { error: "Format template harus CSV atau XLSX." },
      { status: 400 },
    );
  }

  const content = [
    "coupon_number,holder_name,phone,email,block,notes",
    "0001,,,,,",
    "0002,,,,,",
    "0003,,,,,",
    "",
  ].join("\r\n");

  return new Response(`\uFEFF${content}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="template-kupon.csv"',
      "Cache-Control": "no-store",
    },
  });
}
