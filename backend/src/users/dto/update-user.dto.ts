/**
 * Contrato parcial para edição de utilizadores e do próprio perfil.
 */
import {
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from "class-validator";
import { UserRole, UserStatus } from "../user.entity";

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(50)
  @Matches(/^\p{L}+(?: \p{L}+)*$/u, {
    message: "Nome deve conter apenas letras e espaços entre palavras",
  })
  name?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  @MinLength(8)
  password?: string;

  @IsOptional()
  @IsString()
  @MinLength(8)
  currentPassword?: string;

  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  @Matches(/^(?=(?:\D*\d){7,15}\D*$)\+?[0-9().\s-]+$/, {
    message: "Telefone deve ser um número internacional válido",
  })
  phone?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  description?: string | null;
}
