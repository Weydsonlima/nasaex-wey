-- Spec 0131, seção 15: todo móvel da estação é item, com função opcional.
ALTER TABLE "orbita_stations" ADD COLUMN "furniture_as_items" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "orbita_station_items" ADD COLUMN "role" TEXT;
ALTER TABLE "orbita_station_items" ADD COLUMN "role_user_id" TEXT;

CREATE INDEX "orbita_station_items_station_id_role_idx" ON "orbita_station_items"("station_id", "role");

ALTER TABLE "orbita_station_items" ADD CONSTRAINT "orbita_station_items_role_user_id_fkey" FOREIGN KEY ("role_user_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
