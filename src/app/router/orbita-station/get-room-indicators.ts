import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { getUserPermissionsForApps } from "@/features/permissions/server/app-permission";
import prisma from "@/lib/prisma";
import { parseStationSettings } from "@/features/orbita-station/lib/station-settings";
import { EMPTY_CHAT_BLOCK, loadChatBlock } from "./chat-counter";
import { loadProductionBlocks } from "./production-room";

const LIST_LIMIT = 5;
// Sem fuso por empresa no schema: "hoje" é o dia em São Paulo, UTC-3 fixo desde 2019 (CB-8).
const BUSINESS_UTC_OFFSET = "-03:00";
const BUSINESS_TIME_ZONE = "America/Sao_Paulo";

function businessDayBounds(now: Date) {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: BUSINESS_TIME_ZONE }).format(now);
  const start = new Date(`${day}T00:00:00${BUSINESS_UTC_OFFSET}`);
  return { start, end: new Date(start.getTime() + 86_400_000) };
}


/**
 * Indicadores das salas da estação (spec 0121). Cada bloco só é calculado com **Ver** no app do módulo e com o mesmo
 * escopo que o módulo usa: leads e agendas pelos funis em que a pessoa participa, tarefas pelas dela (RNF-1).
 */
export const getRoomIndicators = base
  .use(requiredAuthMiddleware)
  .route({ method: "GET", path: "/orbita-station/room-indicators", summary: "Indicadores das salas da estação 3D" })
  .handler(async ({ context, errors }) => {
    const organizationId = context.session.activeOrganizationId;
    if (!organizationId) throw errors.FORBIDDEN({ message: "Escolha uma empresa para entrar na estação." });
    const userId = context.user.id;
    const now = new Date();
    const today = businessDayBounds(now);

    const permissions = await getUserPermissionsForApps(organizationId, userId, ["chat", "tracking", "workspace", "financeiro", "spacetime", "forge"]);
    const canView = (appKey: string) => permissions?.[appKey]?.canView === true;
    const needsTrackings = canView("chat") || canView("tracking") || canView("spacetime");
    const trackingIds = needsTrackings
      ? (
          await prisma.tracking.findMany({
            where: { organizationId, participants: { some: { userId } } },
            select: { id: true },
          })
        ).map((tracking) => tracking.id)
      : [];
    const hasTrackings = trackingIds.length > 0;

    // Fileiras do editor de salas (spec 0131): quais salas de chat têm número e quais salas de Produção têm workspace.
    const station = await prisma.orbitaStation.findUnique({ where: { organizationId }, select: { templateKey: true, roomNames: true, rooms: true, version: true } });
    const stationRooms = station ? parseStationSettings(station).rooms : null;
    const linkedRooms = stationRooms ? [...stationRooms.top, ...stationRooms.bottom] : [];

    const chat = async () => {
      if (!canView("chat")) return null;
      if (!hasTrackings) return { ...EMPTY_CHAT_BLOCK, hasTrackings };
      return { ...(await loadChatBlock(organizationId, trackingIds, now)), hasTrackings };
    };

    // Uma sala de chat por número mostra só o funil dele, e só para quem participa do funil (RF-6, RF-7).
    const chatRooms = async () => {
      if (!canView("chat")) return {};
      const linkedTrackingIds = [...new Set(linkedRooms.flatMap((room) => (room.kind === "chat" && room.trackingId && trackingIds.includes(room.trackingId) ? [room.trackingId] : [])))];
      const blocks = await Promise.all(linkedTrackingIds.map((trackingId) => loadChatBlock(organizationId, [trackingId], now)));
      return Object.fromEntries(linkedTrackingIds.map((trackingId, index) => [trackingId, blocks[index]]));
    };

    // Salas de Produção: só os workspaces em que a pessoa é membro, como no próprio workspace (RF-17).
    const production = async () => {
      if (!canView("workspace")) return {};
      const productionRooms = linkedRooms.filter((room) => room.kind === "production" && room.workspaceId);
      if (!productionRooms.length) return {};
      return loadProductionBlocks(organizationId, userId, productionRooms);
    };

    const arrivals = async () => {
      if (!canView("tracking")) return null;
      if (!hasTrackings) return { createdToday: 0, topSources: [], hasTrackings };
      const where = { trackingId: { in: trackingIds }, createdAt: { gte: today.start, lt: today.end } };
      const [createdToday, bySource] = await Promise.all([
        prisma.lead.count({ where }),
        prisma.lead.groupBy({ by: ["source"], where, _count: { _all: true }, orderBy: { _count: { source: "desc" } }, take: 3 }),
      ]);
      return { createdToday, topSources: bySource.map((group) => ({ source: group.source, count: group._count._all })), hasTrackings };
    };

    const tasks = async () => {
      if (!canView("workspace")) return null;
      const mine = {
        isDone: false,
        isArchived: false,
        responsibles: { some: { userId } },
        workspace: { organizationId },
      };
      const [overdueCount, dueTodayCount, overdue] = await Promise.all([
        prisma.action.count({ where: { ...mine, dueDate: { lt: now } } }),
        prisma.action.count({ where: { ...mine, dueDate: { gte: now, lt: today.end } } }),
        prisma.action.findMany({
          where: { ...mine, dueDate: { lt: now } },
          orderBy: { dueDate: "asc" },
          take: LIST_LIMIT,
          select: { id: true, title: true, dueDate: true },
        }),
      ]);
      return {
        overdueCount,
        dueTodayCount,
        overdue: overdue.map((task) => ({ id: task.id, title: task.title, dueDate: task.dueDate?.toISOString() ?? null })),
      };
    };

    const finance = async () => {
      if (!canView("financeiro")) return null;
      const receivable = { organizationId, type: "RECEIVABLE" as const };
      const [overdue, dueToday] = await Promise.all([
        prisma.paymentEntry.aggregate({
          where: { ...receivable, OR: [{ status: "OVERDUE" }, { status: { in: ["PENDING", "PARTIAL"] }, dueDate: { lt: today.start } }] },
          _count: { _all: true },
          _sum: { amount: true, paidAmount: true },
        }),
        prisma.paymentEntry.aggregate({
          where: { ...receivable, status: { in: ["PENDING", "PARTIAL"] }, dueDate: { gte: today.start, lt: today.end } },
          _sum: { amount: true, paidAmount: true },
        }),
      ]);
      const openCents = (sum: { amount: number | null; paidAmount: number | null }) => (sum.amount ?? 0) - (sum.paidAmount ?? 0);
      return { overdueCount: overdue._count._all, overdueCents: openCents(overdue._sum), dueTodayCents: openCents(dueToday._sum) };
    };

    const agenda = async () => {
      if (!canView("spacetime")) return null;
      if (!hasTrackings) return { upcoming: [], hasTrackings };
      const upcoming = await prisma.appointment.findMany({
        where: {
          agenda: { organizationId, trackingId: { in: trackingIds } },
          status: { not: "CANCELLED" },
          startsAt: { gte: now, lt: today.end },
        },
        orderBy: { startsAt: "asc" },
        take: LIST_LIMIT,
        select: { id: true, title: true, startsAt: true, status: true },
      });
      return {
        upcoming: upcoming.map((appointment) => ({ ...appointment, title: appointment.title ?? "Compromisso", startsAt: appointment.startsAt.toISOString() })),
        hasTrackings,
      };
    };

    const sales = async () => {
      if (!canView("forge")) return null;
      const [openProposals, draftProposals, contractsToSign] = await Promise.all([
        prisma.forgeProposal.count({ where: { organizationId, status: { in: ["RASCUNHO", "ENVIADA", "VISUALIZADA"] } } }),
        prisma.forgeProposal.count({ where: { organizationId, status: "RASCUNHO" } }),
        prisma.forgeContract.count({ where: { organizationId, status: "PENDENTE_ASSINATURA" } }),
      ]);
      return { openProposals, draftProposals, contractsToSign };
    };

    const [chatBlock, chatRoomBlocks, productionBlocks, arrivalsBlock, tasksBlock, financeBlock, agendaBlock, salesBlock] = await Promise.all([
      chat(),
      chatRooms(),
      production(),
      arrivals(),
      tasks(),
      finance(),
      agenda(),
      sales(),
    ]);
    return {
      generatedAt: now.toISOString(),
      chat: chatBlock,
      chatRooms: chatRoomBlocks,
      production: productionBlocks,
      arrivals: arrivalsBlock,
      tasks: tasksBlock,
      finance: financeBlock,
      agenda: agendaBlock,
      sales: salesBlock,
    };
  });
