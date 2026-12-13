import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Response } from 'express';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = 'Internal server error';
    let error = 'Internal Server Error';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();

      error = this.getDefaultErrorForStatus(status, exception.name);

      if (typeof res === 'string') {
        message = res;
      } else if (typeof res === 'object' && res !== null) {
        const obj = res as Record<string, any>;
        message = obj.message || message;
        if (obj.error) {
          error = obj.error;
        }
      }
    } else if (exception instanceof Error) {
      this.logger.error(`Unhandled Exception: ${exception.message}`, exception.stack);
      if (process.env.NODE_ENV !== 'production') {
        message = exception.message;
      }
    }

    // Sanitize any accidental sensitive leaks in message
    if (typeof message === 'string') {
      message = this.sanitizeMessage(message);
    } else if (Array.isArray(message)) {
      message = message.map((m) => (typeof m === 'string' ? this.sanitizeMessage(m) : m));
    }

    response.status(status).json({
      statusCode: status,
      message,
      error,
      timestamp: new Date().toISOString(),
    });
  }

  private getDefaultErrorForStatus(status: number, exceptionName?: string): string {
    const statusMap: Record<number, string> = {
      400: 'Bad Request',
      401: 'Unauthorized',
      403: 'Forbidden',
      404: 'Not Found',
      405: 'Method Not Allowed',
      409: 'Conflict',
      422: 'Unprocessable Entity',
      500: 'Internal Server Error',
      502: 'Bad Gateway',
      503: 'Service Unavailable',
    };

    if (statusMap[status]) {
      return statusMap[status];
    }

    if (exceptionName) {
      return exceptionName.replace(/Exception$/, '').replace(/([a-z])([A-Z])/g, '$1 $2');
    }

    return 'Error';
  }

  private sanitizeMessage(msg: string): string {
    return msg
      .replace(/postgres:\/\/[^@]+@/gi, 'postgres://***:***@')
      .replace(/password_hash/gi, 'password')
      .replace(/secret=[\w-]+/gi, 'secret=***');
  }
}
