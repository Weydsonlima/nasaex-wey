// Único lugar que escolhe a fonte do galpão da empresa (spec 0137). Hoje só existe a ponte do NERP, ligada em Satélites;
// `null` quando a empresa não tem ponte ligada.
import "server-only";
import { getNerpConfig } from "@/app/router/nerp/_helpers";
import { ponteNerp } from "../adapters/ponte-nerp";
import type { FonteDoGalpao } from "../ports/fonte-do-galpao";

export async function fonteDoGalpaoDaEmpresa(organizationId: string): Promise<FonteDoGalpao | null> {
  try {
    const { config } = await getNerpConfig(organizationId);
    return ponteNerp(config, config.baseUrl ?? process.env.NERP_BASE_URL ?? null);
  } catch {
    return null;
  }
}
