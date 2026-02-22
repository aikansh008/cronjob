import { bigquery } from "../../../config/bigquery";
import { env } from "../../../config/env";

const DATASET = env.bqDatasetId!;
const LOCATION = env.bqLocation!;

/**
 * Get last synced date for a source + account
 * Returns YYYY-MM-DD string or null
 */
export const getCheckpoint = async (
  source: string,
  accountId: string
): Promise<string | null> => {
  try {
    const query = `
      SELECT lastDate
      FROM \`${DATASET}.ingestion_checkpoint\`
      WHERE source = @source
        AND accountId = @accountId
      LIMIT 1
    `;

    const [rows] = await bigquery.query({
      query,
      params: { source, accountId },
      types: {
        source: "STRING",
        accountId: "STRING",
      },
      location: LOCATION,
    });

    if (!rows.length || !rows[0].lastDate) {
      return null;
    }

    // BigQuery DATE → YYYY-MM-DD
    return rows[0].lastDate.value;
  } catch (error: any) {
    // Table might not exist yet on first run
    if (error.code === 404) {
      return null;
    }
    throw error;
  }
};

/**
 * Update or insert checkpoint (idempotent)
 */
export const updateCheckpoint = async (
  source: string,
  accountId: string,
  date: string
): Promise<void> => {
  const query = `
    MERGE \`${DATASET}.ingestion_checkpoint\` T
    USING (
      SELECT
        @source AS source,
        @accountId AS accountId,
        COALESCE(SAFE_CAST(@date AS DATE), CURRENT_DATE()) AS lastDate
    ) S
    ON T.source = S.source
       AND T.accountId = S.accountId

    WHEN MATCHED THEN
      UPDATE SET
        lastDate = S.lastDate,
        lastModified = CURRENT_TIMESTAMP()

    WHEN NOT MATCHED THEN
      INSERT (
        source,
        accountId,
        lastDate,
        lastModified
      )
      VALUES (
        S.source,
        S.accountId,
        S.lastDate,
        CURRENT_TIMESTAMP()
      )
  `;

  await bigquery.query({
    query,
    params: { source, accountId, date },
    types: {
      source: "STRING",
      accountId: "STRING",
      date: "STRING",
    },
    location: LOCATION,
  });
};

//         S.source,
//         S.accountId,
//         S.lastDate,
//         CURRENT_TIMESTAMP()
//       )
//   `;

//   await bigquery.query({
//     query,
//     params: { source, accountId, date },
//     types: {
//       source: "STRING",
//       accountId: "STRING",
//       date: "STRING",
//     },
//     location: LOCATION,
//   });
// };
