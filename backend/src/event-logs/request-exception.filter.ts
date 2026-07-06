/**
 * Regista exceções de pedidos sem substituir a resposta HTTP produzida pelo NestJS.
 */
import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from "@nestjs/common";
import { Request, Response } from "express";
import { EventLogsService } from "./event-logs.service";

type LoggedRequest = Request & {
  eventLogHandled?: boolean;
};

@Catch()
export class RequestExceptionFilter implements ExceptionFilter {
  constructor(private readonly eventLogsService: EventLogsService) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const request = http.getRequest<LoggedRequest>();
    const response = http.getResponse<Response>();
    const statusCode =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    if (!request.eventLogHandled && statusCode >= 500) {
      request.eventLogHandled = true;
      void this.eventLogsService.logRequest({
        level: statusCode >= 500 ? "error" : "warn",
        request,
        message: this.buildMessage(request, statusCode, exception),
      });
    }

    response.status(statusCode).json({
      statusCode,
      message: this.getResponseMessage(exception),
      error: this.getErrorName(exception, statusCode),
    });
  }

  private buildMessage(
    request: Request,
    statusCode: number,
    exception: unknown,
  ) {
    return `${request.method} ${request.originalUrl} -> ${statusCode}: ${this.getLogMessage(exception)}`;
  }

  private getResponseMessage(exception: unknown) {
    if (exception instanceof HttpException) {
      const response = exception.getResponse();

      if (typeof response === "string") return response;

      if (typeof response === "object" && response !== null) {
        const message = (response as { message?: unknown }).message;

        if (Array.isArray(message)) return message.join("; ");
        if (message) return String(message);
      }
    }

    return "Erro interno";
  }

  private getLogMessage(exception: unknown) {
    if (exception instanceof HttpException) {
      return this.getResponseMessage(exception);
    }

    return exception instanceof Error ? exception.message : "Erro interno";
  }

  private getErrorName(exception: unknown, statusCode: number) {
    if (exception instanceof HttpException) {
      const response = exception.getResponse();

      if (typeof response === "object" && response !== null) {
        const error = (response as { error?: unknown }).error;
        if (error) return String(error);
      }
    }

    return statusCode >= 500 ? "Internal Server Error" : "Request Error";
  }
}
