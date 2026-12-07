-- Henrique, 02/12: a mesma proposta saiu duas vezes seguidas.
insert into public.conv_contacts (id, phone, name, link_status) values ('00000000-0000-0000-0000-00000000c901', '558800000901', 'Henrique', 'manual');
insert into public.conv_conversations (id, kind, contact_id) values ('00000000-0000-0000-0000-00000000d901', 'direct', '00000000-0000-0000-0000-00000000c901');
insert into public.conv_messages (conversation_id, direction, origin, kind, body, status, created_at) values
  ('00000000-0000-0000-0000-00000000d901', 'inbound', 'customer', 'text', 'Segue mais um comprovante', 'received', now() - interval '40 seconds'),
  ('00000000-0000-0000-0000-00000000d901', 'outbound', 'ai', 'text', 'Vou lançar a despesa: X. Confirma?', 'sent', now() - interval '10 seconds');
select fab.como('service_role');
do $$ begin
  assert public.conv_svc_ai_repeated_bubble('00000000-0000-0000-0000-00000000d901', 'Vou lançar a despesa: X. Confirma?'), 'mesma bolha agora: repetida';
  assert not public.conv_svc_ai_repeated_bubble('00000000-0000-0000-0000-00000000d901', 'Outro texto'), 'texto diferente sai';
  assert not public.conv_svc_ai_repeated_bubble(gen_random_uuid(), 'Vou lançar a despesa: X. Confirma?'), 'conversa vazia sai';
end $$;
select fab.dono();
insert into public.conv_messages (conversation_id, direction, origin, kind, body, status, created_at) values
  ('00000000-0000-0000-0000-00000000d901', 'inbound', 'customer', 'text', 'Confirma', 'received', now());
select fab.como('service_role');
do $$ begin
  assert not public.conv_svc_ai_repeated_bubble('00000000-0000-0000-0000-00000000d901', 'Vou lançar a despesa: X. Confirma?'), 'pessoa falou no meio: pode repetir';
end $$;
