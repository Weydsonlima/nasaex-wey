// Leitura do checklist ligado ao cartão da oficina (spec 0131, RF-19): os campos são achados pelo rótulo no formulário,
// porque cada empresa monta o seu. As respostas ficam em `jsonResponse`, pelo id do bloco.

export const CHECKLIST_FIELDS = {
  vehicle: /ve[ií]culo|modelo/i,
  client: /nome do cliente|^cliente$/i,
  plate: /placa/i,
  color: /^cor\b|cor do (ve[ií]culo|carro)/i,
  km: /^km\b|quilometragem/i,
  orderNumber: /o\.?s\.?\s*n|ordem de servi[cç]o|n[ºo°]\s*da\s*o\.?s/i,
  date: /^data\b/i,
  todo: /o que fazer/i,
  why: /por ?que fazer/i,
  suggestion: /sugest/i,
  phone: /telefone|whats|celular/i,
  howFound: /como nos descobriu|origem/i,
  photos: /foto|imagem/i,
} as const;

export type ChecklistField = keyof typeof CHECKLIST_FIELDS;

interface FormBlock {
  id?: string;
  blockType?: string;
  attributes?: { label?: string };
  childblocks?: FormBlock[];
}

export interface ChecklistBlock {
  id: string;
  label: string;
  blockType: string;
}

export function checklistBlocks(jsonBlock: string): ChecklistBlock[] {
  const blocks: ChecklistBlock[] = [];
  const visit = (block: FormBlock) => {
    const label = block.attributes?.label?.trim();
    if (label && block.id) blocks.push({ id: block.id, label, blockType: block.blockType ?? "" });
    block.childblocks?.forEach(visit);
  };
  try {
    (JSON.parse(jsonBlock) as FormBlock[]).forEach(visit);
  } catch {
    // Formulário com bloco inválido: quem lê usa o título do cartão.
  }
  return blocks;
}

export function blockIdsByField(blocks: readonly ChecklistBlock[]): Partial<Record<ChecklistField, string>> {
  const found: Partial<Record<ChecklistField, string>> = {};
  blocks.forEach((block) => {
    (Object.keys(CHECKLIST_FIELDS) as ChecklistField[]).forEach((field) => {
      if (!found[field] && CHECKLIST_FIELDS[field].test(block.label)) found[field] = block.id;
    });
  });
  return found;
}

export function parseAnswers(response: unknown): Record<string, unknown> {
  let answers: unknown = response;
  if (typeof answers === "string") {
    try {
      answers = JSON.parse(answers);
    } catch {
      return {};
    }
  }
  return answers && typeof answers === "object" ? (answers as Record<string, unknown>) : {};
}

/** Resposta como texto: lista vira "a, b"; objeto com `label`/`value` vira o rótulo. */
export function answerText(answers: Record<string, unknown>, blockId: string | undefined): string | null {
  if (!blockId) return null;
  const toText = (value: unknown): string | null => {
    if (typeof value === "string" || typeof value === "number") return String(value).trim() || null;
    if (typeof value === "boolean") return value ? "Sim" : "Não";
    if (Array.isArray(value)) return value.map(toText).filter(Boolean).join(", ") || null;
    if (value && typeof value === "object") {
      const { label, value: inner } = value as { label?: unknown; value?: unknown };
      return toText(label ?? inner);
    }
    return null;
  };
  return toText(answers[blockId]);
}

/** "JEEP RENEGADE - RUX2E65": modelo antes do traço, placa depois (padrão dos cartões da oficina). */
export function splitCardTitle(title: string): { vehicle: string; plate: string | null } {
  const [vehicle, ...rest] = title.split(/\s+-\s+/);
  return { vehicle: vehicle.trim() || title, plate: rest.join(" - ").trim() || null };
}
