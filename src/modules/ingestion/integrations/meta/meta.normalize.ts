export const normalizeMetaRow = (
  row: any,
  campaignMap: Map<string, any>,
  master: boolean
) => {
  // ✅ Must have campaign_id
  if (!row.campaign_id) {
    return null;
  }

  const cost = parseFloat(String(row.spend || "0"));
  const impressions = parseInt(String(row.impressions || "0"), 10);
  const clicks = parseInt(String(row.clicks || "0"), 10);
  
  let leads = 0;
  if (row.actions && Array.isArray(row.actions)) {
    const leadAction = row.actions.find((action: any) => action.action_type === 'lead');
    if (leadAction) {
      leads = parseInt(String(leadAction.value || "0"), 10);
    } else {
      const registrationAction = row.actions.find((action: any) => 
        action.action_type === 'offsite_complete_registration_add_meta_leads'
      );
      if (registrationAction) {
        leads = parseInt(String(registrationAction.value || "0"), 10);
      }
    }
  }

  // Log raw data for debugging
  if (!master) {
    console.log(`[Meta.normalize] Campaign ${row.campaign_id} daily row:`, {
      spend: row.spend,
      impressions: row.impressions,
      clicks: row.clicks,
      actions: row.actions,
      date_start: row.date_start,
      parsed: { cost, impressions, clicks, leads }
    });
  }

  // ✅ Skip empty rows only for non-master
  if (
    cost === 0 &&
    impressions === 0 &&
    clicks === 0 &&
    leads === 0 &&
    !master
  ) {
    return null;
  }

  const campaign = campaignMap.get(row.campaign_id) || {};
  const status = campaign?.status?.toLowerCase() || "deleted";


  let date = row.date_start || campaign?.startDate || new Date().toISOString().split("T")[0];
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    console.error(`[Meta] Invalid or missing date for campaign ${row.campaign_id}:`, date, 'Full row:', JSON.stringify(row));
    fetch('http://127.0.0.1:7242/ingest/5bf4e39f-e92d-450d-8570-28dcb2514141',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'meta.normalize.ts:36',message:'Invalid date detected - applying fallback',data:{campaignId:row.campaign_id,date_start:row.date_start,campaignStartDate:campaign?.startDate,dateBeforeFallback:date},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'A'})}).catch(()=>{});
    // #endregion
    date = new Date().toISOString().split("T")[0];
  }

  // #region agent log
  if (!date) {
    fetch('http://127.0.0.1:7242/ingest/5bf4e39f-e92d-450d-8570-28dcb2514141',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'meta.normalize.ts:40',message:'Date is still null after fallback',data:{campaignId:row.campaign_id,date_start:row.date_start,campaignStartDate:campaign?.startDate},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'A'})}).catch(()=>{});
  }
  // #endregion

  if (master) {
    return {
      campaignId: String(row.campaign_id),
      campaignName: String(row.campaign_name || row.campaign_id),
      // propertyName removed unless you need it in your table
      source: "meta",
      medium: "display",
      activeDuration: (cost > 0 || impressions > 0 || clicks > 0 || leads > 0) ? 1 : 0,
      startDate: row.date_start || campaign?.startDate || date,
      endDate: row.date_stop || campaign?.endDate || null,
      status: status,
      added: new Date().toISOString(),
      lastModified: new Date().toISOString(),
      accountId: campaign?.accountId || row.account_id || undefined, // Only include if present
      date, // ensure master rows carry a non-null date for downstream merges
    };
  } else {
    // Only daily table fields
    return {
      campaignId: String(row.campaign_id),
      date,
      totalCost: cost,
      totalLeads: leads,
      totalImpressions: impressions,
      totalClicks: clicks,
    };
  }
};
