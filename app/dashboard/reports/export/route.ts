import { NextRequest, NextResponse } from "next/server";
import { uatContext } from "../../../../lib/uat-context";
import {
  parseFinanceReport,
  period,
  reportCsv,
  reportExactJson,
} from "../../../../lib/finance-report";
import { reportXlsx, zipFiles } from "../../../../lib/report-archive";

export const dynamic = "force-dynamic";

const MAX_EXPORT_BYTES = 4_000_000;

export async function GET(req: NextRequest) {
  const { db, sandbox } = await uatContext();
  const p = period(req.nextUrl.searchParams.get("period"));
  const format = req.nextUrl.searchParams.get("format");
  const headers = {
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  };

  if (!sandbox || !format || !["csv", "json", "xlsx", "zip"].includes(format)) {
    return NextResponse.json({ error: "Export unavailable" }, { status: 400, headers });
  }

  const { data, error } = await db.rpc("uat_finance_report", {
    p_household: sandbox.id,
    p_from: p.from,
    p_to: p.to,
  });

  if (error || !data) {
    return NextResponse.json(
      { error: "Export unavailable; choose a smaller period" },
      { status: 400, headers },
    );
  }

  const report = parseFinanceReport(data);
  if (!report) {
    return NextResponse.json(
      { error: "Report integrity check failed; export blocked" },
      { status: 422, headers },
    );
  }

  let body: Buffer;
  if (format === "xlsx") {
    body = reportXlsx(report);
  } else if (format === "csv") {
    body = Buffer.from(reportCsv(report), "utf8");
  } else if (format === "json") {
    body = Buffer.from(reportExactJson(report, p.period), "utf8");
  } else {
    const csv = reportCsv(report);
    const json = reportExactJson(report, p.period);
    const xlsx = reportXlsx(report);
    body = zipFiles({
      "report.xlsx": xlsx,
      "report.csv": csv,
      "report.json": json,
    });
  }

  if (body.length > MAX_EXPORT_BYTES) {
    return NextResponse.json(
      { error: "Export too large; choose a smaller period" },
      { status: 413, headers },
    );
  }

  const mime =
    format === "xlsx"
      ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      : format === "zip"
        ? "application/zip"
        : format === "csv"
          ? "text/csv; charset=utf-8"
          : "application/json; charset=utf-8";

  return new NextResponse(new Uint8Array(body), {
    headers: {
      ...headers,
      "Content-Type": mime,
      "Content-Disposition": `attachment; filename="zaimu-uat-${p.period}.${format}"`,
    },
  });
}
