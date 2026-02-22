import { bigquery } from "../../../config/bigquery";
import { env } from "../../../config/env";

const DATASET = env.bqDatasetId!;
const TABLE = "campaign_summary";

/**
 * Merge campaign-level summary metrics
 * Uses DELTA rows derived from daily oldCampaignMap
 */
export const mergeSummary = async (
  rows: any[],
  oldCampaignMap: Map<string, any>
) => {
  if (!rows || !rows.length) {
    console.log("[mergeSummary] No rows received");
    return;
  }

  console.log(`[mergeSummary] Received ${rows.length} rows`);
  console.log(`[mergeSummary] First 3 rows:`, JSON.stringify(rows.slice(0, 3), null, 2));

  const today = new Date().toISOString().slice(0, 10);
  const validRows = rows
    .filter((r) => r && r.campaignId)
    .map((r) => {
      const parsed = {
        campaignId: String(r.campaignId),
        date:
          typeof r.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.date)
            ? r.date
            : today,
        totalCost: parseFloat(String(r.totalCost ?? 0)),
        totalLeads: parseInt(String(r.totalLeads ?? 0), 10),
        totalImpressions: parseInt(String(r.totalImpressions ?? 0), 10),
        totalClicks: parseInt(String(r.totalClicks ?? 0), 10),
      };
      console.log(`[mergeSummary] Parsed row - Campaign ${r.campaignId}: cost=${parsed.totalCost}, leads=${parsed.totalLeads}`);
      return parsed;
    });

  if (!validRows.length) {
    console.log("[mergeSummary] No valid rows after cleanup");
    return;
  }

  console.log(`[mergeSummary] Valid rows: ${validRows.length}`);

  // Summary table contains full totals, not deltas - use the aggregated values directly
  const cleanRows = validRows.map((r) => ({
    campaignId: r.campaignId,
    totalCost: r.totalCost ?? 0,
    totalLeads: r.totalLeads ?? 0,
    totalImpressions: r.totalImpressions ?? 0,
    totalClicks: r.totalClicks ?? 0,
  }));

  console.log(`[mergeSummary] Clean rows to merge:`, JSON.stringify(cleanRows.slice(0, 2), null, 2));

  /* ---------------- MERGE QUERY ---------------- */

  const query = `
MERGE \`${DATASET}.${TABLE}\` T
USING (
  SELECT
    campaignId,
    SUM(totalCost) AS totalCost,
    SUM(totalLeads) AS totalLeads,
    SUM(totalImpressions) AS totalImpressions,
    SUM(totalClicks) AS totalClicks
  FROM UNNEST(@rows)
  GROUP BY campaignId
) S
ON T.campaignId = S.campaignId

WHEN MATCHED THEN
  UPDATE SET
    totalCost        = S.totalCost,
    totalLeads       = S.totalLeads,
    totalImpressions = S.totalImpressions,
    totalClicks      = S.totalClicks,
    lastModified     = CURRENT_TIMESTAMP()

WHEN NOT MATCHED THEN
  INSERT (
    campaignId,
    totalCost,
    totalLeads,
    totalImpressions,
    totalClicks,
    added,
    lastModified
  )
  VALUES (
    S.campaignId,
    S.totalCost,
    S.totalLeads,
    S.totalImpressions,
    S.totalClicks,
    CURRENT_TIMESTAMP(),
    CURRENT_TIMESTAMP()
  );
`;

  /* ---------------- EXECUTE ---------------- */

  await bigquery.query({
    query,
    params: { rows: cleanRows },
    types: {
      rows: [
        {
          campaignId: "STRING",
          totalCost: "FLOAT",
          totalLeads: "INT64",
          totalImpressions: "INT64",
          totalClicks: "INT64",
        },
      ],
    },
    location: env.bqLocation!,
  });

  console.log("[mergeSummary] MERGE completed successfully");
};
