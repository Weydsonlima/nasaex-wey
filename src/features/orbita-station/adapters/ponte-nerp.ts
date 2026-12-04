// Adapter da fonte do galpão pela ponte do NERP (spec 0137): chave da empresa (Satélites) e as rotas `wms.*` do NERP,
// que entregam o Galpão v1 venha o dado do WMS do NERP ou do ERP do cliente.
import "server-only";
import { callNerpProcedure } from "@/http/nerp/_call";
import type { NerpOrgConfig } from "@/http/nerp/types";
import { z } from "zod";
import { areaChangeResultsSchema, editableAreaSchema, GALPAO_CONTRACT_VERSION, galpaoV1Schema, galpaoVersaoSchema, listaDeGalpoesSchema, quadroDeDocasSchema } from "../domain/galpao-v1";
import { ContratoIncompativelError, type FonteDoGalpao } from "../ports/fonte-do-galpao";

/** Galpão grande (milhares de endereços) leva mais que os 10 s padrão para o NERP montar. */
const WAREHOUSE_READ_TIMEOUT_MS = 30_000;

export function ponteNerp(config: NerpOrgConfig, nerpBaseUrl: string | null): FonteDoGalpao {
  const base = nerpBaseUrl?.replace(/\/$/, "") ?? null;
  return {
    urlDoGalpao: (galpaoId) => (base ? `${base}/wms/${galpaoId}` : null),
    urlDePedidoNovo: base ? `${base}/forca-de-vendas/pedidos/novo` : null,
    async listarGalpoes() {
      return listaDeGalpoesSchema.parse(await callNerpProcedure<unknown>(config, "wms.listWarehouses", {})).warehouses;
    },
    async lerGalpao(galpaoId) {
      const raw = await callNerpProcedure<unknown>(config, "wms.getWarehouse", { id: galpaoId }, { timeoutMs: WAREHOUSE_READ_TIMEOUT_MS });
      const version = (raw as { contractVersion?: unknown } | null)?.contractVersion;
      if (version !== GALPAO_CONTRACT_VERSION) throw new ContratoIncompativelError(version);
      return galpaoV1Schema.parse(raw);
    },
    async lerVersao(galpaoId) {
      return galpaoVersaoSchema.parse(await callNerpProcedure<unknown>(config, "wms.getWarehouseVersion", { id: galpaoId }));
    },
    async salvarAreas(galpaoId, actor, changes) {
      const raw = await callNerpProcedure<unknown>(config, "wms.saveAreas", { floorPlanId: galpaoId, actorUserId: actor.userId, actorEmail: actor.email, changes });
      return areaChangeResultsSchema.parse(raw).results;
    },
    async proporAreasQueFaltam(galpaoId, actor) {
      const raw = await callNerpProcedure<unknown>(config, "wms.createMissingAreas", { floorPlanId: galpaoId, actorUserId: actor.userId, actorEmail: actor.email, preview: true });
      return z.object({ proposed: z.array(editableAreaSchema) }).parse(raw).proposed;
    },
    async lerDocas(galpaoId) {
      return quadroDeDocasSchema.parse(await callNerpProcedure<unknown>(config, "wms.dockBoard", { floorPlanId: galpaoId }));
    },
    async encostarNaDoca(galpaoId, actor, input) {
      await callNerpProcedure<unknown>(config, "wms.dockVehicle", { floorPlanId: galpaoId, actorUserId: actor.userId, actorEmail: actor.email, ...input });
    },
    async liberarDoca(galpaoId, actor, loadId) {
      await callNerpProcedure<unknown>(config, "wms.releaseDock", { floorPlanId: galpaoId, actorUserId: actor.userId, actorEmail: actor.email, loadId });
    },
  };
}
