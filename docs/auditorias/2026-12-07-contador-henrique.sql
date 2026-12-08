-- 07/12/2026 — pendência na conversa do Henrique.
-- 15:03 ele mandou o comprovante do contador (R$ 180,00, José Tiago Freitas Junior, 07/12; intenção 17f0f12c) e pediu
-- "favor dar baixa"; o João fez piada e respondeu "Fechou, mensalidade do contador" sem dar baixa. A conta "Contador"
-- de 12/2026 (R$ 180,00, venc. 05/12) seguia pendente. Baixa pelo mesmo fin_pay_entry da confirmação do João (conta Cora,
-- data do Pix), em nome do Ítalo, e o comprovante anexado à conta.
-- 15:00 o PDF da internet chegou duas vezes; a primeira cópia (001fc1ac) ficou aguardando finalidade: cancelada.
begin;
select set_config('request.jwt.claims', '{"sub":"a585c738-98cc-45bf-a80a-e555f9cc16e3","role":"authenticated"}', true),
       set_config('request.jwt.claim.sub', 'a585c738-98cc-45bf-a80a-e555f9cc16e3', true);
select public.fin_pay_entry('6f1b7e1e-2c1a-4f3e-9a51-0c0ddc0a0712', '90bed5e2-fd2e-408c-bb04-21a21b3635d5', 1, jsonb_build_object(
  'amount_cents', 18000, 'paid_on', '2026-12-07', 'account_id', 'fd47ea74-dc76-4c80-b2a6-6fa5eb520465', 'settle', true,
  'note', 'Comprovante pelo WhatsApp: Contador (Henrique, 07/12)'));
select conv_private.attach_receipt_to_entry('17f0f12c-30b7-489e-b8b7-1a8d790640b4', '90bed5e2-fd2e-408c-bb04-21a21b3635d5', 'cf21f409-4afa-426f-9f3b-9a2036b1f5ae');
update fin_private.whatsapp_receipt_intents set status = 'canceled', purpose_detail = 'Cópia repetida do comprovante da internet (69417854)', updated_at = now()
 where id = '001fc1ac-c0ca-40ad-ae82-555e78570900' and status = 'awaiting_purpose';
select e.status, e.settled_on, (select count(*) from public.fin_attachments a where a.entry_id = e.id) anexos,
  (select status from fin_private.whatsapp_receipt_intents where id = '17f0f12c-30b7-489e-b8b7-1a8d790640b4') contador,
  (select status from fin_private.whatsapp_receipt_intents where id = '001fc1ac-c0ca-40ad-ae82-555e78570900') copia
from public.fin_entries e where e.id = '90bed5e2-fd2e-408c-bb04-21a21b3635d5';
rollback;
