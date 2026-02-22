import { Request, Response, NextFunction } from 'express';
import logger from '../utils/logger';

export const errorMiddleware = (err: any, req: Request, res: Response, next: NextFunction) => {
  // Log the error using our custom logger (which sends emails for errors)
  logger.error(err?.message || 'Internal Server Error', { 
    stack: err?.stack,
    method: req.method,
    url: req.originalUrl,
    ip: req.ip,
  });

  const status = err?.status || 500;
  const message = err?.message || 'Internal Server Error';
  res.status(status).json({ 
    success: false,
    message,
    ...(env.nodeEnv === 'development' && { stack: err?.stack })
  });
};

// Import env for development check
import { env } from '../config/env';
