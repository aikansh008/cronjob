import app from "./app";
import { env } from "./config/env";
import logger from "./utils/logger";

// Initialize Firebase before starting server 
import "./config/firebase";

const PORT = Number(process.env.PORT ?? 8080);

app.listen(PORT, () => {
  logger.info(` Server running on port ${PORT}`);
  logger.info(` Firebase initialized successfully`);
});

// Handle uncaught errors
process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

process.on('uncaughtException', (error) => {
  logger.error('Uncaught Exception:', error);
  process.exit(1);
});
