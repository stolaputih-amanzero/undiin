import { auth } from "@/auth";
import {
  getCanonicalEventResults,
  getResultsExportFilename,
  serializeResultsCsv,
  serializeResultsXlsx,
} from "@/features/events/results-export";
import { isUserRole } from "@/lib/auth/roles";

type RouteContext = {
  params: Promise<{ eventId: string }>;
};

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const xlsxContentType =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export async function GET(request: Request, { params }: RouteContext) {
  const session = await auth();
  if (!session?.user?.id || !isUserRole(session.user.role)) {
    return Response.json(
      { error: "Silakan masuk terlebih dahulu." },
      { status: 401 },
    );
  }

  const { eventId } = await params;
  if (!uuidPattern.test(eventId)) {
    return Response.json({ error: "ID acara tidak valid." }, { status: 400 });
  }

  const format = new URL(request.url).searchParams.get("format");
  if (format !== "csv" && format !== "xlsx") {
    return Response.json(
      { error: "Format ekspor harus CSV atau XLSX." },
      { status: 400 },
    );
  }

  const data = await getCanonicalEventResults(eventId);
  if (!data) {
    return Response.json({ error: "Acara tidak ditemukan." }, { status: 404 });
  }
  const exportResult =
    format === "csv"
      ? serializeResultsCsv(data)
      : new Uint8Array(await serializeResultsXlsx(data));

  return new Response(exportResult, {
    headers: {
      "Content-Type":
        format === "csv" ? "text/csv; charset=utf-8" : xlsxContentType,
      "Content-Disposition": `attachment; filename="${getResultsExportFilename(
        data.event.title,
        format,
      )}"`,
      "Cache-Control": "no-store",
    },
  });
}
