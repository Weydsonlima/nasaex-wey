// Terreno da planta livre (spec 0147): lote com medida, chão, muro, canto chanfrado e coberturas abertas.
// Vive dentro de `orbita_stations.rooms` (D-2). Sem import de `station-settings` para não criar ciclo.
import { z } from "zod";

const SIDES = ["n", "s", "e", "w"] as const;
const COORD_LIMIT = 200;

export const SITE_SIZE_MIN = 10;
export const SITE_SIZE_MAX_X = 160;
export const SITE_SIZE_MAX_Z = 120;
export const MAX_COVERS = 12;
export const COVER_SIZE_MIN = 3;
export const COVER_SIZE_MAX = 120;
/** Padrões da D-3: beira baixa que cabe elevador com utilitário e caimento mínimo com folga para telha trapezoidal. */
export const DEFAULT_EAVE_HEIGHT_M = 4.5;
export const DEFAULT_SLOPE_PERCENT = 10;
export const DEFAULT_WALL_HEIGHT_M = 3;
export const DEFAULT_RING_DEPTH_M = 7;
/** Rua calçada em volta do lote: pisável até a borda (o personagem sai pelo portão). */
export const STREET_WIDTH_M = 6;
export const STREET_WIDTH_MIN_M = 1;
export const STREET_WIDTH_MAX_M = 12;
export const MAX_SIGNS = 24;
export const SIGN_LABEL_COLOR = "#4c90cd";
/** Perfil dos pilares: viga I W 8" 200 × 19,3 (medidas em metros). */
export const PILLAR_PROFILE = { depth: 0.203, width: 0.102, flange: 0.0065, web: 0.0058 } as const;
/** Regra dos pilares (D-4). */
export const PILLAR_INSET_M = 1.5;
export const PILLAR_MAX_SPAN_M = 4;

export const SITE_GROUNDS = ["gravel", "paving", "concrete", "grass"] as const;
export type SiteGround = (typeof SITE_GROUNDS)[number];
export const SITE_GROUND_LABELS: Record<SiteGround, string> = { gravel: "Brita", paving: "Calçamento", concrete: "Concreto", grass: "Grama" };

export const SITE_CORNERS = ["nw", "ne", "sw", "se"] as const;
export type SiteCorner = (typeof SITE_CORNERS)[number];
export const SITE_CORNER_LABELS: Record<SiteCorner, string> = { nw: "Em cima à esquerda", ne: "Em cima à direita", sw: "Embaixo à esquerda", se: "Embaixo à direita" };

export const ROOF_KINDS = ["shed", "gable"] as const;
export type RoofKind = (typeof ROOF_KINDS)[number];
export const ROOF_KIND_LABELS: Record<RoofKind, string> = { shed: "Uma água", gable: "Duas águas" };

