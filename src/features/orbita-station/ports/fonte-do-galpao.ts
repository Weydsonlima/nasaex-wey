// Porta da fonte do galpão (spec 0137): a sala do galpão lê por aqui, sem saber quem entrega o dado. Hoje a ponte é o
// NERP (`adapters/ponte-nerp.ts`); outra ponte é outro adapter, sem mexer no Station.
import type { AreaChange, AreaChangeResult, EditableArea, EncostarNaDoca, GalpaoResumo, GalpaoV1, GalpaoVersao, QuadroDeDocas } from "../domain/galpao-v1";

export interface FonteDoGalpao {
  /** Endereço da tela do galpão na ponte, para os botões "Abrir no …". `null` quando a ponte não tem tela. */
  readonly urlDoGalpao: (galpaoId: string) => string | null;
  /** Pedido novo na Força de Vendas, a partir do produto do endereço. */
  readonly urlDePedidoNovo: string | null;
  listarGalpoes(): Promise<GalpaoResumo[]>;
  lerGalpao(galpaoId: string): Promise<GalpaoV1>;
  lerVersao(galpaoId: string): Promise<GalpaoVersao>;
  /** Grava as áreas desenhadas no editor (spec 0138). Quem decide e grava é a ponte; o Station não guarda cópia. */
  salvarAreas(galpaoId: string, actor: { userId: string; email: string }, changes: AreaChange[]): Promise<AreaChangeResult[]>;
  /** Recebimento, Separação, Expedição, Avarias e Vencidos que o galpão não tem, com o lugar proposto pela ponte. Não grava. */
  proporAreasQueFaltam(galpaoId: string, actor: { userId: string; email: string }): Promise<EditableArea[]>;
  /** Pátio das docas (spec 0140): quem guarda é a ponte; doca, veículo e motorista que faltarem ela cria. */
  lerDocas(galpaoId: string): Promise<QuadroDeDocas>;
  encostarNaDoca(galpaoId: string, actor: { userId: string; email: string }, input: EncostarNaDoca): Promise<void>;
  liberarDoca(galpaoId: string, actor: { userId: string; email: string }, loadId: string): Promise<void>;
}

/** O contrato que chegou não é o Galpão v1 (ponte mais nova ou mais antiga que o Station). */
export class ContratoIncompativelError extends Error {
  constructor(readonly versaoRecebida: unknown) {
    super(`Versão do contrato do galpão incompatível: ${String(versaoRecebida)}`);
  }
}
