// Balcão do NasaChat na estação (spec 0130): quem atende e o cliente que cada um atende agora.
import type { Prisma } from "@/generated/prisma/client";
import { waitingLeadWhere } from "@/features/alerts/lib/waiting-lead";
import { avatarLookSchema, defaultLook, type AvatarLook } from "@/features/orbita-station/lib/avatar-look";
import { shortLeadName } from "@/features/orbita-station/lib/short-name";
import prisma from "@/lib/prisma";

/** Resposta humana mais recente que isso: o atendente ainda está com o cliente (RF-2). */
export const SERVING_WINDOW_MINUTES = 30;
const SERVING_LEADS_READ = 50;
const CONSULTANTS_READ = 30;
const WAITING_LEADS_SHOWN = 8;

export function servingLeadWhere(now: number): Prisma.LeadWhereInput {
  return {
    responsibleId: { not: null },
    lastHumanReplyAt: { gte: new Date(now - SERVING_WINDOW_MINUTES * 60_000) },
    currentAction: { not: "DELETED" },
    statusFlow: { not: "FINISHED" },
    isArchived: false,
    conversation: { isNot: null },
  };
}

export interface CounterAttendant {
  userId: string;
  name: string;
  look: AvatarLook;
  servingLeadId: string | null;
  /** Outros leads que a pessoa atende agora, além do que está no guichê (RF-7). */
  servingOverflow: number;
}

/**
 * Atendentes do balcão (RF-1, RF-3): Rodízio ativo dos funis da pessoa e quem atende agora nesses funis.
 * Devolve os leads atendidos (para o guichê e para tirar da fila) e os atendentes, quem atende primeiro.
 */
export async function loadChatCounter(organizationId: string, trackingIds: string[], now: number) {
  const [servingRows, consultants] = await Promise.all([
    prisma.lead.findMany({
      where: { ...servingLeadWhere(now), trackingId: { in: trackingIds } },
      orderBy: { lastHumanReplyAt: "desc" },
      take: SERVING_LEADS_READ,
      select: {
        id: true,
        name: true,
        responsibleId: true,
        lastInboundAt: true,
        lastHumanReplyAt: true,
        conversation: { select: { id: true, channel: true } },
      },
    }),
    prisma.trackingConsultant.findMany({
      where: { trackingId: { in: trackingIds }, isActive: true },
      distinct: ["userId"],
      take: CONSULTANTS_READ,
      select: { userId: true },
    }),
  ]);

  const leadsByAttendant = new Map<string, typeof servingRows>();
  servingRows.forEach((lead) => {
    const list = leadsByAttendant.get(lead.responsibleId!) ?? [];
    list.push(lead);
    leadsByAttendant.set(lead.responsibleId!, list);
  });
  const userIds = [...new Set([...leadsByAttendant.keys(), ...consultants.map((consultant) => consultant.userId)])];
  const users = userIds.length
    ? await prisma.user.findMany({
        where: { id: { in: userIds }, members: { some: { organizationId } } },
        select: { id: true, name: true, orbitaAvatar: true },
      })
    : [];

  const attendants: CounterAttendant[] = users
    .map((user) => {
      const serving = leadsByAttendant.get(user.id) ?? [];
      const look = avatarLookSchema.safeParse(user.orbitaAvatar);
      return {
        userId: user.id,
        name: user.name,
        look: look.success ? look.data : defaultLook(user.id),
        servingLeadId: serving[0]?.id ?? null,
        servingOverflow: Math.max(0, serving.length - 1),
      };
    })
    .sort((first, second) => Number(!!second.servingLeadId) - Number(!!first.servingLeadId) || first.name.localeCompare(second.name, "pt-BR"));

  const shownLeadIds = new Set(attendants.map((attendant) => attendant.servingLeadId));
  const servingLeads = servingRows.filter((lead) => shownLeadIds.has(lead.id));
  return { attendants, servingLeads };
}

export type ChatBlock = Awaited<ReturnType<typeof loadChatBlock>>;

export const EMPTY_CHAT_BLOCK: ChatBlock = { waitingCount: 0, oldestWaitingSince: null, leads: [], attendants: [], servingLeads: [] };

/** Fila, atendentes e guichês de um conjunto de funis: todos os da pessoa, ou o funil de uma sala de chat (spec 0131, RF-7). */
export async function loadChatBlock(organizationId: string, trackingIds: string[], now: Date) {
  // Quem está no guichê de um atendente não espera na fila (spec 0130, RF-6).
  const where = { ...waitingLeadWhere(now.getTime()), trackingId: { in: trackingIds }, NOT: servingLeadWhere(now.getTime()) };
  const [waitingCount, leads, counter] = await Promise.all([
    prisma.lead.count({ where }),
    prisma.lead.findMany({
      where,
      orderBy: { lastInboundAt: "asc" },
      take: WAITING_LEADS_SHOWN,
      select: { id: true, name: true, lastInboundAt: true, conversation: { select: { id: true, channel: true } } },
    }),
    loadChatCounter(organizationId, trackingIds, now.getTime()),
  ]);
  const attendantNameById = new Map(counter.attendants.map((attendant) => [attendant.userId, attendant.name]));
  return {
    attendants: counter.attendants,
    servingLeads: counter.servingLeads.flatMap((lead) =>
      lead.conversation && lead.responsibleId
        ? [
            {
              id: lead.id,
              name: shortLeadName(lead.name),
              channel: lead.conversation.channel,
              waitingSince: (lead.lastInboundAt ?? lead.lastHumanReplyAt ?? now).toISOString(),
              conversationId: lead.conversation.id,
              attendantId: lead.responsibleId,
              attendantName: attendantNameById.get(lead.responsibleId) ?? "Atendente",
            },
          ]
        : [],
    ),
    waitingCount,
    oldestWaitingSince: leads[0]?.lastInboundAt?.toISOString() ?? null,
    leads: leads.flatMap((lead) =>
      lead.conversation && lead.lastInboundAt
        ? [
            {
              id: lead.id,
              name: shortLeadName(lead.name),
              channel: lead.conversation.channel,
              waitingSince: lead.lastInboundAt.toISOString(),
              conversationId: lead.conversation.id,
            },
          ]
        : [],
    ),
  };
}
