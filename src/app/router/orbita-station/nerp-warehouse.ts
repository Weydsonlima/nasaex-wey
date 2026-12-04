import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { getUserPermissionsForApps } from "@/features/permissions/server/app-permission";
import { resolveLayout } from "@/features/orbita-station/layout/station-layout";
import { parseStationSettings } from "@/features/orbita-station/lib/station-settings";
import { areaChangeSchema, type GalpaoV1 } from "@/features/orbita-station/domain/galpao-v1";
import { avatarLookSchema } from "@/features/orbita-station/lib/avatar-look";
import { ContratoIncompativelError } from "@/features/orbita-station/ports/fonte-do-galpao";
import { fonteDoGalpaoDaEmpresa } from "@/features/orbita-station/server/fonte-do-galpao";
import { NerpHttpError } from "@/http/nerp/types";
import prisma from "@/lib/prisma";
import { z } from "zod";

// Sala do galpão do Órbita Station (specs 0134 e 0137): lê o Galpão v1 pela fonte da empresa (hoje, a ponte do NERP
// ligada em Satélites). Só leitura; a chave da empresa só alcança os dados da própria empresa.

type NerpReadFailure = { status: "disconnected" | "error"; message: string };

export function failureOf(error: unknown): NerpReadFailure {
  console.error("[orbita-station] leitura do WMS do NERP falhou", error);
  if (error instanceof NerpHttpError && error.isAuthError()) {
    return { status: "error", message: "O NERP recusou a chave da integração. Reconecte o NERP em Satélites." };
  }
  if (error instanceof ContratoIncompativelError) {
    return { status: "error", message: "A versão do NERP é incompatível com esta versão do Station. Atualize um dos dois." };
  }
  if (error instanceof z.ZodError) return { status: "error", message: "O NERP respondeu num formato que esta versão não entende." };
  return { status: "error", message: "Não deu para falar com o NERP agora." };
}

/** Mensagem da recusa do NERP: o corpo do oRPC vem como `{ json: { message } }`. */
export function nerpRefusalMessage(error: NerpHttpError): string | null {
  try {
    const body = JSON.parse(error.bodySnippet ?? "") as { json?: { message?: unknown }; message?: unknown };
    const message = body.json?.message ?? body.message;
    return typeof message === "string" ? message : null;
  } catch {
    return null;
  }
}

export async function stationPermissions(organizationId: string, userId: string) {
  const permissions = await getUserPermissionsForApps(organizationId, userId, ["orbita-station"]);
  return permissions?.["orbita-station"];
}

/** Galpões do WMS para o editor de salas: só para quem pode editar a estação. */
export const listNerpWarehousesForEditor = base
  .use(requiredAuthMiddleware)
  .route({ method: "GET", path: "/orbita-station/nerp-warehouses", summary: "Galpões do WMS do NERP para a sala NERP" })
  .handler(async ({ context, errors }) => {
    const organizationId = context.session.activeOrganizationId;
    if (!organizationId) throw errors.FORBIDDEN({ message: "Escolha uma empresa." });
    if (!(await stationPermissions(organizationId, context.user.id))?.canEdit) throw errors.FORBIDDEN({ message: "Só quem pode editar a estação monta as salas." });

    const fonte = await fonteDoGalpaoDaEmpresa(organizationId);
    if (!fonte) return { status: "disconnected" as const, message: "Conecte o NERP em Satélites.", warehouses: [] };
    try {
      return { status: "connected" as const, message: null, warehouses: await fonte.listarGalpoes() };
    } catch (error) {
      return { ...failureOf(error), warehouses: [] };
    }
  });

/**
 * Avatar de quem está com tarefa em andamento (spec 0137). O id de usuário é o mesmo no WMS e no Órbita (sync de login),
 * e só entra quem é membro da empresa: um id de fora não revela avatar de ninguém.
 */
