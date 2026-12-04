import prisma from "@/lib/prisma";
import { stationRoomsSchema } from "@/features/orbita-station/lib/station-settings";
async function main() {
  const organizationId = "rptek3FZOjPJXx6Ba2aPkV3q4Ze4xJVA";
  const station = await prisma.orbitaStation.findUniqueOrThrow({ where: { organizationId }, select: { rooms: true } });
  const rooms = structuredClone(station.rooms) as { top: { kind: string; plan?: { sizeZ: number } }[]; bottom: { kind: string; plan?: { sizeZ: number } }[] };
  const nerpRoom = [...rooms.top, ...rooms.bottom].find((room) => room.kind === "nerp")!;
  nerpRoom.plan!.sizeZ = 48;
  const check = stationRoomsSchema.safeParse(rooms);
  if (!check.success) return console.log("RECUSADO:", check.error.issues.map((issue) => issue.message).join("; "));
  await prisma.orbitaStation.update({ where: { organizationId }, data: { rooms: check.data, version: { increment: 1 } } });
  console.log("sala NERP agora 60 × 48");
}
main().finally(() => prisma.$disconnect());
