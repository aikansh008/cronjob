import {
  AdvertisingChannelTypeMap,
  CampaignServingStatusMap,
} from "../../data/campaignEnum";
export const normalizeGoogleRow = (row: any, master: boolean) => {
  // Guard required identifiers
  if (!row?.campaign?.id) return null;

  const cost = row.metrics.cost_micros / 1e6;
  const leads = Math.round(row.metrics.conversions || 0);
  const impressions = row.metrics.impressions || 0;
  const clicks = row.metrics.clicks || 0;

  // Skip row if everything is zero
  if (
    cost === 0 &&
    leads === 0 &&
    impressions === 0 &&
    clicks === 0 &&
    !master
  ) {
    return null;
  }

  const out = {
    campaignId: row.campaign.id.toString(),
    campaignName: row.campaign.name,

    status: CampaignServingStatusMap[row.campaign.status] ?? "unknown",

    medium:
      AdvertisingChannelTypeMap[row.campaign.advertising_channel_type] ??
      "unknown",

    startDate: row.campaign.start_date,
    endDate:
      CampaignServingStatusMap[row.campaign.serving_status] === "active" ||
      row.campaign.end_date === "2037-12-30"
        ? null
        : row.campaign.end_date,
    // Use segment date or fallback to campaign start date or today
    date:
      row.segments?.date ||
      row.campaign.start_date ||
      new Date().toISOString().split("T")[0],

    totalCost: cost,
    totalLeads: leads,
    totalImpressions: impressions,
    totalClicks: clicks,
  };
  return out;
};
