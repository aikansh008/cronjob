import { bigquery } from "../../../config/bigquery";
import { env } from "../../../config/env";

export async function mergeDailyMetrics(input: {
  source: string;
  propertyName: string | null;
  date: string;
  metrics: {
    totalLeads?: number;
    totalEois?: number;
    totalBookings?: number;
    totalRevenue?: number;
    totalDiscount?: number;
  };
}) {
  const DATASET = env.bqDatasetId!;
  const TABLE = "enquiries_daily_metrics";
  const LOCATION = env.bqLocation!;

  /* ---------------- HARD DATE SANITIZE ---------------- */

  const safeDate =
    typeof input.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.date)
      ? input.date
      : new Date().toISOString().slice(0, 10);

  /* ---------------- MERGE QUERY ---------------- */

  const query = `
MERGE \`${DATASET}.${TABLE}\` t
USING (
  SELECT
    @source AS source,
    @propertyName AS propertyName,
    SAFE_CAST(@date AS DATE) AS date,
    @totalLeads AS totalLeads,
    @totalEois AS totalEois,
    @totalBookings AS totalBookings,
    @totalRevenue AS totalRevenue,
    @totalDiscount AS totalDiscount
) s
ON
  t.source = s.source
  AND IFNULL(t.propertyName, '') = IFNULL(s.propertyName, '')
  AND t.date = s.date

WHEN MATCHED THEN
  UPDATE SET
    -- 🔒 REQUIRED FIELD (DO NOT SKIP)
    date = s.date,
    totalLeads = s.totalLeads,
    totalEois = s.totalEois,
    totalBookings = s.totalBookings,
    totalRevenue = s.totalRevenue,
    totalDiscount = s.totalDiscount,
    lastModified = CURRENT_TIMESTAMP()

WHEN NOT MATCHED THEN
  INSERT (
    source,
    propertyName,
    date,
    totalLeads,
    totalEois,
    totalBookings,
    totalRevenue,
    totalDiscount,
    added,
    lastModified
  )
  VALUES (
    s.source,
    s.propertyName,
    s.date,
    s.totalLeads,
    s.totalEois,
    s.totalBookings,
    s.totalRevenue,
    s.totalDiscount,
    CURRENT_TIMESTAMP(),
    CURRENT_TIMESTAMP()
  );
`;

  /* ---------------- EXECUTE ---------------- */

  await bigquery.query({
    query,
    location: LOCATION,
    params: {
      source: input.source,
      propertyName: input.propertyName,
      date: safeDate,
      totalLeads: input.metrics.totalLeads ?? 0,
      totalEois: input.metrics.totalEois ?? 0,
      totalBookings: input.metrics.totalBookings ?? 0,
      totalRevenue: input.metrics.totalRevenue ?? 0,
      totalDiscount: input.metrics.totalDiscount ?? 0,
    },
    types: {
      source: "STRING",
      propertyName: "STRING",
      date: "STRING",
      totalLeads: "INT64",
      totalEois: "INT64",
      totalBookings: "INT64",
      totalRevenue: "INT64",
      totalDiscount: "INT64",
    },
  });
}
