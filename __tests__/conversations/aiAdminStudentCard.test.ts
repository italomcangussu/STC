// @vitest-environment node
/**
 * Assessor administrativo do João, de ponta a ponta: `turn.ts` real + SQL real (PGlite). Só o modelo e o
 * WhatsApp são simulados. O modelo é roteirizado para pedir ações financeiras mesmo quando não deveria.
 */
import { describe, expect, it } from 'vitest';
import { U, j, key, pgDb, q, rpc, svc, withReceiptIntents, world } from './sql/harness';
import { runTurn } from '../../supabase/functions/_shared/aiAgent/turn';
import type { Chat } from '../../supabase/functions/_shared/aiAgent/llm';
import type { UazCaller } from '../../supabase/functions/_shared/uazChat';

type W = Awaited<ReturnType<typeof world>>;
const GROUP = 'adm-group@g.us';
let n = 0;

const answer = (o: Record<string, unknown> = {}) => JSON.stringify({
  messages: [], intent: 'admin_financeiro', ready: false, customer_confirmed: false, declined: false, awaiting: false,
  transfer: false, handoff_kind: null, handoff_note: null, close: false, ...o, slots: { ...((o.slots as object) ?? {}) },
});
const script = (...outs: string[]) => {
  const calls: { system: string; user: string }[] = [];
  const chat: Chat = async (messages) => {
    calls.push({ system: messages[0].content, user: messages[1].content });
    const out = outs.shift();
    if (out === undefined) throw new Error('modelo chamado além do roteiro');
    return { output: out, model: 'teste', usage: null };
  };
  return { chat, calls };
};
const provider = () => {
  const sent: { number: string; text: string }[] = [];
  const uaz: UazCaller = async ({ path, body }) => {
    if (path === '/send/text') { sent.push({ number: String(body.number), text: String(body.text) }); return { ok: true, body: { messageid: `OUT${++n}` } }; }
    return { ok: true, body: {} };
  };
  return { uaz, sent };
};

async function setup(opts: { group?: boolean } = {}) {
  const w = await world();
  await rpc(w.db, U.admin, `public.conv_save_ai_settings('${key()}', ${j({ active: true, model: 'modelo-de-teste', buffer_seconds: 0, max_turns: 12 })})`);
  await rpc(w.db, U.admin, `public.conv_save_channel('${key()}', ${j({ bot_phone: '5599900000099', ai_direct_enabled: true })})`);
  await rpc(w.db, U.admin, `public.fin_save_account('${key()}', null, null, ${j({ name: 'Banco do clube', kind: 'bank', opening_balance_cents: 0, opening_date: '2020-01-01', is_default_receipts: true })})`);
  if (opts.group) {
    await svc(w.db, `public.conv_svc_ingest_message(${j({ provider_id: `SEED${++n}`, chat_kind: 'group', group_jid: GROUP, group_name: 'Sócios', phone: '5599900000002', name: 'Ana', body: 'oi' })})`);
    const [g] = await q<{ id: string }>(w.db, `select id from public.conv_groups`);
    await rpc(w.db, U.admin, `public.conv_set_group('${g.id}', 'allowed', false)`);
    await rpc(w.db, U.admin, `public.conv_set_mention_verified(true)`);
    await rpc(w.db, U.admin, `public.conv_set_ai_channel(true, true)`);
    await rpc(w.db, U.admin, `public.conv_set_group('${g.id}', 'allowed', true)`);
  }
  return w;
}

