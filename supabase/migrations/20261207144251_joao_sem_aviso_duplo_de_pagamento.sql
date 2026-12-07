-- Sem confirmação dupla do pagamento (07/12/2026).
-- Quando o próprio sócio manda o comprovante ao João e a baixa sai na conversa, o João já responde "Recebi! Sua
-- mensalidade ... está registrada como paga" (com o abatimento, se houver). O aviso automático "Pagamento identificado"
-- chegava logo depois com a mesma notícia (Thieslley 03/12, Henrique 04/12, todos os sócios desde novembro).
-- Continua saindo quando quem mandou não é o pagador (admin encaminhou o comprovante do sócio, caso Júlio 05/12) e nos
-- comprovantes do aplicativo. A submissão do João usa o id da intenção do WhatsApp.
create or replace function fin_private.receipt_auto_paid_notice()
returns trigger language plpgsql security definer set search_path = '' as $function$
begin
  if new.status='approved'
     and old.status is distinct from 'approved'
     and (new.source='whatsapp' or coalesce(new.decision_reason,'') like 'Baixa automática:%')
     and not exists (select 1 from fin_private.whatsapp_receipt_intents i where i.id = new.id and i.profile_id = new.profile_id) then
    perform conv_private.queue_pendency_paid_notice(new.profile_id,new.id);
  end if;
  return new;
end $function$;
