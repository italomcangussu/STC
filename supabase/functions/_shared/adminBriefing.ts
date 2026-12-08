// Resumo da manhã do João para administradores (Onda 4, docs/joao-assessor/MAPA.md).
// O banco entrega os números (`conv_svc_admin_briefing_data`, lidos como o administrador); aqui o texto é montado sem IA
// e enviado na conversa direta dele. Chave de idempotência = dia + administrador: repetir o agendador nunca manda duas vezes.

import { buildChatRequest, providerIdFrom, uazError, type UazCaller } from './uazChat.ts';

type RpcResult = { data: unknown; error: { message: string } | null };
export type Db = (name: string, args: Record<string, unknown>) => PromiseLike<RpcResult>;
type Row = Record<string, unknown>;

const n = (v: unknown) => Number(v ?? 0);
const brl = (v: unknown) => `R$ ${(n(v) / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
const dm = (v: unknown) => String(v ?? '').slice(0, 10).split('-').reverse().slice(0, 2).join('/');
const comSinal = (v: unknown) => `${n(v) < 0 ? '-' : ''}${brl(Math.abs(n(v)))}`;
const plural = (q: number, um: string, varios: string) => `${q} ${q === 1 ? um : varios}`;

/** Primeiro nome, ou nada se o cadastro não tiver um nome utilizável. */
const primeiroNome = (nome: string) => { const p = nome.trim().split(/\s+/)[0] ?? ''; return /^\+?\d/.test(p) ? '' : p; };

const obj = (v: unknown) => (v ?? {}) as Row;
const lista = (v: unknown) => (Array.isArray(v) ? v as Row[] : []);
const seVencido = (cents: unknown, texto: string) => (n(cents) > 0 ? texto : 'nada vencido');

function linhasDoCaixa(d: Row): string[] {
  const contas = lista(d.accounts);
  const detalhe = contas.length > 1 ? ` (${contas.map((c) => `${c.name} ${brl(c.balance_cents)}`).join(' · ')})` : '';
  const ont = obj(d.yesterday); const mes = obj(d.month_dre);
  return [
    `💰 Caixa: ${brl(d.total_cents)}${detalhe}`,
    `Ontem entrou ${brl(ont.inflow_cents)} e saiu ${brl(ont.outflow_cents)} do caixa.`,
    `📊 Mês (competência, igual ao painel): receita ${brl(mes.revenue_cents)}, despesas ${brl(mes.expenses_cents)}, resultado ${comSinal(mes.result_cents)}.`,
  ];
}

function linhasReceberPagar(d: Row): string[] {
  const r = obj(d.receivables); const p = obj(d.payables);
  const vencidoReceber = seVencido(r.overdue_cents, `vencido ${brl(r.overdue_cents)} (${plural(n(r.overdue_count), 'cobrança', 'cobranças')}, ${plural(n(r.overdue_members), 'sócio', 'sócios')})`);
  const em7dias = n(p.payable_due_7d_cents) > 0 ? `, ${brl(p.payable_due_7d_cents)} vencem em 7 dias` : '';
  // As contas fixas do mês seguinte são lançadas um mês antes: não são "em aberto" deste mês (caso 08/12/2026).
  const proximo = n(p.payable_next_cents);
  const doMes = p.payable_month_cents === undefined ? p.payable_open_cents : p.payable_month_cents;
  const aPagar = proximo > 0
    ? `📤 A pagar neste mês: ${n(doMes) > 0 ? `${brl(doMes)} em aberto` : 'tudo pago'}; ${seVencido(p.payable_overdue_cents, `vencido ${brl(p.payable_overdue_cents)}`)}${em7dias}.`
    : `📤 A pagar: ${brl(p.payable_open_cents)} em aberto; ${seVencido(p.payable_overdue_cents, `vencido ${brl(p.payable_overdue_cents)}`)}${em7dias}.`;
  const lancado = proximo > 0 ? [`🗓️ Já lançado para os próximos meses: ${brl(proximo)} (vence a partir de ${dm(p.payable_next_due)}).`] : [];
  return [
    `📥 A receber: ${brl(r.open_cents)} em aberto; ${vencidoReceber}.`,
    aPagar, ...lancado,
  ];
}

function linhaComprovantes(d: Row): string[] {
  const rec = obj(d.receipts);
  if (n(rec.total) <= 0) return [];
  return [`🧾 ${plural(n(rec.total), 'comprovante aguardando análise', 'comprovantes aguardando análise')}${rec.oldest_at ? ` (o mais antigo de ${dm(rec.oldest_at)})` : ''}.`];
}

function linhaReservas(d: Row): string {
  const res = obj(d.reservations);
  if (n(res.total) <= 0) return '🎾 Hoje: sem reservas.';
  const tipos = Object.entries((res.by_type ?? {}) as Record<string, number>).map(([t, q]) => `${q} ${t.toLowerCase()}`).join(', ');
  return `🎾 Hoje: ${plural(n(res.total), 'reserva', 'reservas')}${tipos ? ` (${tipos})` : ''}.`;
}

/** Assinaturas, acessos e reservas: só no resumo completo. */
function linhasDoDia(d: Row): string[] {
  const assinaturas = lista(d.signatures).slice(0, 3)
    .map((s) => `✍️ «${s.title}»: ${n(s.signed)} de ${n(s.recipients)} assinaram${s.due_at ? `, prazo ${dm(s.due_at)}` : ''}.`);
  const acessos = n(obj(d.access).total);
  const acesso = acessos > 0 ? [`🔑 ${plural(acessos, 'pedido de acesso pendente', 'pedidos de acesso pendentes')}.`] : [];
  return [...assinaturas, ...acesso, linhaReservas(d)];
}

/** Sugestões: só apontam para consultas que o João já faz (nada é executado sem pedido do administrador). */
function linhaDicas(d: Row): string {
  const dicas: string[] = [];
  if (n(obj(d.receivables).overdue_cents) > 0) dicas.push('"a receber e a pagar"');
  if (n(obj(d.receipts).total) > 0) dicas.push('"ver comprovantes"');
  if (n(obj(d.month_dre).result_cents) < 0) dicas.push('"comparativo com o mês passado"');
  return dicas.length ? `💡 Posso detalhar: ${dicas.join(', ')}. É só pedir aqui.` : 'Quer detalhar algo? É só pedir aqui.';
}

export function composeBriefing(name: string, d: Row): string {
  const nome = primeiroNome(name);
  const extras = [...linhaComprovantes(d), ...(d.style === 'curto' ? [] : linhasDoDia(d))];
  return [
    `Bom dia${nome ? `, ${nome}` : ''}! Resumo do clube de ${dm(d.today)}.`, '',
    ...linhasDoCaixa(d), '',
    ...linhasReceberPagar(d),
    ...(extras.length ? ['', ...extras] : []),
    '', linhaDicas(d),
  ].join('\n');
}

const sha256 = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

/** UUID v5-like estável por dia e administrador. */
export async function briefingKey(day: string, profileId: string): Promise<string> {
  const b = (await sha256(`joao-admin-briefing:${day}:${profileId}`)).slice(0, 16);
  b[6] = (b[6] & 15) | 80; b[8] = (b[8] & 63) | 128;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Hora (0-23) em Fortaleza. */
export const fortalezaHour = (now: Date) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Fortaleza', hour: '2-digit', hourCycle: 'h23' }).format(now));
export const fortalezaDay = (now: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Fortaleza', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

export type BriefingSummary = { targets: number; sent: number; skipped: number; failed: number; dry?: { name: string; text: string }[] };

/** Janela de envio: a partir das 08h00 e antes do meio-dia (uma chamada tardia não acorda ninguém no fim da tarde). */
export const BRIEFING_FROM_HOUR = 8;
export const BRIEFING_UNTIL_HOUR = 12;

export async function runAdminBriefing(db: Db, uaz: UazCaller | null, opts: { now?: Date; dryRun?: boolean } = {}): Promise<BriefingSummary> {
  const now = opts.now ?? new Date();
  const out: BriefingSummary = { targets: 0, sent: 0, skipped: 0, failed: 0 };
  const hour = fortalezaHour(now);
  if (!opts.dryRun && (hour < BRIEFING_FROM_HOUR || hour >= BRIEFING_UNTIL_HOUR)) return out;
  const t = await db('conv_svc_admin_briefing_targets', {});
  if (t.error || !Array.isArray(t.data)) return out;
  if (opts.dryRun) out.dry = [];
  const day = fortalezaDay(now);
  for (const target of t.data as { profile_id: string; name: string; conversation_id: string }[]) {
    out.targets += 1;
    const dados = await db('conv_svc_admin_briefing_data', { p_profile: target.profile_id });
    const body = dados.data as { ok?: boolean; data?: Row } | null;
    if (dados.error || !body?.ok || !body.data) { out.failed += 1; continue; }
    const text = composeBriefing(target.name, body.data);
    if (opts.dryRun) { out.dry!.push({ name: target.name, text }); continue; }
    if (!uaz) { out.failed += 1; continue; }
    const q = await db('conv_svc_queue_message', { p_conversation: target.conversation_id, p: { kind: 'text', body: text }, p_author: null,
      p_key: await briefingKey(day, target.profile_id), p_origin: 'ai', p_session: null, p_recipient: null });
    const row = (Array.isArray(q.data) ? q.data[0] : null) as { message_id: string; destination: string; already_sent: boolean } | null;
    if (q.error || !row) { out.failed += 1; continue; }
    if (row.already_sent) { out.skipped += 1; continue; }
    const pedido = buildChatRequest({ action: 'send', number: row.destination, kind: 'text', text });
    const res = pedido ? await uaz(pedido) : { ok: false as const, error: 'INVALID_REQUEST' };
    await db('conv_svc_finish_message', { p_message: row.message_id, p_sent: res.ok,
      p_provider_id: res.ok ? providerIdFrom((res as { body: Record<string, unknown> }).body) : null, p_error: uazError(res) });
    if (res.ok) out.sent += 1; else out.failed += 1;
  }
  return out;
}