async function operatorLooksOf(organizationId: string, snapshot: GalpaoV1) {
  const userIds = [...new Set(snapshot.tasks.inProgress.flatMap((task) => (task.assigneeId ? [task.assigneeId] : [])))];
  if (userIds.length === 0) return {};
  const members = await prisma.member.findMany({
    where: { organizationId, userId: { in: userIds } },
    select: { userId: true, user: { select: { orbitaAvatar: true } } },
  });
  return Object.fromEntries(members.map((member) => [member.userId, avatarLookSchema.safeParse(member.user.orbitaAvatar).data ?? null]));
}

/** Galpão gravado na sala NERP. Confere membro e acesso; `null` quando a sala não existe ou não é NERP. */
export async function warehouseOfRoom(organizationId: string, roomKey: string) {
  const station = await prisma.orbitaStation.findUnique({ where: { organizationId }, select: { templateKey: true, roomNames: true, rooms: true, version: true } });
  if (!station) return null;
  const settings = parseStationSettings(station);
  const room = resolveLayout(settings.templateKey, settings.roomNames, settings.rooms).rooms.find((candidate) => candidate.key === roomKey);
  if (room?.kind !== "nerp") return null;
  return { warehouseId: room.config?.nerpWarehouseId ?? null, dockCount: room.docks?.length ?? 0 };
}

export const roomInputSchema = z.object({ roomKey: z.string().min(1).max(32) });

/**
 * "O galpão mudou?" (spec 0135, RF-2): o navegador pergunta a cada 30 s e só baixa o galpão inteiro quando a versão
 * muda. Só datas e contagens.
 */
export const getNerpWarehouseVersionRoom = base
  .use(requiredAuthMiddleware)
  .route({ method: "POST", path: "/orbita-station/nerp-warehouse-version", summary: "Versão do galpão do WMS do NERP de uma sala" })
  .input(roomInputSchema)
  .handler(async ({ input, context, errors }) => {
    const organizationId = context.session.activeOrganizationId;
    if (!organizationId) throw errors.FORBIDDEN({ message: "Escolha uma empresa." });
    if (!(await stationPermissions(organizationId, context.user.id))?.canView) throw errors.FORBIDDEN({ message: "Sem acesso à estação." });
    const room = await warehouseOfRoom(organizationId, input.roomKey);
    if (!room) throw errors.NOT_FOUND({ message: "Sala NERP não encontrada." });
    if (!room.warehouseId) return { status: "unlinked" as const, version: null };
    const fonte = await fonteDoGalpaoDaEmpresa(organizationId);
    if (!fonte) return { status: "disconnected" as const, version: null };
    try {
      return { status: "connected" as const, version: (await fonte.lerVersao(room.warehouseId)).version };
    } catch (error) {
      return { status: failureOf(error).status, version: null };
    }
  });

/** O galpão de uma sala NERP. O galpão vem da sala gravada, nunca do navegador. */
export const getNerpWarehouseRoom = base
  .use(requiredAuthMiddleware)
  .route({ method: "POST", path: "/orbita-station/nerp-warehouse", summary: "Galpão do WMS do NERP desenhado numa sala" })
  .input(roomInputSchema)
  .handler(async ({ input, context, errors }) => {
    const organizationId = context.session.activeOrganizationId;
    if (!organizationId) throw errors.FORBIDDEN({ message: "Escolha uma empresa." });
    if (!(await stationPermissions(organizationId, context.user.id))?.canView) throw errors.FORBIDDEN({ message: "Sem acesso à estação." });

    const room = await warehouseOfRoom(organizationId, input.roomKey);
    if (!room) throw errors.NOT_FOUND({ message: "Sala NERP não encontrada." });
    const warehouseId = room.warehouseId;
    if (!warehouseId) return { status: "unlinked" as const, message: "Escolha o galpão desta sala no editor da estação.", snapshot: null, nerpWarehouseUrl: null, nerpSalesOrderUrl: null, operatorLooks: {} };

    const fonte = await fonteDoGalpaoDaEmpresa(organizationId);
    if (!fonte) return { status: "disconnected" as const, message: "Conecte o NERP em Satélites para ver o galpão.", snapshot: null, nerpWarehouseUrl: null, nerpSalesOrderUrl: null, operatorLooks: {} };
    try {
      const snapshot = await fonte.lerGalpao(warehouseId);
      return {
        status: "connected" as const,
        message: null,
        snapshot,
        operatorLooks: await operatorLooksOf(organizationId, snapshot),
        nerpWarehouseUrl: fonte.urlDoGalpao(warehouseId),
        nerpSalesOrderUrl: fonte.urlDePedidoNovo,
      };
    } catch (error) {
      return { ...failureOf(error), snapshot: null, nerpWarehouseUrl: null, nerpSalesOrderUrl: null, operatorLooks: {} };
    }
  });

