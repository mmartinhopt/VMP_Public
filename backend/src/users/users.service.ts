/**
 * Gere utilizadores, credenciais e autorizações de edição.
 * Garante que apenas administradores alteram funções e estados de conta.
 */
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import * as argon2 from "argon2";
import { JwtPayload } from "../auth/interfaces/jwt-payload.interface";
import { CreateUserDto } from "./dto/create-user.dto";
import { UpdateUserDto } from "./dto/update-user.dto";
import { User, UserRole } from "./user.entity";
import { In } from "typeorm";
import { EventLogsService } from "../event-logs/event-logs.service";

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    private readonly eventLogsService: EventLogsService,
  ) {}

  async create(createUserDto: CreateUserDto, actor?: JwtPayload) {
    const email = createUserDto.email.trim().toLowerCase();
    const existingUser = await this.usersRepository.findOne({
      where: { email },
    });

    if (existingUser) {
      throw new ConflictException("Ja existe um utilizador com esse email");
    }

    const passwordHash = await argon2.hash(createUserDto.password, {
      type: argon2.argon2id,
    });

    const user = this.usersRepository.create({
      name: createUserDto.name.trim(),
      email,
      passwordHash,
      role: createUserDto.role,
      status: createUserDto.status,
      phone: createUserDto.phone?.trim() || null,
      description: createUserDto.description?.trim() || null,
    });

    const savedUser = await this.usersRepository.save(user);
    await this.eventLogsService.logAudit({
      source: "users",
      userId: actor?.sub ?? savedUser.id,
      message: actor
        ? `Utilizador ${actor.sub} criou utilizador ${savedUser.id} (${savedUser.email}) com role ${savedUser.role}`
        : `Utilizador ${savedUser.id} (${savedUser.email}) foi criado`,
    });

    return savedUser;
  }

  findAll(roles?: UserRole[]) {
    if (!roles || roles.length === 0) {
      return this.usersRepository.find({ order: { id: "ASC" } });
    }

    return this.usersRepository.find({
      where: { role: In(roles) },
      order: { id: "ASC" },
    });
  }

  findAllForActor(actor: JwtPayload, roles?: UserRole[]) {
    if (actor.role === UserRole.ADMIN) {
      return this.findAll(roles);
    }

    if (actor.role === UserRole.USER) {
      return this.usersRepository.find({
        where: { id: actor.sub },
        order: { id: "ASC" },
      });
    }

    return this.findAll(roles);
  }

  findByEmailWithPassword(email: string) {
    return this.usersRepository.findOne({ where: { email } });
  }

  async findOne(id: number) {
    const user = await this.usersRepository.findOne({ where: { id } });

    if (!user) {
      throw new NotFoundException("Utilizador nao encontrado");
    }

    return user;
  }

  async findOneForActor(id: number, actor: JwtPayload) {
    if (actor.role === UserRole.ADMIN || actor.sub === id) {
      return this.findOne(id);
    }

    if (actor.role === UserRole.MANAGER) return this.findOne(id);

    throw new ForbiddenException("Sem permissao para consultar este utilizador");
  }

  async update(id: number, updateUserDto: UpdateUserDto, actor: JwtPayload) {
    // Um utilizador comum só pode alterar os próprios dados e nunca elevar privilégios.
    const user = await this.findOne(id);
    const actorRole = actor.role as UserRole;

    if (actorRole !== UserRole.ADMIN && actor.sub !== id) {
      throw new ForbiddenException("Sem permissao para alterar este utilizador");
    }

    if (updateUserDto.role !== undefined || updateUserDto.status !== undefined) {
      const isAdmin = actorRole === UserRole.ADMIN;

      if (!isAdmin) {
        throw new ForbiddenException(
          "Apenas administradores podem alterar roles ou estado",
        );
      }
    }

    if (updateUserDto.role !== undefined) {
      if (actor.sub === id) {
        throw new ForbiddenException("Nao podes alterar a tua propria role");
      }
    }

    if (updateUserDto.status !== undefined) {
      if (actor.sub === id) {
        throw new ForbiddenException("Nao podes alterar o teu proprio estado");
      }
    }

    if (updateUserDto.email) {
      updateUserDto.email = updateUserDto.email.trim().toLowerCase();
      const existingUser = await this.usersRepository.findOne({
        where: { email: updateUserDto.email },
      });

      if (existingUser && existingUser.id !== id) {
        throw new ConflictException("Ja existe um utilizador com esse email");
      }
    }

    if (updateUserDto.password) {
      // Quem não é administrador confirma a password atual antes de a alterar.
      if (actorRole !== UserRole.ADMIN) {
        if (!updateUserDto.currentPassword) {
          throw new ForbiddenException(
            "E necessario fornecer a password atual para alterar a password",
          );
        }

        const matches = await argon2.verify(
          user.passwordHash,
          updateUserDto.currentPassword,
        );

        if (!matches) {
          throw new ForbiddenException("Password atual incorreta");
        }
      }

      user.passwordHash = await argon2.hash(updateUserDto.password, {
        type: argon2.argon2id,
      });
    }

    if (updateUserDto.name !== undefined) {
      user.name = updateUserDto.name.trim();
    }

    if (updateUserDto.email !== undefined) {
      user.email = updateUserDto.email;
    }

    if (updateUserDto.role !== undefined) {
      user.role = updateUserDto.role;
    }

    if (updateUserDto.status !== undefined) {
      user.status = updateUserDto.status;
    }

    if (updateUserDto.phone !== undefined) {
      user.phone = updateUserDto.phone?.trim() || null;
    }

    if (updateUserDto.description !== undefined) {
      user.description = updateUserDto.description?.trim() || null;
    }

    const savedUser = await this.usersRepository.save(user);
    await this.eventLogsService.logAudit({
      source: "users",
      userId: actor.sub,
      message: `Utilizador ${actor.sub} atualizou utilizador ${savedUser.id} (${savedUser.email})`,
    });

    return savedUser;
  }

  async registerLogin(id: number) {
    await this.usersRepository.update(id, { lastLoginAt: new Date() });
  }

  async remove(id: number, actor?: JwtPayload) {
    const user = await this.findOne(id);
    await this.eventLogsService.logAudit({
      source: "users",
      userId: actor?.sub ?? null,
      message: actor
        ? `Utilizador ${actor.sub} removeu utilizador ${id} (${user.email})`
        : `Utilizador ${id} (${user.email}) foi removido`,
    });

    await this.usersRepository.remove(user);

    return { deleted: true, message: "Utilizador removido" };
  }
}
