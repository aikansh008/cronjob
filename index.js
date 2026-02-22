import { ingestGoogleAds } from "./integrations/google/google.ingest.js";
import { ingestMetaAds } from "./integrations/meta/meta.ingest.js";

export const marketing = async (req, res) => {
  try {
    console.log("Marketing ingestion started");

    await ingestGoogleAds();
    await ingestMetaAds();

    console.log("Marketing ingestion completed");
    res.status(200).send("Marketing sync done");
  } catch (error) {
    console.error(error);
    res.status(500).send("Marketing sync failed");
  }
};
