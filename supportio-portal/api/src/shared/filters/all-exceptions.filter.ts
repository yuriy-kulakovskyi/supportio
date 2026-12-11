import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Response } from 'express';
import {
  ConflictError,
  DomainError,
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
} from '@shared/errors/domain.error';
import { UpstreamUnavailableError } from '@shared/errors/upstream.error';
import { isClientHttpError } from '@shared/helpers/client-http-error.helper';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    // Domain rule violations are caused by the request, so they surface as 4xx.
    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : isClientHttpError(exception)
          ? exception.status
          : exception instanceof UnauthenticatedError
            ? HttpStatus.UNAUTHORIZED
            : exception instanceof ForbiddenError
              ? HttpStatus.FORBIDDEN
              : exception instanceof NotFoundError
                ? HttpStatus.NOT_FOUND
                : exception instanceof ConflictError
                  ? HttpStatus.CONFLICT
                  : exception instanceof DomainError
                    ? HttpStatus.BAD_REQUEST
                    : exception instanceof UpstreamUnavailableError
                      ? HttpStatus.BAD_GATEWAY
                      : HttpStatus.INTERNAL_SERVER_ERROR;

    const message =
      exception instanceof HttpException
        ? exception.getResponse()
        : exception instanceof DomainError ||
            exception instanceof UpstreamUnavailableError ||
            isClientHttpError(exception)
          ? exception.message
          : 'Internal server error';

    let detail: string;

    if (typeof message === 'string') {
      detail = message;
    } else if (typeof message === 'object' && message !== null) {
      detail =
        (message as { message?: string }).message || 'Internal server error';
    } else {
      detail = 'Internal server error';
    }

    response.status(status).json({
      success: false,
      statusCode: status,
      timestamp: new Date().toISOString(),
      detail,
      title: HttpStatus[status],
    });
  }
}
