// Rotas do copiar e colar a estação entre empresas (spec 0148). Os dois nomes caem em "Editar" na matriz de permissões
// (`appRouterPermission`, RNF-1); a empresa é sempre a ativa de quem chama (RNF-3).
import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { stationPackageSchema } from "@/features/orbita-station/lib/station-package";
import { exportStationPackage, importStationPackage } from "@/features/orbita-station/server/station-package";

const requireOrganization = (organizationId: string | null | undefined) => {
  if (!organizationId) throw new ORPCError("FORBIDDEN", { message: "Escolha uma empresa para copiar ou colar a estação." });
  return organizationId;
};

/** "Copiar Órbita": o pacote da estação da empresa ativa. */
export const copyPackage = base
  .use(requiredAuthMiddleware)
  .route({ method: "GET", path: "/orbita-station/package", summary: "Pacote da estação 3D para colar em outra empresa" })
  .handler(async ({ context }) => exportStationPackage(requireOrganization(context.session.activeOrganizationId)));

/** "Colar Órbita": troca a estação da empresa ativa pela do pacote. */
export const pastePackage = base
  .use(requiredAuthMiddleware)
  .route({ method: "POST", path: "/orbita-station/package", summary: "Cola na estação 3D um pacote copiado de outra empresa" })
  .input(z.object({ stationPackage: stationPackageSchema, version: z.number().int().min(0).nullable() }))
  .handler(async ({ input, context }) =>
    importStationPackage(requireOrganization(context.session.activeOrganizationId), context.user.id, input.stationPackage, input.version),
  );
