/**
 * Validações de identidade reutilizadas na gestão de utilizadores e no perfil pessoal.
 * As regras acompanham as restrições do backend e devolvem mensagens em português.
 */
export type UserIdentityFields = {
  name: string;
  email: string;
  phone: string;
  description: string;
};

export function validateUserName(value: string) {
  if (!value.trim()) return "O nome é obrigatório.";
  if (value.length < 2 || value.length > 50) {
    return "O nome deve ter entre 2 e 50 caracteres.";
  }
  if (!/^\p{L}+(?: \p{L}+)*$/u.test(value)) {
    return "Use apenas letras e espaços simples entre palavras.";
  }
  return null;
}

export function validateUserEmail(value: string) {
  if (!value.trim()) return "O email é obrigatório.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim())) {
    return "Introduza um endereço de email válido.";
  }
  return null;
}

export function validateUserPhone(value: string) {
  if (!value.trim()) return null;
  if (value.length > 30) return "O telefone pode ter no máximo 30 caracteres.";
  if (!/^\+?[0-9().\s-]+$/.test(value)) {
    return "O telefone contém caracteres não permitidos.";
  }

  const digits = value.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) {
    return "Introduza um telefone válido com 7 a 15 dígitos e indicativo internacional quando necessário.";
  }
  return null;
}

export function validateUserDescription(value: string) {
  return value.length > 100
    ? "A descrição pode ter no máximo 100 caracteres."
    : null;
}

export function validateUserIdentity(fields: UserIdentityFields) {
  return (
    validateUserName(fields.name) ||
    validateUserEmail(fields.email) ||
    validateUserPhone(fields.phone) ||
    validateUserDescription(fields.description)
  );
}
