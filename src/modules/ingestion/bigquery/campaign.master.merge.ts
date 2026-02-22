import { bigquery } from "../../../config/bigquery";
import { env } from "../../../config/env";

const DATASET = env.bqDatasetId!;
const TABLE = "campaign_master";

export const mergeMaster = async (
  accountId: string,
  rows: any[],
  oldCampaignMap: Map<string, any>,
  source: string
) => {
  if (!rows?.length) {
    console.log("[mergeMaster] No rows received");
    return;
  }

  console.log(`[mergeMaster] Received ${rows.length} rows from source: ${source}`);
  console.log(`[mergeMaster] First 2 rows:`, JSON.stringify(rows.slice(0, 2), null, 2));

  const today = new Date().toISOString().slice(0, 10);

  /* ---------------- SANITIZE INPUT ---------------- */

  const preparedRows = rows
    .filter((r) => r?.campaignId)
    .map((r) => {
      const safeDate =
        typeof r.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.date)
          ? r.date
          : today;

      return {
        campaignId: String(r.campaignId),
        campaignName: r.campaignName ?? null,
        accountId,
        source,
        medium: r.medium ?? null,
        status: r.status?.toLowerCase() ?? null,

        date: safeDate,
        startDate: r.startDate ?? safeDate,
        endDate: r.endDate ?? safeDate,

        totalCost: parseFloat(String(r.totalCost ?? 0)),
        totalLeads: parseInt(String(r.totalLeads ?? 0), 10),
        totalImpressions: parseInt(String(r.totalImpressions ?? 0), 10),
        totalClicks: parseInt(String(r.totalClicks ?? 0), 10),

        activeDuration:
          !oldCampaignMap.has(`${r.campaignId}_${safeDate}`) &&
          ((r.totalCost ?? 0) > 0 ||
            (r.totalLeads ?? 0) > 0 ||
            (r.totalImpressions ?? 0) > 0 ||
            (r.totalClicks ?? 0) > 0)
            ? 1
            : 0,
      };
    });

  if (!preparedRows.length) {
    console.log("[mergeMaster] No prepared rows after processing");
    return;
  }

  console.log(`[mergeMaster] Prepared ${preparedRows.length} rows for merge`);
  console.log(`[mergeMaster] First 2 prepared rows:`, JSON.stringify(preparedRows.slice(0, 2), null, 2));


  const query = `
MERGE \`${DATASET}.${TABLE}\` T
USING (
  SELECT
    campaignId,
    ANY_VALUE(campaignName) AS campaignName,
    ANY_VALUE(accountId) AS accountId,
    ANY_VALUE(source) AS source,
    ANY_VALUE(medium) AS medium,

    -- latest status
    ARRAY_AGG(
      status
      ORDER BY SAFE_CAST(date AS DATE) DESC
      LIMIT 1
    )[OFFSET(0)] AS status,

    -- earliest start date
    MIN(
      COALESCE(
        SAFE_CAST(startDate AS DATE),
        SAFE_CAST(date AS DATE)
      )
    ) AS startDate,

    -- derived end date only when activity exists
    MAX(
      IF(
        totalCost > 0
        OR totalLeads > 0
        OR totalImpressions > 0
        OR totalClicks > 0,
        COALESCE(
          SAFE_CAST(endDate AS DATE),
          SAFE_CAST(date AS DATE)
        ),
        NULL
      )
    ) AS derivedEndDate,

    SUM(activeDuration) AS activeDuration

  FROM UNNEST(@rows)
  GROUP BY campaignId
) S
ON T.campaignId = S.campaignId

WHEN MATCHED THEN
  UPDATE SET
    startDate = S.startDate,
    endDate = COALESCE(
      GREATEST(T.endDate, S.derivedEndDate),
      S.derivedEndDate
    ),
    status = S.status,
    activeDuration = T.activeDuration + S.activeDuration,
    lastModified = CURRENT_TIMESTAMP()

WHEN NOT MATCHED THEN
  INSERT (
    campaignId,
    campaignName,
    accountId,
    source,
    medium,
    activeDuration,
    startDate,
    endDate,
    status,
    added,
    lastModified
  )
  VALUES (
    S.campaignId,
    S.campaignName,
    S.accountId,
    S.source,
    S.medium,
    S.activeDuration,
    S.startDate,
    S.derivedEndDate,
    S.status,
    CURRENT_TIMESTAMP(),
    CURRENT_TIMESTAMP()
  );
`;

  /* ---------------- EXECUTE ---------------- */

  await bigquery.query({
    query,
    location: env.bqLocation!,
    params: { rows: preparedRows },
    types: {
      rows: [
        {
          campaignId: "STRING",
          campaignName: "STRING",
          accountId: "STRING",
          source: "STRING",
          medium: "STRING",
          status: "STRING",
          date: "STRING",
          startDate: "STRING",
          endDate: "STRING",
          totalCost: "FLOAT",
          totalLeads: "INT64",
          totalImpressions: "INT64",
          totalClicks: "INT64",
          activeDuration: "INT64",
        },
      ],
    },
  });

  console.log("[mergeMaster] MERGE completed successfully");
};
