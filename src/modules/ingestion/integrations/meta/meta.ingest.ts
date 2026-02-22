import {
  fetchMetaInsights,
  fetchMetaCampaigns,
  fetchMetaAdsets,
  fetchMetaLifetimeInsights,
} from "./meta.fetch";
import { normalizeMetaRow } from "./meta.normalize";
import { mergeDaily } from "../../bigquery/campaign.daily.merge";
import { mergeSummary } from "../../bigquery/campaign.summary.merge";
import { mergeMaster } from "../../bigquery/campaign.master.merge";
import { getCheckpoint, updateCheckpoint } from "../../bigquery/checkpoint.repo";
import { today } from "../../utils/date";
import { env } from "../../../../config/env";


/* ---------------- HELPERS ---------------- */

const TODAY = today();

const isValidDate = (d: any): d is string =>
  typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);

const safeDate = (d: any): string => (isValidDate(d) ? d : TODAY);


export const ingestMetaAds = async () => {
  const accountId = env.metaAdAccountId!;

  // Get checkpoint for incremental daily fetching
  const lastCheckpoint = await getCheckpoint("meta", accountId);
  const end = TODAY;

  // Lifetime insights should ALWAYS fetch from beginning, not from checkpoint
  console.log(`[Meta] Fetching lifetime insights from 2024-01-01 to ${end}`);
  console.log(`[Meta] Fetching daily insights from ${lastCheckpoint ?? "2024-01-01"} to ${end}`);

  const [lifetimeInsights, campaigns, adsets] = await Promise.all([
    fetchMetaLifetimeInsights("2024-01-01", end),  // ALWAYS from beginning
    fetchMetaCampaigns(),
    fetchMetaAdsets(),
  ]);

  // Campaign metadata map
  const campaignMap = new Map<string, any>(
    campaigns.map((c: any) => [
      c.id,
      {
        name: c.name,
        status: c.effective_status || c.status,
        startDate: c.start_time?.split("T")[0] || null,
        endDate: c.stop_time?.split("T")[0] || null,
      },
    ])
  );

  // Process rows
  const summaryRows: any[] = [];
  const masterRows: any[] = [];
  const dailyRows: any[] = [];
  const insightCampaignIds = new Set<string>();

  // Fetch daily insights (from checkpoint or full history on first run)
  const dailyStart = lastCheckpoint ?? "2024-01-01";
  const dailyEnd = TODAY;

  const dailyInsights = await fetchMetaInsights(dailyStart, dailyEnd);

  for (const row of dailyInsights || []) {
    const normalized = normalizeMetaRow(row, campaignMap, false);
    if (normalized) {
      dailyRows.push(normalized);
    }
  }

  // Process lifetime insights for summary and master tables
  for (const row of lifetimeInsights || []) {
    if (!row.campaign_id) continue;

    // Parse spend as a strict float to preserve decimals
    const cost = parseFloat(String(row.spend || "0"));
    const impressions = parseInt(String(row.impressions || "0"), 10);
    const clicks = parseInt(String(row.clicks || "0"), 10);
    
    // Extract leads from actions array
    let leads = 0;
    
    if (row.actions && Array.isArray(row.actions)) {
      const leadAction = row.actions.find((action: any) => action.action_type === 'lead');
      if (leadAction) {
        leads = parseInt(String(leadAction.value || "0"), 10);
      }
    }

    const campaign = campaignMap.get(row.campaign_id) || {};
    const status = (campaign?.status || "active").toLowerCase();
    const startDate = campaign?.startDate || TODAY;
    const endDate = campaign?.endDate || null;

    insightCampaignIds.add(String(row.campaign_id));

    // Summary row with lifetime totals
    summaryRows.push({
      campaignId: String(row.campaign_id),
      date: TODAY,
      totalCost: cost,
      totalLeads: leads,
      totalImpressions: impressions,
      totalClicks: clicks,
    });

    // Master row - campaign metadata with lifetime metrics
    masterRows.push({
      campaignId: String(row.campaign_id),
      campaignName: String(row.campaign_name || campaign?.name || row.campaign_id),
      source: "meta",
      medium: "display",
      status: status,
      startDate: startDate,
      endDate: endDate,
      date: TODAY,
      totalCost: cost,
      totalLeads: leads,
      totalImpressions: impressions,
      totalClicks: clicks,
      activeDuration: (cost > 0 || leads > 0 || impressions > 0 || clicks > 0) ? 1 : 0,
    });
  }

  // Add zero-metric summary rows for campaigns with no insights
  for (const c of campaigns) {
    if (!insightCampaignIds.has(String(c.id))) {
      summaryRows.push({
        campaignId: String(c.id),
        date: TODAY,
        totalCost: 0,
        totalLeads: 0,
        totalImpressions: 0,
        totalClicks: 0,
      });
    }
  }

  // Add campaigns without insights to MASTER ONLY
  for (const c of campaigns) {
    const hasInsight = lifetimeInsights?.some((i: any) => i.campaign_id === c.id);
    if (!hasInsight) {
      const status = (c.effective_status || c.status || "unknown").toLowerCase();
      const startDate = c.start_time?.split("T")[0] || null;
      const endDate = c.stop_time?.split("T")[0] || null;
      
      masterRows.push({
        campaignId: c.id,
        campaignName: c.name,
        source: "meta",
        medium: "display",
        status: status,
        startDate: startDate,
        endDate: endDate,
        date: TODAY,
        totalCost: 0,
        totalLeads: 0,
        totalImpressions: 0,
        totalClicks: 0,
        activeDuration: 0,
      });
    }
  }

  console.log(`[Meta] Processed - Summary: ${summaryRows.length}, Master: ${masterRows.length}, Daily: ${dailyRows.length}`);

  if (!summaryRows.length && !masterRows.length) {
    console.log("[Meta] No rows to process");
    return;
  }

  // Merge data into BigQuery tables
  if (dailyRows.length > 0) {
    console.log("[Meta] Starting mergeDaily...");
    const oldCampaignMap = await mergeDaily(dailyRows);
    console.log("[Meta] mergeDaily completed");
  }

  if (summaryRows.length > 0) {
    console.log("[Meta] Starting mergeSummary...");
    await mergeSummary(summaryRows, campaignMap);
    console.log("[Meta] mergeSummary completed");
  }

  if (masterRows.length > 0) {
    console.log("[Meta] Starting mergeMaster...");
    await mergeMaster(accountId, masterRows, campaignMap, "meta");
    console.log("[Meta] mergeMaster completed");
  }

  // Update checkpoint
  await updateCheckpoint("meta", accountId, end);

  console.log("[Meta] Ingestion complete!");
};
