import { ingestGoogleAds } from '../src/modules/ingestion/integrations/google/google.ingest';

(async () => {
  try {
    await ingestGoogleAds();
    console.log('Google Ads ingestion complete!');
    process.exit(0);
  } catch (err) {
    console.error('Google Ads ingestion failed:', err);
    process.exit(1);
  }
})();
