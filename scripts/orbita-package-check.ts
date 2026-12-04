// Verificação dos critérios de aceite da spec 0148 (copiar e colar a estação). Usa o banco de desenvolvimento: copia a
// estação da Alpha Garage, cola numa empresa de teste criada aqui e apaga essa empresa no fim.
// Rodar: npx tsx --conditions=react-server scripts/orbita-package-check.ts
import "dotenv/config";
import prisma from "../src/lib/prisma";
import { stationPackageSchema, type StationPackage } from "../src/features/orbita-station/lib/station-package";
import { parseStationSettings } from "../src/features/orbita-station/lib/station-settings";
import { exportStationPackage, importStationPackage } from "../src/features/orbita-station/server/station-package";

const SOURCE_ORG_ID = "cmwmbpqak0000yj4yyuzvfknd";

let failures = 0;
function check(id: string, isOk: boolean, detail: string) {
  if (!isOk) failures++;
  console.log(`${isOk ? "PASSOU" : "FALHOU"} ${id} — ${detail}`);
}
async function rejects(run: () => Promise<unknown>) {
  try {
    await run();
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

async function main() {
  const user = await prisma.user.findFirstOrThrow({ where: { email: "weydsonlima@gmail.com" }, select: { id: true } });
  const sourceItems = await prisma.orbitaStationItem.count({ where: { organizationId: SOURCE_ORG_ID } });
  const { stationPackage, dropped } = await exportStationPackage(SOURCE_ORG_ID);
  const text = JSON.stringify(stationPackage);
  const rooms = stationPackage.rooms ? [...stationPackage.rooms.top, ...stationPackage.rooms.bottom] : [];
  const oficina = stationPackage.workspaces.find((workspace) => workspace.name === "Oficina Alpha Garage");
  check(
    "CA-1",
    stationPackageSchema.safeParse(JSON.parse(text)).success &&
      stationPackage.items.length === sourceItems &&
      oficina?.columns.length === 22 &&
      !text.includes(SOURCE_ORG_ID) &&
      !text.includes(user.id) &&
      !/"(columnUserIds|trackingId|nerpWarehouseId|vehicleOverrides)"/.test(text) &&
      rooms.every((room) => !room.workspaceId || /^w\d+$/.test(room.workspaceId)),
    `arquivo com ${rooms.length} salas, ${stationPackage.items.length} móveis e o quadro com ${oficina?.columns.length} colunas, sem ids da empresa (${text.length} bytes; fora: ${dropped.length})`,
  );

  const testOrg = await prisma.organization.create({ data: { name: "Teste colar Órbita", slug: `teste-colar-orbita-${Date.now()}`, createdAt: new Date() } });
  try {
    const pasted = await importStationPackage(testOrg.id, user.id, stationPackage, null);
    const workspace = await prisma.workspace.findFirst({ where: { organizationId: testOrg.id, name: "Oficina Alpha Garage" }, include: { columns: true } });
    const station = parseStationSettings(await prisma.orbitaStation.findUniqueOrThrow({ where: { organizationId: testOrg.id } }));
    const productionRooms = station.rooms ? [...station.rooms.top, ...station.rooms.bottom].filter((room) => room.kind === "production") : [];
    const columnIds = new Set(workspace?.columns.map((column) => column.id));
    const cards = workspace ? await prisma.action.count({ where: { workspaceId: workspace.id } }) : -1;
    const items = await prisma.orbitaStationItem.count({ where: { organizationId: testOrg.id } });
    check(
      "CA-2",
      !!workspace &&
        workspace.columns.length === 22 &&
        cards === 0 &&
        items === stationPackage.items.length &&
        productionRooms.length > 0 &&
        productionRooms.every(
          (room) =>
            room.workspaceId === workspace.id &&
            Object.keys(room.columnRoles ?? {}).every((id) => columnIds.has(id)) &&
            Object.keys(room.stationOverrides ?? {}).every((id) => columnIds.has(id)),
        ) &&
        JSON.stringify(station.rooms?.site) === JSON.stringify(stationPackage.rooms?.site) &&
        pasted.createdWorkspaces.includes("Oficina Alpha Garage"),
      `quadro criado com ${workspace?.columns.length} colunas e ${cards} cartões; ${productionRooms.length} setores ligados a ele; ${items} móveis; terreno igual`,
    );

    const broken: StationPackage = {
      ...stationPackage,
      workspaces: stationPackage.workspaces.map((each) => ({ ...each, columns: each.columns.slice(1) })),
    };
    const versionBefore = (await prisma.orbitaStation.findUniqueOrThrow({ where: { organizationId: testOrg.id } })).version;
    const brokenError = await rejects(() => importStationPackage(testOrg.id, user.id, broken, null));
    const versionAfter = (await prisma.orbitaStation.findUniqueOrThrow({ where: { organizationId: testOrg.id } })).version;
    check("CA-3", !!brokenError && versionAfter === versionBefore, `coluna faltando no arquivo é recusada sem gravar (${brokenError})`);

    const unknownItem = await rejects(() => importStationPackage(testOrg.id, user.id, { ...stationPackage, items: [{ itemKey: "nave-espacial", x: 1, z: 1, quarterTurns: 0 }] }, null));
    const tooMany = stationPackageSchema.safeParse({ ...stationPackage, items: Array.from({ length: 301 }, () => stationPackage.items[0]) });
    check("CA-4", !!unknownItem && !tooMany.success, `móvel desconhecido e 301 móveis são recusados (${unknownItem})`);

    const workspacesBefore = await prisma.workspace.count({ where: { organizationId: testOrg.id } });
    const extraColumn: StationPackage = {
      ...stationPackage,
      workspaces: stationPackage.workspaces.map((each) => ({ ...each, columns: [...each.columns, { ref: "c999", name: "Coluna nova do teste", color: null }] })),
    };
    const again = await importStationPackage(testOrg.id, user.id, extraColumn, null);
    const reused = await prisma.workspace.findFirst({ where: { organizationId: testOrg.id, name: "Oficina Alpha Garage" }, include: { columns: true } });
    check(
      "CA-5",
      (await prisma.workspace.count({ where: { organizationId: testOrg.id } })) === workspacesBefore && reused?.columns.length === 23 && again.createdWorkspaces.length === 0,
      `colar de novo reaproveita o quadro e só cria a coluna que falta (${reused?.columns.length} colunas)`,
    );

    const conflict = await rejects(() => importStationPackage(testOrg.id, user.id, stationPackage, 0));
    check("CB-2", !!conflict, `versão desatualizada é recusada (${conflict})`);
  } finally {
    await prisma.workspace.deleteMany({ where: { organizationId: testOrg.id } });
    await prisma.organization.delete({ where: { id: testOrg.id } });
  }

  if (failures) {
    console.log(`\n${failures} critério(s) falharam.`);
    process.exitCode = 1;
  } else console.log("\nTodos os critérios passaram.");
}
main().finally(() => prisma.$disconnect());