const tick = () => new Promise((r) => setTimeout(r, 15));
const direct = async (w: W, body: string | null, phone = '5599900000001', kind = 'text') => {
  await tick();
  return svc<any>(w.db, `public.conv_svc_ingest_message(${j({ provider_id: `D${++n}${Math.random()}`, chat_kind: 'direct', phone, name: 'X', kind, body })})`);
};
const turn = (w: W, messageId: string, chat: Chat, uaz: UazCaller) => runTurn(messageId, { db: pgDb(w.db), chat, uaz, sleep: async () => undefined });
const payments = (w: W) => q<any>(w.db, `select * from public.student_payments order by created_at`);
const erick = async (w: W, extra = '') => {
  const [r] = await q<{ id: string }>(w.db, `insert into public.non_socio_students(name, plan_type, plan_status, master_expiration_date) values ('Erick Souza', 'Card Mensal', 'active', '2026-09-20') returning id`);
  void extra;
  return r.id;
};
const receipt = async (w: W, messageId: string, o: { amount?: number; paid_on?: string; payee?: string | null; ident?: string; ocr_status?: string } = {}) => {
  await q(w.db, `update public.fin_settings set payee_names = array['Sobral Tenis Clube'] where id`);
  const ocr = { engine: 'tesseract-server', amount_cents: o.amount ?? 20000, paid_on: o.paid_on ?? '2026-10-07', identifier: o.ident ?? 'E18236120202610071911s058335b68b', payee: o.payee === undefined ? 'Sobral Tenis Clube' : o.payee };
  const [r] = await q<{ id: string }>(w.db, `insert into public.fin_receipt_submissions(profile_id, status, storage_path, file_name, content_type, size_bytes, content_sha256, declared_amount_cents, declared_paid_on, ocr_status, ocr, request_id, source, source_message_id)
    values ('${U.admin}', 'in_review', 'x/${++n}/c.jpg', 'c.jpg', 'image/jpeg', 100, '${'a'.repeat(63)}${n % 10}', ${ocr.amount_cents}, '${ocr.paid_on}', '${o.ocr_status ?? 'ok'}', '${JSON.stringify(ocr)}'::jsonb, gen_random_uuid(), 'whatsapp', '${messageId}') returning id`);
  return r.id;
};
const renovar = { fin_action: 'renovar_card', student_names: ['Erick'] };
/** Pagamento recente (2 dias atrás, dia ≤ 28 para o "+1 mês" não depender do fim do mês): data fixa envelhece e,
 * passados 60 dias, a proposta ganha o aviso de pagamento antigo e muda o texto. */
const recentPay = (() => {
  const d = new Date(Date.now() - 2 * 86400000);
  const y = d.getUTCFullYear(); const m = d.getUTCMonth(); const day = Math.min(d.getUTCDate(), 28);
  const pad = (n: number) => String(n).padStart(2, '0');
  const next = new Date(Date.UTC(y, m + 1, day));
  return {
    iso: `${y}-${pad(m + 1)}-${pad(day)}`, br: `${pad(day)}/${pad(m + 1)}/${y}`,
    nextIso: `${next.getUTCFullYear()}-${pad(next.getUTCMonth() + 1)}-${pad(day)}`, nextBr: `${pad(day)}/${pad(next.getUTCMonth() + 1)}/${next.getUTCFullYear()}`,
  };
})();
const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Comprovante como o webhook grava hoje: só a intenção (sem submissão), com a leitura do servidor. */
const intent = async (w: W, messageId: string, o: { amount: number; payee: string; daysAgo?: number }) => {
  const ocr = { engine: 'pdfjs-server', amount_cents: o.amount, paid_on: '2026-10-19', payee: o.payee };
  const data = { storage_path: `x/${++n}/c.pdf`, content_sha256: `${'b'.repeat(63)}${n % 10}`, size_bytes: 100, declared_amount_cents: o.amount, declared_paid_on: '2026-10-19', ocr_status: 'ok', ocr };
  await q(w.db, `insert into fin_private.whatsapp_receipt_intents(id, source_message_id, conversation_id, profile_id, contact_id, original_data, created_at)
    select gen_random_uuid(), m.id, m.conversation_id, '${U.admin}', cv.contact_id, '${JSON.stringify(data)}'::jsonb, now() - interval '${o.daysAgo ?? 0} days'
      from public.conv_messages m join public.conv_conversations cv on cv.id = m.conversation_id where m.id = '${messageId}'`);
};

