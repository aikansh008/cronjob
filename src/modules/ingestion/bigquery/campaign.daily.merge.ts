import { bigquery } from "../../../config/bigquery";
import { env } from "../../../config/env";

const DATASET = env.bqDatasetId!;
const TABLE = "campaign_daily_metrics";

/**
 * Fetch existing rows to build oldCampaignMap
 */
const getExistingCampaignMap = async (rows: any[]) => {
  if (!rows.length) return new Map<string, any>();

  const keys = rows.map((r) => ({
    campaignId: r.campaignId,
    date: r.date,
  }));

  const query = `
    SELECT
      campaignId,
      date,
      totalCost,
      totalLeads,
      totalImpressions,
      totalClicks
    FROM \`${DATASET}.${TABLE}\`
    WHERE EXISTS (
      SELECT 1
      FROM UNNEST(@keys) k
      WHERE campaignId = k.campaignId
        AND SAFE_CAST(date AS DATE) = SAFE_CAST(k.date AS DATE)
    )
  `;

  const [existingRows] = await bigquery.query({
    query,
    params: { keys },
    types: {
      keys: [{ campaignId: "STRING", date: "STRING" }],
    },
    location: env.bqLocation!,
  });

  const map = new Map<string, any>();
  for (const row of existingRows as any[]) {
    map.set(`${row.campaignId}_${row.date}`, row);
  }

  return map;
};

export const mergeDaily = async (rows: any[]) => {
  if (!rows || !rows.length) {
    console.log("[mergeDaily] No rows received");
    return new Map<string, any>();
  }


  const cleanRows = rows
    .filter((r) => r && r.campaignId)
    .map((r) => ({
      campaignId: String(r.campaignId),
      date:
        typeof r.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.date)
          ? r.date
          : new Date().toISOString().slice(0, 10),
      totalCost: Number(r.totalCost ?? 0),
      totalLeads: Number(r.totalLeads ?? 0),
      totalImpressions: Number(r.totalImpressions ?? 0),
      totalClicks: Number(r.totalClicks ?? 0),
    }));

  console.log(`[mergeDaily] Processing ${cleanRows.length} rows`);
  console.log(`[mergeDaily] First row:`, cleanRows[0]);


  const oldCampaignMap = await getExistingCampaignMap(cleanRows);


  const query = `
MERGE \`${DATASET}.${TABLE}\` T
USING (
  SELECT
    campaignId,
    SAFE_CAST(date AS DATE) AS date,
    totalCost,
    totalLeads,
    totalImpressions,
    totalClicks
  FROM UNNEST(@rows)
  WHERE SAFE_CAST(date AS DATE) IS NOT NULL
) S
ON
  T.campaignId = S.campaignId
  AND SAFE_CAST(T.date AS DATE) = S.date   -- ✅ FIXED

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
    date,
    totalCost,
    totalLeads,
    totalImpressions,
    totalClicks,
    added,
    lastModified
  )
  VALUES (
    S.campaignId,
    S.date,
    S.totalCost,
    S.totalLeads,
    S.totalImpressions,
    S.totalClicks,
    CURRENT_TIMESTAMP(),
    CURRENT_TIMESTAMP()
  );
`;


  await bigquery.query({
    query,
    params: { rows: cleanRows },
    types: {
      rows: [
        {
          campaignId: "STRING",
          date: "STRING",
          totalCost: "FLOAT",
          totalLeads: "INT64",
          totalImpressions: "INT64",
          totalClicks: "INT64",
        },
      ],
    },
    location: env.bqLocation!,
  });

  console.log("[mergeDaily] MERGE completed successfully");

  return oldCampaignMap;
};
