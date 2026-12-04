import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyNerpRequest } from "@/features/nerp-catalog/lib/verify-nerp-request";
import { stationPointsSummary } from "@/features/orbita-station/server/station-points-summary";
import { resolvePublicOrigin } from "@/lib/public-origin";
import prisma from "@/lib/prisma";

// Pontos de quem está no Station do NERP (spec 0146): nível, pontos e ranking do mês moram no Space Points daqui.
// Assinado com o par apiKey/secret da integração NERP da empresa; só responde por membro dessa empresa.
const payloadSchema = z.object({
  userId: z.string().min(1).max(64),
  userEmail: z.string().email().max(254).nullable().optional(),
});

export async function POST(request: Request) {
  const verification = await verifyNerpRequest(request);
  if (!verification.ok) return NextResponse.json({ error: verification.reason }, { status: 401 });

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(verification.value.rawBody);
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  const payload = payloadSchema.safeParse(parsedBody);
  if (!payload.success) return NextResponse.json({ error: "invalid_payload" }, { status: 400 });

  const organizationId = verification.value.organizationId;
  const member = await prisma.member.findFirst({
    where: {
      organizationId,
      OR: [{ userId: payload.data.userId }, ...(payload.data.userEmail ? [{ user: { email: payload.data.userEmail.toLowerCase() } }] : [])],
    },
    select: { userId: true },
  });
  if (!member) return NextResponse.json({ status: "unknown_member" });

  try {
    const summary = await stationPointsSummary(organizationId, member.userId, resolvePublicOrigin(request.headers));
    return NextResponse.json({ status: "ok", summary });
  } catch (error) {
    console.error("[nerp/station-points] falha ao ler os pontos", error);
    return NextResponse.json({ error: "internal_error" }, { status: 500 });
  }
}
