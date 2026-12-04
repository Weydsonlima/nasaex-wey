import { NextResponse } from "next/server";
import { verifyNerpRequest } from "@/features/nerp-catalog/lib/verify-nerp-request";
import { wmsStepPayloadSchema } from "@/features/orbita-station/lib/warehouse-points";
import { awardWarehouseStep } from "@/features/orbita-station/server/award-warehouse-step";

// Etapa do galpão concluída no NERP (spec 0143): pontos para quem fez. Assinado com o par apiKey/secret da integração
// NERP da empresa. Idempotente pela etapa e o id dela.
export async function POST(request: Request) {
  const verification = await verifyNerpRequest(request);
  if (!verification.ok) {
    return NextResponse.json({ error: verification.reason }, { status: 401 });
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(verification.value.rawBody);
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  const payload = wmsStepPayloadSchema.safeParse(parsedBody);
  if (!payload.success) {
    return NextResponse.json({ error: "invalid_payload" }, { status: 400 });
  }

  try {
    const result = await awardWarehouseStep(verification.value.organizationId, payload.data);
    return NextResponse.json(result);
  } catch (error) {
    console.error("[nerp/wms-step] falha ao dar os pontos", error);
    return NextResponse.json({ error: "internal_error" }, { status: 500 });
  }
}
