import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';

export interface AppError extends Error {
  statusCode?: number;
  userMessage?: string;
}

export function errorMiddleware(
  err: AppError,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  console.error('[Error]', err.message);

  if (err instanceof ZodError) {
    res.status(400).json({
      error: formatZodError(err),
    });
    return;
  }

  const status = err.statusCode || 500;
  const message =
    err.userMessage ||
    mapTechnicalError(err.message) ||
    'Something went wrong. Please try again.';

  res.status(status).json({ error: message });
}

function formatZodError(err: ZodError): string {
  const first = err.errors[0];
  if (!first) return 'Please check your input.';
  const field = first.path.join('.');
  const msg = first.message;
  if (field) return `${capitalize(field)}: ${msg}`;
  return msg;
}

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function mapTechnicalError(msg: string): string | null {
  if (msg.toLowerCase().includes('insufficient stock')) return msg;
  if (msg.toLowerCase().includes('product not found')) return 'Product not found. Please refresh and try again.';
  if (msg.toLowerCase().includes('foreign key')) return 'Unable to complete. Please check the product and supplier.';
  if (msg.toLowerCase().includes('unique constraint')) return 'This entry already exists.';
  if (msg.toLowerCase().includes('not null constraint')) return 'Please fill in all required fields.';
  return null;
}

export function createError(message: string, statusCode = 400, userMessage?: string): AppError {
  const err: AppError = new Error(message);
  err.statusCode = statusCode;
  err.userMessage = userMessage || message;
  return err;
}
