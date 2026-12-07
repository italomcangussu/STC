// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { acceptOpenAdminProposal, isPureYes } from '../../supabase/functions/_shared/aiAgent/turnAnswerGuards';
import type { Answer } from '../../supabase/functions/_shared/aiAgent/turnTypes';

// Henrique, 05/12/2026: proposta "Vou aprovar o comprovante de Júlio César..." aberta; "Confirmado" e "Confirmo o pagamento"
// viraram "Não entendi bem" (o modelo devolveu vazio sem customer_confirmed).
const vazio = { messages: [], intent: 'admin_financeiro', slots: {}, ready: false, customer_confirmed: false, declined: false, awaiting: false,
  transfer: false, handoff_kind: null, handoff_note: null, close: false } as unknown as Answer;
const ctx = (action: string | null) => ({ open_proposal: action ? { id: 'p1', action } : null });

describe('João: aceite puro de proposta do admin', () => {
  it.each(['Confirmado', 'Confirmo o pagamento', 'Confirmo', 'sim', 'Sim, pode', 'ok João', '👍', 'Pode lançar', 'Fechado!'])('"%s" confirma a proposta aberta', (t) => {
    expect(acceptOpenAdminProposal(vazio, { buffered: t, ctx: ctx('fin_receipt_approve'), isGroup: false }).customer_confirmed).toBe(true);
  });
  it.each(['Confirmado, mas troca o valor para 300', 'sim?', 'Confirmo que o Júlio pagou?', 'não', 'pode deixar que eu vejo depois', 'Registrar o pagamento do Júlio'])('"%s" não é aceite puro', (t) => {
    expect(acceptOpenAdminProposal(vazio, { buffered: t, ctx: ctx('fin_receipt_approve'), isGroup: false }).customer_confirmed).toBe(false);
  });
  it('sem proposta aberta, em grupo ou com proposta que não é do admin, não muda nada', () => {
    expect(acceptOpenAdminProposal(vazio, { buffered: 'Confirmado', ctx: ctx(null), isGroup: false }).customer_confirmed).toBe(false);
    expect(acceptOpenAdminProposal(vazio, { buffered: 'Confirmado', ctx: ctx('fin_receipt_approve'), isGroup: true }).customer_confirmed).toBe(false);
    expect(acceptOpenAdminProposal(vazio, { buffered: 'Confirmado', ctx: ctx('create'), isGroup: false }).customer_confirmed).toBe(false);
  });
  it('recusa do modelo prevalece', () => {
    expect(acceptOpenAdminProposal({ ...vazio, declined: true }, { buffered: 'ok', ctx: ctx('fin_entry_create'), isGroup: false }).customer_confirmed).toBe(false);
  });
  it('acento e caixa não importam', () => { expect(isPureYes('CONFIRMADO.')).toBe(true); expect(isPureYes('Pode lancar')).toBe(true); });
});
