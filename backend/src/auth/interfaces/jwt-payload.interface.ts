/**
 * Informação mínima transportada pelo token e usada nas decisões de autorização.
 */
export interface JwtPayload {
  sub: number;
  email: string;
  role: string;
}
