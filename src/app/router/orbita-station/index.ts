import { listItems, moveItem, pickUpItem, placeItem, placeRoomDefaults, setItemRole } from "./decor-items";
import { getEditorOptions } from "./get-editor-options";
import { getJoinToken } from "./get-join-token";
import { getProductionCard } from "./get-production-card";
import { getRoomIndicators } from "./get-room-indicators";
import { getStation } from "./get-station";
import { moveCard } from "./move-card";
import { dockNerpVehicle, getNerpDockBoard, releaseNerpDock } from "./nerp-docks";
import { getNerpWarehouseRoom, getNerpWarehouseVersionRoom, listNerpWarehousesForEditor, proposeNerpMissingAreas, saveNerpWarehouseAreas } from "./nerp-warehouse";
import { saveAvatar } from "./save-avatar";
import { copyPackage, pastePackage } from "./station-package";
import { updateStation } from "./update-station";

export const orbitaStationRouter = {
  getStation,
  getJoinToken,
  getRoomIndicators,
  getEditorOptions,
  getProductionCard,
  updateStation,
  /** Copiar e colar a estação entre empresas (spec 0148). */
  stationPackage: {
    copyPackage,
    pastePackage,
  },
  cards: {
    move: moveCard,
  },
  items: {
    list: listItems,
    place: placeItem,
    move: moveItem,
    pickUp: pickUpItem,
    setRole: setItemRole,
    placeDefaults: placeRoomDefaults,
  },
  avatar: {
    save: saveAvatar,
  },
  nerp: {
    warehouses: listNerpWarehousesForEditor,
    warehouse: getNerpWarehouseRoom,
    warehouseVersion: getNerpWarehouseVersionRoom,
    saveAreas: saveNerpWarehouseAreas,
    missingAreas: proposeNerpMissingAreas,
    docks: getNerpDockBoard,
    dockVehicle: dockNerpVehicle,
    releaseDock: releaseNerpDock,
  },
};
