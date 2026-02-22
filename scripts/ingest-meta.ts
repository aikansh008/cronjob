import { ingestMetaAds } from '../src/modules/ingestion/integrations/meta/meta.ingest';

(async () => {
  try {
    await ingestMetaAds();
    console.log('Meta ingestion complete!');
    process.exit(0);
  } catch (err) {
    console.error('Meta ingestion failed:', err);
    process.exit(1);
  }
})();
