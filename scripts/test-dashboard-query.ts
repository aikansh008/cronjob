import { bigquery } from "../src/config/bigquery";
import { env } from "../src/config/env";

const DATASET = env.bqDatasetId!;

async function testDashboardQuery() {
  console.log("🔍 Testing Dashboard Query...\n");
  console.log(`Dataset: ${DATASET}`);
  console.log(`Location: ${env.bqLocation}\n`);

  // Check if tables exist
  const tables = ["campaign_master", "campaign_daily_metrics", "proforma_raised"];
  
  for (const tableName of tables) {
    try {
      const dataset = bigquery.dataset(DATASET);
      const table = dataset.table(tableName);
      const [exists] = await table.exists();
      
      if (exists) {
        console.log(`✅ Table exists: ${tableName}`);
        
        // Get row count
        const countQuery = `SELECT COUNT(*) as count FROM \`${DATASET}.${tableName}\``;
        const [countResult] = await bigquery.query({
          query: countQuery,
          location: env.bqLocation,
        });
        console.log(`   Rows: ${countResult[0].count}\n`);
      } else {
        console.log(`❌ Table NOT found: ${tableName}\n`);
      }
    } catch (error: any) {
      console.error(`❌ Error checking table ${tableName}:`, error.message);
    }
  }

  // Test the dashboard query
  console.log("\n📊 Running Dashboard Query...\n");

  const query = `
    WITH daily_aggregates AS (
      SELECT 
        d.campaignId,
        SUM(d.totalCost) AS totalCost,
        SUM(d.totalLeads) AS totalLeads,
        SUM(d.totalImpressions) AS totalImpressions,
        SUM(d.totalClicks) AS totalClicks
      FROM \`${DATASET}.campaign_daily_metrics\` d
      GROUP BY d.campaignId
    ),
    proforma_totals AS (
      SELECT 
        campaign_id,
        SUM(total_proforma_raised) AS totalProformaRaised,
        SUM(total_customers) AS totalConversions
      FROM \`${DATASET}.proforma_raised\`
      GROUP BY campaign_id
    )
    SELECT 
      m.campaignId,
      m.campaignName,
      m.source,
      m.medium,
      m.status,
      m.startDate,
      m.endDate,
      m.activeDuration,
      COALESCE(da.totalCost, 0) AS totalCost,
      COALESCE(da.totalLeads, 0) AS totalLeads,
      COALESCE(da.totalImpressions, 0) AS totalImpressions,
      COALESCE(da.totalClicks, 0) AS totalClicks,
      SAFE_DIVIDE(da.totalCost, NULLIF(da.totalLeads, 0)) AS costPerLead,
      COALESCE(pt.totalProformaRaised, 0) AS proformaRaised,
      COALESCE(pt.totalConversions, 0) AS totalConversions
    FROM \`${DATASET}.campaign_master\` m
    LEFT JOIN daily_aggregates da
      ON m.campaignId = da.campaignId
    LEFT JOIN proforma_totals pt
      ON m.campaignId = pt.campaign_id
    ORDER BY da.totalCost DESC
    LIMIT 10
  `;

  try {
    const [rows] = await bigquery.query({
      query,
      location: env.bqLocation,
    });

    console.log(`✅ Query successful! Found ${rows.length} campaigns\n`);

    if (rows.length > 0) {
      console.log("📈 Top 5 Campaigns by Cost:\n");
      rows.slice(0, 5).forEach((row: any, index: number) => {
        console.log(`${index + 1}. ${row.campaignName || row.campaignId}`);
        console.log(`   Source: ${row.source}`);
        console.log(`   Status: ${row.status}`);
        console.log(`   Total Cost: ₹${Number(row.totalCost || 0).toFixed(2)}`);
        console.log(`   Total Leads: ${row.totalLeads || 0}`);
        console.log(`   CPL: ₹${row.costPerLead ? Number(row.costPerLead).toFixed(2) : 'N/A'}`);
        console.log(`   Proforma Raised: ₹${Number(row.proformaRaised || 0).toFixed(2)}`);
        console.log("");
      });

      // Calculate summary
      const summary = rows.reduce(
        (acc: any, row: any) => {
          acc.totalCost += Number(row.totalCost || 0);
          acc.totalLeads += Number(row.totalLeads || 0);
          acc.proformaRaised += Number(row.proformaRaised || 0);
          return acc;
        },
        { totalCost: 0, totalLeads: 0, proformaRaised: 0 }
      );

      console.log("📊 Overall Summary (Top 10):");
      console.log(`   Total Cost: ₹${summary.totalCost.toFixed(2)}`);
      console.log(`   Total Leads: ${summary.totalLeads}`);
      console.log(`   Average CPL: ₹${summary.totalLeads > 0 ? (summary.totalCost / summary.totalLeads).toFixed(2) : 'N/A'}`);
      console.log(`   Total Proforma Raised: ₹${summary.proformaRaised.toFixed(2)}`);

      // Service breakdown
      const serviceBreakdown: Record<string, any> = {};
      rows.forEach((row: any) => {
        const source = (row.source || "unknown").toLowerCase();
        if (!serviceBreakdown[source]) {
          serviceBreakdown[source] = {
            campaigns: 0,
            totalCost: 0,
            totalLeads: 0,
            proformaRaised: 0,
          };
        }
        serviceBreakdown[source].campaigns++;
        serviceBreakdown[source].totalCost += Number(row.totalCost || 0);
        serviceBreakdown[source].totalLeads += Number(row.totalLeads || 0);
        serviceBreakdown[source].proformaRaised += Number(row.proformaRaised || 0);
      });

      console.log("\n🎯 Service Breakdown:");
      Object.entries(serviceBreakdown).forEach(([service, data]: [string, any]) => {
        console.log(`\n   ${service.toUpperCase()}:`);
        console.log(`   - Campaigns: ${data.campaigns}`);
        console.log(`   - Total Cost: ₹${data.totalCost.toFixed(2)}`);
        console.log(`   - Total Leads: ${data.totalLeads}`);
        console.log(`   - CPL: ₹${data.totalLeads > 0 ? (data.totalCost / data.totalLeads).toFixed(2) : 'N/A'}`);
        console.log(`   - Proforma Raised: ₹${data.proformaRaised.toFixed(2)}`);
      });
    }
  } catch (error: any) {
    console.error("❌ Query failed:", error.message);
    if (error.errors) {
      console.error("Details:", JSON.stringify(error.errors, null, 2));
    }
  }
}

// Run the test
testDashboardQuery()
  .then(() => {
    console.log("\n✅ Test completed!");
    process.exit(0);
  })
  .catch((error) => {
    console.error("\n❌ Test failed:", error);
    process.exit(1);
  });
