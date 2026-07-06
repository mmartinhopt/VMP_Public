/**
 * Vocabulário comum dos perfis de acesso apresentado na interface.
 * Mantém nomes e descrições consistentes em formulários, menus e detalhes.
 */
export type Role = "admin" | "manager" | "user";

export const roleNames: Record<Role, string> = {
  admin: "Administrador",
  manager: "Gestor de rede",
  user: "Utilizador",
};

export const roleDescriptions: Record<Role, string> = {
  admin: "Acesso completo ao painel: gerir servidores, redes, grupos, utilizadores e alertas.",
  manager: "Gestão operacional das redes atribuídas: grupos, utilizadores dos grupos e peers.",
  user: "Visão de leitura com dados limitados e sem permissões de alteração.",
};

export const roleOptions: Role[] = ["user", "manager", "admin"];
