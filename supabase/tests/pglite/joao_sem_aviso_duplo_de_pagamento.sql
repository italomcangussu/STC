-- Thieslley 03/12: "Recebi! Sua mensalidade ... está registrada como paga" e, um minuto depois, "Pagamento identificado".
create temp table u as select fab.usuario('henrique-ad@x.com') as adm, fab.usuario('socio-ad@x.com') as soc, fab.usuario('julio-ad@x.com') as jul;
grant select on u to service_role, authenticated;
insert into public.profiles (id, name, role) select adm, 'Henrique Coelho', 'admin' from u on conflict (id) do update set name = excluded.name, role = excluded.role;
insert into public.profiles (id, name, role, is_active, phone) select soc, 'Thieslley Soares', 'socio', true, '88999990001' from u on conflict (id) do update set name = excluded.name, role = excluded.role, is_active = true, phone = excluded.phone;
insert into public.profiles (id, name, role, is_active, phone) select jul, 'Júlio César', 'socio', true, '88999990002' from u on conflict (id) do update set name = excluded.name, role = excluded.role, is_active = true, phone = excluded.phone;
insert into public.fin_settings (id, payee_names) values (true, array['Sobral Tenis Clube']) on conflict (id) do update set payee_names = excluded.payee_names;
update public.fin_settings set finance_admin_profile_id = (select adm from u);
insert into public.fin_accounts (id, name, kind, active, is_default_receipts, opening_date) values ('00000000-0000-0000-0000-0000000000c1', 'Cora', 'bank', true, true, '2026-01-01');
insert into public.conv_contacts (id, phone, name, profile_id, link_status) select '00000000-0000-0000-0000-00000000ca01', '558800000981', 'Henrique', adm, 'linked' from u;
insert into public.conv_contacts (id, phone, name, profile_id, link_status) select '00000000-0000-0000-0000-00000000ca02', '558800000982', 'Thieslley', soc, 'linked' from u;
insert into public.conv_conversations (id, kind, contact_id) values ('00000000-0000-0000-0000-00000000da02', 'direct', '00000000-0000-0000-0000-00000000ca02');
-- A automação do remoto (criada pelo painel em 07/10) não vem nas migrations.
insert into public.conv_automations (name, source, status, trigger_type, schedule, objective, definition, message_body, activated_at)
select 'Confirmação de pagamento por comprovante', 'finance_charge', 'active', 'manual', '{}'::jsonb, 'Informar a baixa',
  '{"stage":"member_pendency_paid"}'::jsonb, 'Pagamento identificado, {{nome}}! Recebemos {{pago}}. Saldo em aberto: {{saldo}}. ✅', now()
where not exists (select 1 from public.conv_automations where source = 'finance_charge' and definition->>'stage' = 'member_pendency_paid');
update public.conv_automations set status = 'active' where source = 'finance_charge' and definition->>'stage' = 'member_pendency_paid';

select fab.como('authenticated', (select adm from u));
create temp table plano as select public.fin_create_member_plan(gen_random_uuid(), jsonb_build_object('profile_id', p,
  'start_on', date_trunc('month', now() at time zone 'America/Fortaleza')::date, 'amount_cents', 32000)) r from (select soc p from u union all select jul from u) x;
select public.fin_generate_member_charges(gen_random_uuid(), (r->>'id')::uuid, (now() at time zone 'America/Fortaleza')::date) from plano;
select fab.dono();

insert into public.conv_messages (id, conversation_id, direction, kind, status, origin, sender_contact_id)
values ('00000000-0000-0000-0000-00000000fa01', '00000000-0000-0000-0000-00000000da02', 'inbound', 'image', 'received', 'customer', '00000000-0000-0000-0000-00000000ca02');
insert into fin_private.whatsapp_receipt_intents (id, source_message_id, conversation_id, profile_id, contact_id, original_data)
select '00000000-0000-0000-0000-00000000fa01', '00000000-0000-0000-0000-00000000fa01', '00000000-0000-0000-0000-00000000da02', soc, '00000000-0000-0000-0000-00000000ca02',
  jsonb_build_object('storage_path', 'soc/fa01.jpg', 'file_name', 'pix.jpg', 'content_type', 'image/jpeg', 'size_bytes', 700,
    'content_sha256', repeat('a', 64), 'declared_amount_cents', 32000, 'declared_paid_on', (now() at time zone 'America/Fortaleza')::date::text,
    'ocr_status', 'ok', 'ocr', jsonb_build_object('payee', 'Sobral Tenis Clube', 'amount_cents', 32000, 'paid_on', (now() at time zone 'America/Fortaleza')::date::text,
    'confidence', jsonb_build_object('amount', 'high', 'date', 'high', 'payee', 'high'))) from u;

select fab.como('service_role');
do $$ declare r jsonb := public.conv_svc_receipt_membership_auto('00000000-0000-0000-0000-00000000fa01'); begin
  assert (r->>'applied')::boolean, 'baixa automática: ' || r::text;
end $$;
select fab.dono();
do $$ begin
  assert (select count(*) from public.conv_automation_recipients where dedupe_key = 'fin:member_pendency:paid:00000000-0000-0000-0000-00000000fa01') = 0,
    'o sócio mandou ao João: o João já confirmou, sem aviso automático';
end $$;

-- O aviso continua para quem não falou com o João: a mesma função, chamada para outra submissão, enfileira.
do $$ begin
  assert conv_private.queue_pendency_paid_notice((select jul from u), '00000000-0000-0000-0000-00000000fa01') is not null, 'aviso de pagamento segue funcionando';
end $$;
-- O aviso em si continua funcionando para quem não falou com o João (comprovante encaminhado pelo admin, aplicativo).
do $$ begin
  assert pg_get_functiondef('fin_private.receipt_auto_paid_notice()'::regprocedure) like '%queue_pendency_paid_notice%', 'aviso continua no gatilho';
end $$;
