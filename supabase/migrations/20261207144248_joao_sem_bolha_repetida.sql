-- João não repete a mesma bolha (07/12/2026).
-- Caso Henrique, 02/12: legenda e PDF chegaram em duas mensagens, viraram dois turnos e a mesma proposta saiu duas vezes
-- (18:15:31 e 18:15:38). Antes de mandar, o turno pergunta se a última mensagem da conversa já é do João com o mesmo
-- texto, há menos de 5 minutos. Mensagem da pessoa no meio libera a repetição.
create or replace function public.conv_svc_ai_repeated_bubble(p_conversation uuid, p_body text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select m.origin = 'ai' and m.body = p_body and m.created_at > now() - interval '5 minutes'
    from public.conv_messages m
    where m.conversation_id = p_conversation and m.deleted_at is null and m.origin in ('ai', 'customer', 'staff', 'automation')
    order by m.created_at desc limit 1), false)
$$;
revoke all on function public.conv_svc_ai_repeated_bubble(uuid, text) from public, anon, authenticated;
grant execute on function public.conv_svc_ai_repeated_bubble(uuid, text) to service_role;
