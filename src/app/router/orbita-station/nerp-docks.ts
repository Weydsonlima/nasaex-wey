import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { encostarNaDocaSchema } from "@/features/orbita-station/domain/galpao-v1";
import { fonteDoGalpaoDaEmpresa } from "@/features/orbita-station/server/fonte-do-galpao";
import { NerpHttpError } from "@/http/nerp/types";
import { z } from "zod";
import { failureOf, nerpRefusalMessage, roomInputSchema, stationPermissions, warehouseOfRoom } from "./nerp-warehouse";

// Pátio das docas da sala do galpão (spec 0140): quem tem acesso à estação encosta e libera veículo. Quem guarda é o
// NERP (a ponte da empresa); a sala e o galpão vêm do que está gravado na estação, nunca do navegador.

async function dockContext(organizationId: string | null | undefined, userId: string, roomKey: string) {
  if (!organizationId) return { error: "Escolha uma empresa." } as const;
  if (!(await stationPermissions(organizationId, userId))?.canView) return { error: "Sem acesso à estação." } as const;
  const room = await warehouseOfRoom(organizationId, roomKey);
  if (!room?.warehouseId) return { error: "Sala NERP sem galpão." } as const;
  const fonte = await fonteDoGalpaoDaEmpresa(organizationId);
  if (!fonte) return { error: "Conecte o NERP em Satélites." } as const;
  return { fonte, warehouseId: room.warehouseId, dockCount: room.dockCount } as const;
}

/** Recusa do NERP (doca ocupada, veículo em outra doca) vai para a tela com a mensagem dele. */
function refusalOf(error: unknown, fallback: string) {
  if (error instanceof NerpHttpError && error.status >= 400 && error.status < 500) return nerpRefusalMessage(error) ?? fallback;
  return failureOf(error).message;
}

export const getNerpDockBoard = base
  .use(requiredAuthMiddleware)
  .route({ method: "POST", path: "/orbita-station/nerp-docks", summary: "Docas da sala do galpão com o veículo de cada uma" })
  .input(roomInputSchema)
  .handler(async ({ input, context, errors }) => {
    const dock = await dockContext(context.session.activeOrganizationId, context.user.id, input.roomKey);
    if ("error" in dock) throw errors.FORBIDDEN({ message: dock.error });
    try {
      const board = await dock.fonte.lerDocas(dock.warehouseId);
      return { dockCount: dock.dockCount, ...board };
    } catch (error) {
      throw errors.BAD_REQUEST({ message: refusalOf(error, "Não deu para ler as docas no NERP.") });
    }
  });

export const dockNerpVehicle = base
  .use(requiredAuthMiddleware)
  .route({ method: "POST", path: "/orbita-station/nerp-docks/dock", summary: "Encosta um veículo na doca" })
  .input(roomInputSchema.merge(encostarNaDocaSchema))
  .handler(async ({ input, context, errors }) => {
    const dock = await dockContext(context.session.activeOrganizationId, context.user.id, input.roomKey);
    if ("error" in dock) throw errors.FORBIDDEN({ message: dock.error });
    if (input.dockNumber > dock.dockCount) throw errors.BAD_REQUEST({ message: "A sala não tem essa doca." });
    const { roomKey: _roomKey, ...encostar } = input;
    try {
      await dock.fonte.encostarNaDoca(dock.warehouseId, { userId: context.user.id, email: context.user.email }, encostar);
      return { ok: true };
    } catch (error) {
      throw errors.BAD_REQUEST({ message: refusalOf(error, "O NERP recusou encostar o veículo.") });
    }
  });

export const releaseNerpDock = base
  .use(requiredAuthMiddleware)
  .route({ method: "POST", path: "/orbita-station/nerp-docks/release", summary: "Libera a doca" })
  .input(roomInputSchema.extend({ loadId: z.string().min(1) }))
  .handler(async ({ input, context, errors }) => {
    const dock = await dockContext(context.session.activeOrganizationId, context.user.id, input.roomKey);
    if ("error" in dock) throw errors.FORBIDDEN({ message: dock.error });
    try {
      await dock.fonte.liberarDoca(dock.warehouseId, { userId: context.user.id, email: context.user.email }, input.loadId);
      return { ok: true };
    } catch (error) {
      throw errors.BAD_REQUEST({ message: refusalOf(error, "O NERP recusou liberar a doca.") });
    }
  });
