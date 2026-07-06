/**
 * Valida tokens JWT e confirma que a sessão associada continua ativa.
 */
import { Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";
import { SessionsService } from "../sessions/sessions.service";
import { JwtPayload } from "./interfaces/jwt-payload.interface";

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly sessionsService: SessionsService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>(
        "JWT_SECRET",
        "dev_jwt_secret_change_me",
      ),
      passReqToCallback: true,
    });
  }

  async validate(req: any, payload: JwtPayload): Promise<JwtPayload> {
    const token = ExtractJwt.fromAuthHeaderAsBearerToken()(req);

    if (!token) {
      throw new UnauthorizedException("No token provided");
    }

    // Um JWT válido só é aceite enquanto a sessão persistida continuar ativa.
    const isValidSession = await this.sessionsService.validateSession(
      payload.sub,
      token,
    );

    if (!isValidSession) {
      throw new UnauthorizedException("Session is no longer active");
    }

    return payload;
  }
}
