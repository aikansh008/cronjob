# Vault - Marketing Dashboard & Data Ingestion API

This is the backend API for the Vault marketing dashboard. It provides endpoints for fetching marketing campaign data and revenue metrics. It also includes a scheduled data ingestion service to pull data from Google Ads and Meta Ads.

## Installation

1.  Clone the repository:
    ```bash
    git clone https://github.com/your-username/vault_marketing_dashboard_and_ingestion.git
    ```
2.  Install dependencies:
    ```bash
    npm install
    ```
3.  Set up environment variables by copying `.env.example` to `.env` and filling in the required values.

## Usage

To start the server in development mode (with hot-reloading), run:

```bash
npm run dev
```

To build the project for production, run:

```bash
npm run build
```

To start the server in production mode, run:

```bash
npm start
```

The server will start on the port specified in your `.env` file (default: 8080).

## Scripts

-   `npm run dev`: Starts the server in development mode with `ts-node-dev`.
-   `npm run build`: Compiles the TypeScript code to JavaScript in the `dist` directory.
-   `npm run start`: Starts the server in production mode from the `dist` directory.
-   `npm run test`: Runs the test suite.

## Environment Variables

The following environment variables are required. See `.env.example` for a complete list.

-   `PORT`: The port for the server to listen on.
-   `GCP_PROJECT_ID`: Your Google Cloud project ID.
-   `GCP_KEYFILE_PATH`: The path to your Google Cloud service account keyfile.
-   `FIREBASE_DB_URL`: Your Firebase Realtime Database URL.
-   `GOOGLE_ADS_CLIENT_ID`: Your Google Ads client ID.
-   `GOOGLE_ADS_CLIENT_SECRET`: Your Google Ads client secret.
-   `GOOGLE_ADS_DEVELOPER_TOKEN`: Your Google Ads developer token.
-   `META_APP_ID`: Your Meta App ID.
-   `META_APP_SECRET`: Your Meta App secret.
-   `META_ACCESS_TOKEN`: Your Meta access token.

## API Documentation

The API is documented in the code. The main routes are:

-   `/api/campaigns`: Marketing campaign data.
-   `/api/revenue`: Revenue metrics.
-   `/api/cron`: Manual triggers for data ingestion.

## Project Structure

The project is structured as follows:

```
src/
├── app.ts                  # Express app configuration
├── server.ts               # Server entry point
├── config/                 # Configuration for external services
├── middlewares/            # Express middlewares
├── modules/                # Application modules
│   ├── ingestion/          # Data ingestion module
│   ├── marketing/          # Marketing dashboard module
│   └── revenue/            # Revenue module
└── utils/                  # Utility functions
```
