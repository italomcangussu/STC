-- 07/12/2026 — mensalidades de dezembro que o João não baixou.
-- Hermeson Veras: a cobrança 12/2026 foi gerada cedo (07/10) e cancelada à mão em 10/10 ("Inserido errado"), antes da
--   migration 20261010112046, que estaciona essas cobranças com o marcador COMPETENCE_GENERATED_EARLY_20261010 e as reabre no
--   mês. Sem o marcador, a de 01/12 não nasceu. Ele pagou R$ 320 em 05/12 (intenção 979561ec, awaiting_purpose).
-- Tiago Gomes: Pix de R$ 320 em 07/12 com "Mensalidade desse mês"; "desse mes" foi lido como outro sócio e a intenção
--   269ba3c1 foi escalada ao financeiro. Volta a aguardar finalidade e passa pela mesma baixa automática do João.
-- Henrique reenviou o comprovante do Hermeson em 05/12 (intenção f4b235d0): duplicado, cancelada.
begin;
select set_config('request.jwt.claims', '{"role":"service_role"}', true), set_config('request.jwt.claim.role', 'service_role', true);

update public.fin_member_charges set cancel_reason = 'COMPETENCE_GENERATED_EARLY_20261010'
 where id = '110a32d8-063a-4a0e-bef2-e63bc87688ab' and status = 'canceled';
select fin_private.generate_charges(plan_id, fin_private.today()) from public.fin_member_charges where id = '110a32d8-063a-4a0e-bef2-e63bc87688ab';
select 'hermeson' quem, public.conv_svc_receipt_membership_auto('979561ec-ea9b-45d4-8a63-5f6dad98c6de', '{"month":"2026-12-01","purpose_kind":"membership"}'::jsonb) r;

update fin_private.whatsapp_receipt_intents set status = 'awaiting_purpose', purpose_kind = null, purpose_detail = null, escalated_to = null, escalated_at = null, updated_at = now()
 where id = '269ba3c1-fbf9-4839-ba79-6fc44b69c8d3' and status = 'escalated';
select 'tiago' quem, public.conv_svc_receipt_membership_auto('269ba3c1-fbf9-4839-ba79-6fc44b69c8d3', '{"month":"2026-12-01","purpose_kind":"membership"}'::jsonb) r;

update fin_private.whatsapp_receipt_intents set status = 'canceled', updated_at = now()
 where id = 'f4b235d0-29d3-4637-9533-7ddb40d4fd6e' and status = 'awaiting_purpose';

select p.name, c.status from public.fin_member_charges c join public.profiles p on p.id = c.profile_id
 where c.competence_month = '2026-12-01' and c.charge_type = 'membership' and p.name in ('Hermeson Veras', 'Tiago Gomes');
rollback;