const hexColor = z.string().regex(/^#[0-9a-f]{6}$/i, "Cor inválida");
export const DEFAULT_WALL_PAINT = "#ffffff";
export const DEFAULT_BAND_PAINT = "#1f6fd0";
export const DEFAULT_BAND_HEIGHT_M = 1;

const coordSchema = z.number().int().min(-COORD_LIMIT).max(COORD_LIMIT);

export const coverSchema = z.object({
  minX: coordSchema,
  minZ: coordSchema,
  sizeX: z.number().int().min(COVER_SIZE_MIN).max(COVER_SIZE_MAX),
  sizeZ: z.number().int().min(COVER_SIZE_MIN).max(COVER_SIZE_MAX),
  roof: z.enum(ROOF_KINDS),
  /** Uma água: lado alto (normalmente o encostado no muro). A água cai para o lado oposto. */
  highSide: z.enum(SIDES).optional(),
  eaveHeight: z.number().min(3).max(8),
  slopePercent: z.number().int().min(5).max(30),
  /** Piso debaixo da cobertura (ex.: concreto sob o galpão, sobre a brita do lote). Ausente = o chão do lote. */
  floor: z.enum(SITE_GROUNDS).optional(),
});
export type SiteCover = z.infer<typeof coverSchema>;

/**
 * Placa do terreno. `wall`: imagem numa parede (a marca da empresa), com `height` = altura do meio dela. `totem`: poste
 * com a placa em cima, dos dois lados, com `height` = altura total. `label`: placa de sinalização com texto branco sobre
 * a cor escolhida ("Elétrica", "Cabine de Pintura"), com `height` = altura do meio dela. `facing`: para onde a frente olha.
 * A imagem é um arquivo de `public/orbita-station/signs/`: não se aceita endereço de fora.
 */
export const SIGN_KINDS = ["wall", "totem", "label"] as const;
export const signSchema = z
  .object({
    kind: z.enum(SIGN_KINDS),
    x: z.number().min(-COORD_LIMIT).max(COORD_LIMIT),
    z: z.number().min(-COORD_LIMIT).max(COORD_LIMIT),
    facing: z.enum(SIDES),
    width: z.number().min(0.5).max(12),
    height: z.number().min(0.5).max(12).optional(),
    image: z
      .string()
      .max(120)
      .regex(/^\/orbita-station\/signs\/[a-z0-9-]+\.(png|webp|jpg)$/, "Imagem de placa inválida")
      .optional(),
    text: z.string().trim().min(1).max(32).optional(),
    color: hexColor.optional(),
  })
  .superRefine((sign, context) => {
    if (sign.kind === "label" && !sign.text) context.addIssue({ code: "custom", message: "A placa de sinalização precisa de um texto." });
    if (sign.kind !== "label" && !sign.image) context.addIssue({ code: "custom", message: "A placa precisa de uma imagem." });
  });
export type SiteSign = z.infer<typeof signSchema>;

export const siteSchema = z.object({
  minX: coordSchema,
  minZ: coordSchema,
  sizeX: z.number().int().min(SITE_SIZE_MIN).max(SITE_SIZE_MAX_X),
  sizeZ: z.number().int().min(SITE_SIZE_MIN).max(SITE_SIZE_MAX_Z),
  ground: z.enum(SITE_GROUNDS),
  wallHeight: z.number().min(2).max(6),
  /** Fecha com zinco o vão entre o topo do muro e o telhado das coberturas encostadas nele (RF-4). */
  zincToRoof: z.boolean().optional(),
  /**
   * Canto chanfrado. `setback`: portão para dentro. O canto do lote vira um recuo de paredes retas com `setback` metros
   * (7 m = a ponta das coberturas em volta do muro) e o portão fica no fundo dele, na diagonal.
   */
  /**
   * Padrão de pintura das paredes do terreno: a cor do muro (por dentro e por fora) e do fechamento de zinco acima dele
   * e, se houver, a faixa na parte de baixo. Os contêineres acompanham a faixa. Ausente = muro branco-gelo e zinco natural.
   */
  paint: z
    .object({ wall: hexColor, band: hexColor.optional(), bandHeight: z.number().min(0.3).max(2).optional() })
    .optional(),
  chamfer: z.object({ corner: z.enum(SITE_CORNERS), size: z.number().min(2).max(15), setback: z.number().int().min(2).max(30).optional() }).optional(),
  covers: z.array(coverSchema).max(MAX_COVERS),
  /** Largura da calçada em volta do muro, em metros. Ausente = 6 m. */
  streetWidth: z.number().min(STREET_WIDTH_MIN_M).max(STREET_WIDTH_MAX_M).optional(),
  signs: z.array(signSchema).max(MAX_SIGNS).optional(),
});
export type StationSite = z.infer<typeof siteSchema>;

export interface SiteRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export function siteRect(site: Pick<StationSite, "minX" | "minZ" | "sizeX" | "sizeZ">): SiteRect {
  return { minX: site.minX, maxX: site.minX + site.sizeX, minZ: site.minZ, maxZ: site.minZ + site.sizeZ };
}

/**
 * Largura máxima de um portão no chanfro: a diagonal menos meio metro de cada lado para os pilares do portão. Com o
 * portão para dentro, ele ocupa o corredor de muro a muro.
 */
export function chamferGateMaxWidth(chamferSize: number, isSetBack = false): number {
  return isSetBack ? Math.round(chamferSize * Math.SQRT2) : Math.floor(chamferSize * Math.SQRT2 - 1);
}

/** Tamanho do chanfro para uma entrada com essa largura de muro a muro. */
export function chamferSizeForWidth(widthM: number): number {
  return Math.round((widthM / Math.SQRT2) * 100) / 100;
}
