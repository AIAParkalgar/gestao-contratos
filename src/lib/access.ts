import type { Prisma } from "@prisma/client";
import type { CurrentUser } from "./auth";

/**
 * Regras de acesso de leitura:
 * - Admin: vê tudo.
 * - Público: todos.
 * - Restrito: quem pertence à equipa do contrato (e quem o criou).
 * - Confidencial: apenas quem criou (e admins).
 * - O responsável interno vê sempre os contratos de que é responsável.
 */
export function contractAccessWhere(user: CurrentUser): Prisma.ContractWhereInput {
  if (user.role === "ADMIN") return {};
  return {
    OR: [
      { visibility: "PUBLICO" },
      { creatorId: user.id },
      { responsibleId: user.id },
      { visibility: "RESTRITO", teamId: { in: user.teamIds } },
    ],
  };
}

/** Editar: quem criou, o responsável interno e os admins. */
export function canEditContract(
  user: CurrentUser,
  contract: { creatorId: string; responsibleId: string | null },
): boolean {
  return user.role === "ADMIN" || contract.creatorId === user.id || contract.responsibleId === user.id;
}

/** Apagar: apenas quem criou e os admins. */
export function canDeleteContract(user: CurrentUser, contract: { creatorId: string }): boolean {
  return user.role === "ADMIN" || contract.creatorId === user.id;
}
