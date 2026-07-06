/**
 * Regista pedidos concluídos e associa-lhes utilizador e entidades relacionadas.
 */
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from "@nestjs/common";
import { Request, Response } from "express";
import { Observable, tap } from "rxjs";
import { EventLogsService } from "./event-logs.service";

type LoggedRequest = Request & {
  eventLogHandled?: boolean;
};

@Injectable()
export class RequestLoggingInterceptor implements NestInterceptor {
  constructor(private readonly eventLogsService: EventLogsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const request = http.getRequest<LoggedRequest>();
    const response = http.getResponse<Response>();
    const startedAt = Date.now();

    return next.handle().pipe(
      tap(() => {
        if (response.statusCode < 400) {
          return;
        }

        request.eventLogHandled = true;
        void this.eventLogsService.logRequest({
          level: response.statusCode >= 400 ? "warn" : "info",
          request,
          message: this.buildMessage(request, response.statusCode, startedAt),
        });
      }),
    );
  }

  private buildMessage(
    request: Request,
    statusCode: number,
    startedAt: number,
  ) {
    return `${request.method} ${request.originalUrl} -> ${statusCode} (${Date.now() - startedAt}ms)`;
  }
}
