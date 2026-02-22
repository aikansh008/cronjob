import { bigquery } from "../config/bigquery";
import { env } from "../config/env";

const DATASET = env.bqDatasetId!;

async function createTables() {
  console.log("🚀 Creating BigQuery tables...\n");

  const tables = [
    {
      name: "ingestion_checkpoint",
      schema: [
        { name: "source", type: "STRING", mode: "REQUIRED" },
        { name: "accountId", type: "STRING", mode: "REQUIRED" },
        { name: "lastSyncedDate", type: "DATE", mode: "REQUIRED" },
        { name: "lastModified", type: "TIMESTAMP", mode: "NULLABLE" },
      ],
    },
    {
      name: "campaign_daily_metrics",
      schema: [
        { name: "campaignId", type: "STRING", mode: "REQUIRED" },
        { name: "date", type: "DATE", mode: "REQUIRED" },
        { name: "totalCost", type: "FLOAT64", mode: "NULLABLE" },
        { name: "totalLeads", type: "INT64", mode: "NULLABLE" },
        { name: "totalImpressions", type: "INT64", mode: "NULLABLE" },
        { name: "totalClicks", type: "INT64", mode: "NULLABLE" },
        { name: "added", type: "TIMESTAMP", mode: "NULLABLE" },
        { name: "lastModified", type: "TIMESTAMP", mode: "NULLABLE" },
      ],
    },
    {
      name: "campaign_summary",
      schema: [
        { name: "campaignId", type: "STRING", mode: "REQUIRED" },
        { name: "totalCost", type: "FLOAT64", mode: "NULLABLE" },
        { name: "totalLeads", type: "INT64", mode: "NULLABLE" },
        { name: "totalImpressions", type: "INT64", mode: "NULLABLE" },
        { name: "totalClicks", type: "INT64", mode: "NULLABLE" },
        { name: "added", type: "TIMESTAMP", mode: "NULLABLE" },
        { name: "lastModified", type: "TIMESTAMP", mode: "NULLABLE" },
      ],
    },
    {
      name: "campaign_master",
      schema: [
        { name: "campaignId", type: "STRING", mode: "REQUIRED" },
        { name: "campaignName", type: "STRING", mode: "NULLABLE" },
        { name: "accountId", type: "STRING", mode: "NULLABLE" },
        { name: "propertyName", type: "STRING", mode: "NULLABLE" },
        { name: "source", type: "STRING", mode: "NULLABLE" },
        { name: "medium", type: "STRING", mode: "NULLABLE" },
        { name: "status", type: "STRING", mode: "NULLABLE" },
        { name: "startDate", type: "DATE", mode: "NULLABLE" },
        { name: "endDate", type: "DATE", mode: "NULLABLE" },
        { name: "totalCost", type: "FLOAT64", mode: "NULLABLE" },
        { name: "totalLeads", type: "INT64", mode: "NULLABLE" },
        { name: "totalImpressions", type: "INT64", mode: "NULLABLE" },
        { name: "totalClicks", type: "INT64", mode: "NULLABLE" },
        { name: "activeDuration", type: "INT64", mode: "NULLABLE" },
        { name: "added", type: "TIMESTAMP", mode: "NULLABLE" },
        { name: "lastModified", type: "TIMESTAMP", mode: "NULLABLE" },
      ],
    },
    {
      name: "enquiries_daily_metrics",
      schema: [
        { name: "source", type: "STRING", mode: "REQUIRED" },
        { name: "propertyName", type: "STRING", mode: "NULLABLE" },
        { name: "date", type: "DATE", mode: "REQUIRED" },
        { name: "totalLeads", type: "INT64", mode: "NULLABLE" },
        { name: "totalEois", type: "INT64", mode: "NULLABLE" },
        { name: "totalBookings", type: "INT64", mode: "NULLABLE" },
        { name: "totalRevenue", type: "FLOAT64", mode: "NULLABLE" },
        { name: "totalDiscount", type: "FLOAT64", mode: "NULLABLE" },
        { name: "added", type: "TIMESTAMP", mode: "NULLABLE" },
        { name: "lastModified", type: "TIMESTAMP", mode: "NULLABLE" },
      ],
    },
  ];

  for (const tableConfig of tables) {
    try {
      const [table] = await bigquery
        .dataset(DATASET)
        .table(tableConfig.name)
        .get({ autoCreate: true });

      console.log(`✅ Table ${tableConfig.name} exists or created`);

      // Update schema
      await table.setMetadata({
        schema: { fields: tableConfig.schema },
      });
      console.log(`   Schema updated for ${tableConfig.name}`);
    } catch (error: any) {
      console.error(`❌ Error creating ${tableConfig.name}:`, error.message);
    }
  }

  console.log("\n✅ All tables setup complete!");
}

createTables().catch(console.error);
