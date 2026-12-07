// @vitest-environment node
// Caso Romário (28/10): o PDF confirmou a inscrição, mas ele mandou uma pergunta enquanto o comprovante era lido e a
// guarda "esta ainda é a última mensagem?" calou a confirmação. O aviso firme sai mesmo assim; só a equipe assumir para.
import { describe, expect, it } from 'vitest';
import { turnDelivery } from '../../supabase/functions/_shared/aiAgent/turnDelivery';
import { EXECUTED } from '../../supabase/functions/_shared/aiAgent/topicState';

function delivery({ latest, stillActive }: { latest: boolean; stillActive: boolean }) {
  const sent: string[] = [];
  const db = async (name: string, args: Record<string, unknown> = {}) => {
    if (name === 'conv_svc_queue_message') return { data: [{ message_id: 'Q', destination: '558500000000' }], error: null };
    if (name === 'conv_svc_finish_message') return { data: null, error: null };
    return { data: null, error: null, args };
  };
  const uaz = async (req: { body?: Record<string, unknown> }) => { sent.push(String(req.body?.text ?? '')); return { ok: true, status: 200, body: { id: 'P' } }; };
  const d = turnDelivery({
    deps: { db, uaz, sleep: async () => undefined } as never, conversation: 'C', session: 'S', isGroup: false, replyTo: undefined,
    latest: async () => latest, stillActive: async () => stillActive,
  });
  return { d, sent };
}
const bolhas = [{ text: '✅ Inscrição confirmada', delayMs: 0 }, { text: '🧾 Comprovante conferido', delayMs: 0 }];

describe('aviso firme do que o servidor já fez', () => {
  it('a pessoa mandou outra mensagem no meio: a fala comum para', async () => {
    const { d, sent } = delivery({ latest: false, stillActive: true });
    expect(await d.entregar(bolhas)).toBe(0);
    expect(sent).toHaveLength(0);
  });
  it('mas a confirmação firme sai inteira', async () => {
    const { d, sent } = delivery({ latest: false, stillActive: true });
    expect(await d.entregar(bolhas, { firme: true })).toBe(2);
    expect(sent.join(' ')).toContain('Inscrição confirmada');
  });
  it('a equipe assumiu: nem a firme sai', async () => {
    const { d } = delivery({ latest: false, stillActive: false });
    expect(await d.entregar(bolhas, { firme: true })).toBe(0);
  });
});

// Caso Henrique (05/11): "Confirmo" e já o próximo comprovante; a despesa foi lançada e o "Pronto" não saiu.
describe('resultado de ação feita é firme', () => {
  it.each(['admin_confirmed', 'confirmed'])('%s entra como firme', (action) => {
    expect(EXECUTED.has(action)).toBe(true);
  });
  it('pergunta e proposta não são firmes', () => {
    expect(EXECUTED.has('ask')).toBe(false);
    expect(EXECUTED.has('proposed_admin')).toBe(false);
  });
});

// Henrique, 02/12: legenda e PDF em duas mensagens viraram dois turnos e a mesma proposta saiu duas vezes.
describe('bolha repetida', () => {
  function comRepetida(repetida: boolean | 'erro') {
    const sent: string[] = [];
    const db = async (name: string) => {
      if (name === 'conv_svc_ai_repeated_bubble') { if (repetida === 'erro') throw new Error('rede'); return { data: repetida, error: null }; }
      if (name === 'conv_svc_queue_message') return { data: [{ message_id: 'Q', destination: '558500000000' }], error: null };
      return { data: null, error: null };
    };
    const uaz = async (req: { body?: Record<string, unknown> }) => { sent.push(String(req.body?.text ?? '')); return { ok: true, status: 200, body: { id: 'P' } }; };
    const d = turnDelivery({ deps: { db, uaz, sleep: async () => undefined } as never, conversation: 'C', session: 'S', isGroup: false, replyTo: undefined,
      latest: async () => true, stillActive: async () => true });
    return { d, sent };
  }
  it('a mesma proposta que acabou de sair não sai de novo', async () => {
    const { d, sent } = comRepetida(true);
    expect(await d.entregar([{ text: 'Vou lançar a despesa. Confirma?', delayMs: 0 }], { firme: true })).toBe(1);
    expect(sent).toHaveLength(0);
  });
  it('texto novo sai', async () => {
    const { d, sent } = comRepetida(false);
    await d.entregar([{ text: 'Pronto', delayMs: 0 }]);
    expect(sent).toEqual(['Pronto']);
  });
  it('falha na conferência não cala o João', async () => {
    const { d, sent } = comRepetida('erro');
    await d.entregar([{ text: 'Pronto', delayMs: 0 }]);
    expect(sent).toEqual(['Pronto']);
  });
});
