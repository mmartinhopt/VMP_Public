/**
 * Serviço base usado pelos endpoints gerais de estado da aplicação.
 */
import { Injectable } from "@nestjs/common";

@Injectable()
export class AppService {
  getHello(): string {
    return "Hello World!";
  }
}
