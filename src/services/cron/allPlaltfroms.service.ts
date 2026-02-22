import { ingestGoogleAds } from "../../modules/ingestion/integrations/google/google.ingest";
import { ingestMetaAds } from "../../modules/ingestion/integrations/meta/meta.ingest";

export const syncGoogleCampaigns = async () => {
  await ingestGoogleAds();
};

export const syncMetaCampaigns = async () => {
  await ingestMetaAds();
};
