import prisma from "@/lib/prisma";
async function main() {
  const station = await prisma.orbitaStation.findUniqueOrThrow({ where: { organizationId: "rptek3FZOjPJXx6Ba2aPkV3q4Ze4xJVA" }, select: { rooms: true, version: true } });
  const rooms = station.rooms as { mode?: string; top: { kind: string; name?: string; plan?: { minX: number; minZ: number; sizeX: number; sizeZ: number } }[]; bottom: { kind: string; name?: string; plan?: { minX: number; minZ: number; sizeX: number; sizeZ: number } }[] };
  console.log("modo", rooms.mode, "versão", station.version);
  [...rooms.top, ...rooms.bottom].forEach((room) => console.log(room.kind, room.name ?? "", JSON.stringify(room.plan)));
}
main().finally(() => prisma.$disconnect());
