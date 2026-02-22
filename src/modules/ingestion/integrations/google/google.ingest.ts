import { fetchGoogleAds, fetchGoogleAdsLifetime } from "./google.fetch";
import { normalizeGoogleRow } from "./google.normalize";
import { mergeDaily } from "../../bigquery/campaign.daily.merge";
import { mergeSummary } from "../../bigquery/campaign.summary.merge";
import { mergeMaster } from "../../bigquery/campaign.master.merge";
import { getCheckpoint, updateCheckpoint } from "../../bigquery/checkpoint.repo";
import { today } from "../../utils/date";
import { env } from "../../../../config/env";


export const ingestGoogleAds = async () => {
  const customerIds = env.googleCustomerIds!.split(",");

  for (const customerId of customerIds) {
    console.log(`📥 Ingesting Google Ads for customer ${customerId}`);

    // Fetch daily data (full history)
    const end = today();
    const start = "2024-01-01";

    console.log(`Fetching daily data from ${start} to ${end} for customer ${customerId}`);

    const dailyRowsRaw = await fetchGoogleAds(customerId, start, end);

    const dailyRows = dailyRowsRaw
      .map((row) => normalizeGoogleRow(row, false))
      .filter((row) => row && row.campaignId);

    console.log(`[Google] Daily rows: ${dailyRows.length}`);

    const oldCampaignMap = await mergeDaily(dailyRows);

    // Fetch lifetime data from checkpoint (incremental) or fallback to 2024-01-01 on first run
    const lastCheckpoint = await getCheckpoint("google", customerId);
    const LIFETIME_START = lastCheckpoint ?? "2024-01-01";

    console.log(`Fetching lifetime data from ${LIFETIME_START} to ${end} for customer ${customerId}`);

    const lifetimeRows = await fetchGoogleAdsLifetime(customerId, LIFETIME_START, end);

    console.log(`[Google] Fetched ${lifetimeRows?.length || 0} lifetime rows`);

    /** Summary rows (lifetime totals, skip zero rows) */
    const summaryRows = lifetimeRows
      .map((row) => normalizeGoogleRow(row, false))
      .filter((row) => row && row.campaignId);

    /** Master rows (keep even zero rows) */
    const masterRows = lifetimeRows
      .map((row) => normalizeGoogleRow(row, true))
      .filter((row) => row && row.campaignId);

    console.log(`[Google] Processed - Summary: ${summaryRows.length}, Master: ${masterRows.length}`);
    if (summaryRows.length > 0) console.log(`[Google] First summary row:`, summaryRows[0]);
    if (masterRows.length > 0) console.log(`[Google] First master row:`, masterRows[0]);

    /** Summary merge */
    await mergeSummary(summaryRows, oldCampaignMap);

    /** Master merge */
    await mergeMaster(customerId, masterRows, new Map(), "google");

    /** Update checkpoint */
    await updateCheckpoint("google", customerId, end);

    console.log(`[Google] Ingestion complete for customer ${customerId}`);
  }
};
