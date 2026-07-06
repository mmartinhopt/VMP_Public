/**
 * Autoriza pedidos de acordo com os perfis declarados em cada rota.
 */
import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { ROLES_KEY } from "../roles.decorator";
import { JwtPayload } from "../interfaces/jwt-payload.interface";
import { IS_PUBLIC_KEY } from "../public.decorator";

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const requiredRoles = this.reflector.getAllAndOverride<string[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredRoles || requiredRoles.length === 0) {
      throw new ForbiddenException("Route role policy missing");
    }

    const request = context.switchToHttp().getRequest<{ user?: JwtPayload }>();

    if (!request.user) {
      throw new UnauthorizedException("Authentication required");
    }

    return requiredRoles.includes(request.user.role);
  }
}
