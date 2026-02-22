import axios from "axios"
import { META_CONFIG } from "../../../../config/metaAds"

const BASE_URL = "https://graph.facebook.com/v19.0"

/**
 * Fetch all pages of Meta Insights with pagination
 */
export const fetchMetaInsights = async (since: string, until: string) => {
  const url = `${BASE_URL}/${META_CONFIG.adAccountId}/insights`;
  let allData: any[] = [];
  let after: string | null = null;
  let page = 1;

  const baseParams = {
    access_token: META_CONFIG.accessToken,
    level: "campaign",
    time_increment: 1, // Get daily breakdown
    fields: "campaign_id,campaign_name,spend,impressions,clicks,actions,date_start",
    time_range: JSON.stringify({ since, until }),
    limit: 1000,
  };

  console.log(`[Meta.fetch] Fetching daily insights from ${since} to ${until}`);

  while (true) {
    const params: any = { ...baseParams };
    
    if (after) {
      params.after = after;
    }

    try {
      const res = await axios.get(url, { params });
      const data = res.data.data || [];
      
      console.log(`[Meta.fetch] Page ${page}: Fetched ${data.length} daily rows`);
      allData = allData.concat(data);

      // Check for more pages using cursor
      if (res.data.paging?.cursors?.after) {
        after = res.data.paging.cursors.after;
        page++;
      } else {
        break;
      }
    } catch (error: any) {
      console.error(`[Meta.fetch] Error fetching daily page ${page}:`, error?.response?.data || error.message);
      break;
    }
  }

  console.log(`[Meta.fetch] ✅ Total daily insight rows fetched: ${allData.length}`);
  return allData;
}

/**
 * Fetch all pages of lifetime aggregated insights with pagination
 */
export const fetchMetaLifetimeInsights = async (since: string, until: string) => {
  const url = `${BASE_URL}/${META_CONFIG.adAccountId}/insights`;
  let allData: any[] = [];
  let after: string | null = null;
  let page = 1;

  const baseParams = {
    access_token: META_CONFIG.accessToken,
    level: "campaign",
    fields: "campaign_id,campaign_name,spend,impressions,clicks,actions,date_start,date_stop",
    time_range: JSON.stringify({ since, until }),
    limit: 1000,
  };

  console.log(`[Meta.fetch] Fetching lifetime insights from ${since} to ${until}`);

  while (true) {
    const params: any = { ...baseParams };
    
    if (after) {
      params.after = after;
    }

    try {
      const res = await axios.get(url, { params });
      const data = res.data.data || [];
      
      console.log(`[Meta.fetch] Page ${page}: Fetched ${data.length} lifetime rows`);
      allData = allData.concat(data);

      // Check for more pages using cursor
      if (res.data.paging?.cursors?.after) {
        after = res.data.paging.cursors.after;
        page++;
      } else {
        break;
      }
    } catch (error: any) {
      console.error(`[Meta.fetch] Error fetching lifetime page ${page}:`, error?.response?.data || error.message);
      break;
    }
  }

  console.log(`[Meta.fetch] ✅ Total lifetime insight rows fetched: ${allData.length}`);
  return allData;
}

/**
 * Fetch all pages of campaigns with pagination
 */
export const fetchMetaCampaigns = async () => {
  const url = `${BASE_URL}/${META_CONFIG.adAccountId}/campaigns`;
  let allData: any[] = [];
  let after: string | null = null;
  let page = 1;

  console.log(`[Meta.fetch] Fetching all campaigns`);

  while (true) {
    const params: any = {
      access_token: META_CONFIG.accessToken,
      fields: "id,name,status,effective_status,start_time,stop_time",
      limit: 1000,
    };

    if (after) {
      params.after = after;
    }

    try {
      const res = await axios.get(url, { params });
      const data = res.data.data || [];
      
      console.log(`[Meta.fetch] Page ${page}: Fetched ${data.length} campaigns`);
      allData = allData.concat(data);

      // Check if there are more pages
      if (res.data.paging?.cursors?.after) {
        after = res.data.paging.cursors.after;
        page++;
      } else {
        // No more pages
        break;
      }
    } catch (error: any) {
      console.error(`[Meta.fetch] Error fetching campaigns page ${page}:`, error?.response?.data || error.message);
      break;
    }
  }

  console.log(`[Meta.fetch] ✅ Total campaigns fetched: ${allData.length}`);
  return allData;
}

/**
 * Fetch ad sets with pagination
 */
export const fetchMetaAdsets = async () => {
  const url = `${BASE_URL}/${META_CONFIG.adAccountId}/adsets`;
  let allData: any[] = [];
  let after: string | null = null;
  let page = 1;

  console.log(`[Meta.fetch] Fetching ad sets`);

  while (true) {
    const params: any = {
      access_token: META_CONFIG.accessToken,
      fields: "id,name,status,start_time,end_time,optimization_goal,billing_event",
      limit: 500,
    };

    if (after) {
      params.after = after;
    }

    try {
      const res = await axios.get(url, { params });
      const data = res.data.data || [];
      
      console.log(`[Meta.fetch] Page ${page}: Fetched ${data.length} ad sets`);
      allData = allData.concat(data);

      // Check if there are more pages
      if (res.data.paging?.cursors?.after) {
        after = res.data.paging.cursors.after;
        page++;
      } else {
        // No more pages
        break;
      }
    } catch (error) {
      console.error(`[Meta.fetch] Error fetching ad sets page ${page}:`, error);
      break;
    }
  }

  console.log(`[Meta.fetch] Total ad sets fetched: ${allData.length}`);
  return allData;
}
