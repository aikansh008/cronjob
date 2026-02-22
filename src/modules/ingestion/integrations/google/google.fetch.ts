import { googleAdsClient } from "../../../../config/googleAds";
import { env } from "../../../../config/env";

export const fetchGoogleAds = async (
  customerId: string,
  start: string,
  end: string
) => {
  const customer = googleAdsClient.Customer({
    customer_id: customerId,
    refresh_token: env.googleRefreshToken!,
    login_customer_id: env.googleLoginCustomerId!,
  });
// this is used to fetch google ads data in a particular time
  const query = `
    SELECT
      campaign.id,
      campaign.name,
      campaign.status,
      campaign.advertising_channel_type,
      campaign.start_date,
      campaign.end_date,
      segments.date,
      metrics.cost_micros,
      metrics.impressions,
      metrics.clicks,
      metrics.conversions
    FROM campaign
    WHERE segments.date BETWEEN '${start}' AND '${end}'
  `;

  return customer.query(query);
};

// Fetch lifetime aggregated metrics for summary 
export const fetchGoogleAdsLifetime = async (
  customerId: string,
  start: string,
  end: string
) => {
  const customer = googleAdsClient.Customer({
    customer_id: customerId,
    refresh_token: env.googleRefreshToken!,
    login_customer_id: env.googleLoginCustomerId!,
  });

  const query = `
    SELECT
      campaign.id,
      campaign.name,
      campaign.status,
      campaign.advertising_channel_type,
      campaign.start_date,
      campaign.end_date,
      metrics.cost_micros,
      metrics.impressions,
      metrics.clicks,
      metrics.conversions
    FROM campaign
    WHERE campaign.start_date <= '${end}'
  `;

  return customer.query(query);
};
