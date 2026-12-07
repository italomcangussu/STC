// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { renderAdminRead } from '../../supabase/functions/_shared/aiAgent/adminReads';

// Henrique, 05/12/2026: "Quem falta pagar a mensalidade de dezembro?" → "Ninguém está com cobrança vencida agora. 🎉" (duas vezes),
// com 5 sócios em aberto vencendo dia 07; "Júlio pagou?" → "em dia, Em aberto R$ 0,00"; Hermeson com a do mês cancelada, "em dia".
describe('João: quem falta pagar e ficha do sócio', () => {
  it('sem vencidas, lista quem ainda não pagou a mensalidade do mês', () => {
    const txt = renderAdminRead('inadimplentes', { members: 0, total_cents: 0, items: [], upcoming_members: 2, upcoming_cents: 72000,
      upcoming: [{ name: 'Júlio César', total_cents: 40000, due_date: '2026-12-07', month: '2026-12-01' }, { name: 'Tiago Gomes', total_cents: 32000, due_date: '2026-12-07', month: '2026-12-01' }] });
    expect(txt).toContain('Ninguém está com cobrança vencida agora.');
    expect(txt).toContain('Ainda não pagaram a mensalidade de 12/2026 (2, R$ 720,00)');
    expect(txt).toContain('- Júlio César: R$ 400,00, vence 07/12/2026');
    expect(txt).not.toContain('🎉');
  });
  it('todos pagos: comemora', () => {
    expect(renderAdminRead('inadimplentes', { members: 0, items: [], upcoming: [] })).toBe('Ninguém está com cobrança vencida agora. E todos já pagaram a mensalidade do mês. 🎉');
  });
  it('ficha diz que a mensalidade do mês está em aberto, não "em dia"', () => {
    const txt = renderAdminRead('socio_ficha', { name: 'Júlio César', role: 'socio', active: true, overdue_cents: 0, open_cents: 40000, next_due: '2026-12-07',
      since: '2025-12-28', last_payment: '2026-11-09', dependents: [], month: '2026-12-01', month_status: 'open' });
    expect(txt).toContain('- Mensalidade de 12/2026: EM ABERTO (ainda não pagou)');
    expect(txt).toContain('- Em aberto: R$ 400,00');
    expect(txt).not.toContain('em dia');
  });
  it('ficha acusa a mensalidade do mês cancelada', () => {
    const txt = renderAdminRead('socio_ficha', { name: 'Hermeson Veras', role: 'admin', active: true, overdue_cents: 0, open_cents: 0,
      since: '2025-12-28', last_payment: '2026-11-03', dependents: [], month: '2026-12-01', month_status: 'canceled' });
    expect(txt).toContain('- Mensalidade de 12/2026: CANCELADA no sistema');
  });
});