/**
 * Áreas da planta desenhadas no editor do galpão (spec 0138). Só quem edita a estação; o galpão vem da sala gravada.
 * O Station não guarda nada: manda para a ponte, que confere versão e vínculos de cada área e grava.
 */
export const saveNerpWarehouseAreas = base
  .use(requiredAuthMiddleware)
  .route({ method: "POST", path: "/orbita-station/nerp-warehouse-areas", summary: "Grava as áreas da planta do galpão no NERP" })
  .input(roomInputSchema.extend({ changes: z.array(areaChangeSchema).min(1).max(100) }))
  .handler(async ({ input, context, errors }) => {
    const organizationId = context.session.activeOrganizationId;
    if (!organizationId) throw errors.FORBIDDEN({ message: "Escolha uma empresa." });
    if (!(await stationPermissions(organizationId, context.user.id))?.canEdit) throw errors.FORBIDDEN({ message: "Só quem pode editar a estação muda a planta." });
    const room = await warehouseOfRoom(organizationId, input.roomKey);
    if (!room?.warehouseId) throw errors.NOT_FOUND({ message: "Sala NERP sem galpão." });
    const fonte = await fonteDoGalpaoDaEmpresa(organizationId);
    if (!fonte) throw errors.BAD_REQUEST({ message: "Conecte o NERP em Satélites." });
    try {
      return { results: await fonte.salvarAreas(room.warehouseId, { userId: context.user.id, email: context.user.email }, input.changes) };
    } catch (error) {
      // Recusa do NERP (sem permissão, galpão do ERP, quem editou não é da empresa): a mensagem dele vai para a tela.
      if (error instanceof NerpHttpError && error.status >= 400 && error.status < 500) {
        throw errors.FORBIDDEN({ message: nerpRefusalMessage(error) ?? "O NERP recusou a mudança da planta." });
      }
      throw errors.BAD_REQUEST({ message: failureOf(error).message });
    }
  });

/** Áreas do processo que faltam no galpão, com o lugar proposto pelo NERP; o editor mostra e só grava no "Salvar". */
export const proposeNerpMissingAreas = base
  .use(requiredAuthMiddleware)
  .route({ method: "POST", path: "/orbita-station/nerp-warehouse-missing-areas", summary: "Áreas do processo que faltam no galpão do NERP" })
  .input(roomInputSchema)
  .handler(async ({ input, context, errors }) => {
    const organizationId = context.session.activeOrganizationId;
    if (!organizationId) throw errors.FORBIDDEN({ message: "Escolha uma empresa." });
    if (!(await stationPermissions(organizationId, context.user.id))?.canEdit) throw errors.FORBIDDEN({ message: "Só quem pode editar a estação muda a planta." });
    const room = await warehouseOfRoom(organizationId, input.roomKey);
    if (!room?.warehouseId) throw errors.NOT_FOUND({ message: "Sala NERP sem galpão." });
    const fonte = await fonteDoGalpaoDaEmpresa(organizationId);
    if (!fonte) throw errors.BAD_REQUEST({ message: "Conecte o NERP em Satélites." });
    try {
      return { areas: await fonte.proporAreasQueFaltam(room.warehouseId, { userId: context.user.id, email: context.user.email }) };
    } catch (error) {
      if (error instanceof NerpHttpError && error.status >= 400 && error.status < 500) {
        throw errors.FORBIDDEN({ message: nerpRefusalMessage(error) ?? "O NERP recusou o pedido." });
      }
      throw errors.BAD_REQUEST({ message: failureOf(error).message });
    }
  });