describe('renovar o Card Mensal de aluno pelo João (turno completo)', () => {
  it('lê o comprovante, propõe com o resumo e só grava no "sim"; o comprovante fecha', async () => {
    const w = await setup();
    const p = provider();
    const id = await erick(w);
    const mImg = await direct(w, null, '5599900000001', 'image');
    const sub = await receipt(w, mImg.message_id, { paid_on: recentPay.iso });
    const m1 = await direct(w, 'o nome dele é Erick, paga 200 pra quadra rápida');
    const r1 = await turn(w, m1.message_id, script(answer({ ready: true, slots: renovar })).chat, p.uaz);
    expect(r1.action).toBe('proposed_admin');
    expect(p.sent.at(-1)!.text).toMatch(new RegExp(`^${esc(`Vou renovar o Card Mensal de Erick Souza (hoje vale até 20/09/2026): R$ 200,00 pagos em ${recentPay.br} via PIX, nova validade ${recentPay.nextBr}. Comprovante lido: R$ 200,00 em ${recentPay.br}, para Sobral Tenis Clube. Confirma?`)}$`));
    expect(await payments(w)).toHaveLength(0);

    const m2 = await direct(w, 'sim');
    const r2 = await turn(w, m2.message_id, script(answer({ customer_confirmed: true, slots: renovar })).chat, p.uaz);
    expect(r2.action).toBe('admin_confirmed');
    expect(p.sent.at(-1)!.text).toBe(`Pronto: Card Mensal de Erick Souza renovado até ${recentPay.nextBr} (R$ 200,00). Comprovante arquivado.`);
    const [pay] = await payments(w);
    expect(pay).toMatchObject({ student_id: id, status: 'active', approved_by: U.admin });
    expect(Number(pay.amount)).toBe(200);
    const [st] = await q<any>(w.db, `select plan_status, master_expiration_date::text d from public.non_socio_students where id = '${id}'`);
    expect(st).toMatchObject({ plan_status: 'active', d: recentPay.nextIso });
    expect((await q<any>(w.db, `select status, reviewed_by from public.fin_receipt_submissions where id = '${sub}'`))[0]).toMatchObject({ status: 'approved', reviewed_by: U.admin });

    // Confirmar de novo não duplica.
    const m3 = await direct(w, 'sim');
    await turn(w, m3.message_id, script(answer({ customer_confirmed: true, slots: renovar })).chat, p.uaz);
    expect(await payments(w)).toHaveLength(1);
  }, 90000);

  it('sem comprovante: propõe o padrão de R$ 200 e avisa que não há comprovante; mesmo dia e valor não duplica', async () => {
    const w = await setup();
    const p = provider();
    await erick(w);
    const m1 = await direct(w, 'renova o card do Erick');
    await turn(w, m1.message_id, script(answer({ ready: true, slots: renovar })).chat, p.uaz);
    expect(p.sent.at(-1)!.text).toContain('R$ 200,00');
    expect(p.sent.at(-1)!.text).toContain('Sem comprovante nesta conversa.');
    const m2 = await direct(w, 'sim');
    await turn(w, m2.message_id, script(answer({ customer_confirmed: true, slots: renovar })).chat, p.uaz);
    expect(await payments(w)).toHaveLength(1);

    const m3 = await direct(w, 'renova de novo o card do Erick');
    const r3 = await turn(w, m3.message_id, script(answer({ ready: true, slots: renovar })).chat, p.uaz);
    expect(r3.action).toBe('ask');
    expect(p.sent.at(-1)!.text).toMatch(/já tem um pagamento de R\$ 200,00/);
    expect(await payments(w)).toHaveLength(1);
  }, 90000);

  it('comprovante para outra pessoa, repetido ou de aluno que não é Card Mensal: recusa', async () => {
    const w = await setup();
    const p = provider();
    await erick(w);
    const mImg = await direct(w, null, '5599900000001', 'image');
    await receipt(w, mImg.message_id, { payee: 'Padaria Central' });
    const m1 = await direct(w, 'renova o Erick');
    await turn(w, m1.message_id, script(answer({ ready: true, slots: renovar })).chat, p.uaz);
    expect(p.sent.at(-1)!.text).toContain('não é o clube');
    expect(await payments(w)).toHaveLength(0);

    await q(w.db, `insert into public.non_socio_students(name, plan_type, plan_status) values ('Diana Lima', 'Day Card', 'active')`);
    const m2 = await direct(w, 'renova a Diana');
    await turn(w, m2.message_id, script(answer({ ready: true, slots: { fin_action: 'renovar_card', student_names: ['Diana'] } })).chat, p.uaz);
    expect(p.sent.at(-1)!.text).toContain('não no Card Mensal');
  }, 90000);

  it('valor de R$ 400 ou mais também é registrado, só com o "sim"', async () => {
    const w = await setup();
    const p = provider();
    const id = await erick(w);
    const m1 = await direct(w, 'renova o Erick, 450');
    await turn(w, m1.message_id, script(answer({ ready: true, slots: { ...renovar, amount: 450 } })).chat, p.uaz);
    expect(p.sent.at(-1)!.text).toContain('R$ 450,00');
    const m2 = await direct(w, 'sim');
    const r2 = await turn(w, m2.message_id, script(answer({ customer_confirmed: true, slots: renovar })).chat, p.uaz);
    expect(r2.action).toBe('admin_confirmed');
    expect(Number((await payments(w))[0].amount)).toBe(450);
    expect((await payments(w))[0].student_id).toBe(id);
  }, 90000);

  it('administrador manda só o comprovante: o João responde com o que leu, sem chamar o modelo nem a equipe', async () => {
    const w = await setup();
    const p = provider();
    const mImg = await direct(w, null, '5599900000001', 'image');
    await receipt(w, mImg.message_id);
    const calls = script();
    const r = await turn(w, mImg.message_id, calls.chat, p.uaz);
    expect([r.status, r.handoff, r.action]).toEqual(['replied', null, 'admin_receipt_received']);
    expect(calls.calls.length).toBe(0);
    expect(p.sent.at(-1)!.text).toBe('Recebi o comprovante (R$ 200,00, de 07/10/2026, para Sobral Tenis Clube). É para renovar o Card de qual aluno? Se for outra coisa, me diz o que é.');
    expect((await q<any>(w.db, `select handoff_kind from public.conv_conversations`))[0].handoff_kind).toBeNull();
  }, 90000);

  it('administrador com comprovante antigo sem finalidade: o novo é lido pelo que é e o texto seguinte vai ao assessor', async () => {
    const w = await setup();
    await withReceiptIntents(w.db);
    const p = provider();
    const velho = await direct(w, null, '5599900000001', 'document');
    await intent(w, velho.message_id, { amount: 2250, payee: 'Fulano de Tal', daysAgo: 6 });
    const pedido = await direct(w, 'Cadastrar Matheus e José como alunos, mensalidade todo dia 14');
    const calls = script(answer({ messages: ['Cadastro de aluno novo ainda é pelo painel.'] }));
    await turn(w, pedido.message_id, calls.chat, p.uaz);
    expect(calls.calls.length).toBe(1);
    expect(p.sent.at(-1)!.text).not.toContain('finalidade');

    const novo = await direct(w, null, '5599900000001', 'image');
    await intent(w, novo.message_id, { amount: 30000, payee: 'Sobral Tenis Clube' });
    await q(w.db, `update public.fin_settings set payee_names = array['Sobral Tenis Clube'] where id`);
    const r = await turn(w, novo.message_id, script().chat, p.uaz);
    expect(r.action).toBe('admin_receipt_received');
    expect(p.sent.at(-1)!.text).toContain('R$ 300,00');
    expect(p.sent.at(-1)!.text).not.toContain('22,50');
  }, 90000);

  it('administrador manda comprovante pago a outra pessoa: pergunta se é despesa, sem acusar engano', async () => {
    const w = await setup();
    await withReceiptIntents(w.db);
    const p = provider();
    await q(w.db, `update public.fin_settings set payee_names = array['Sobral Tenis Clube'] where id`);
    const mDoc = await direct(w, null, '5599900000001', 'document');
    await intent(w, mDoc.message_id, { amount: 40000, payee: 'JOSE WELINGTON BENTO' });
    await turn(w, mDoc.message_id, script().chat, p.uaz);
    expect(p.sent.at(-1)!.text).toBe('Recebi o comprovante (R$ 400,00, de 19/10/2026, para JOSE WELINGTON BENTO). Foi uma despesa do clube? Me diz o que é que eu monto o resumo.');
  }, 90000);
});
