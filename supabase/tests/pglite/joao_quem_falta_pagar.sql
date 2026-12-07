-- 05/12/2026: "Quem falta pagar a mensalidade de dezembro?" → "Ninguém vencido" (5 em aberto, vencimento dia 7);
-- ficha "Júlio pagou?" → "Em aberto R$ 0,00"; Hermeson com a mensalidade do mês cancelada aparecia "em dia".
create temp table u as select fab.usuario('adm-qf@x.com') as adm, fab.usuario('bru-qf@x.com') as bru, fab.usuario('atr-qf@x.com') as atr, fab.usuario('her-qf@x.com') as her;
grant select on u to service_role, authenticated;
insert into public.profiles (id, name, role) select adm, 'Henrique Coelho', 'admin' from u on conflict (id) do update set name = excluded.name, role = excluded.role;
insert into public.profiles (id, name, role, is_active) select bru, 'Júlio César', 'socio', true from u on conflict (id) do update set name = excluded.name, role = excluded.role, is_active = true;
insert into public.profiles (id, name, role, is_active) select atr, 'Atrasado Silva', 'socio', true from u on conflict (id) do update set name = excluded.name, role = excluded.role, is_active = true;
insert into public.profiles (id, name, role, is_active) select her, 'Hermeson Veras', 'admin', true from u on conflict (id) do update set name = excluded.name, role = excluded.role, is_active = true;
insert into public.fin_settings (id, payee_names) values (true, array['Sobral Tenis Clube']) on conflict (id) do update set payee_names = excluded.payee_names;
insert into public.conv_contacts (id, phone, name, profile_id, link_status) select '00000000-0000-0000-0000-00000000c801', '558800000801', 'Henrique', adm, 'linked' from u;
insert into public.conv_conversations (id, kind, contact_id) values ('00000000-0000-0000-0000-00000000d801', 'direct', '00000000-0000-0000-0000-00000000c801');
insert into public.conv_ai_sessions (id, conversation_id, requester_contact_id, expires_at) values
  ('00000000-0000-0000-0000-00000000e801', '00000000-0000-0000-0000-00000000d801', '00000000-0000-0000-0000-00000000c801', now() + interval '1 hour');

create temp table mes as select date_trunc('month', now() at time zone 'America/Fortaleza')::date m, (now() at time zone 'America/Fortaleza')::date hoje;
grant select on mes to service_role, authenticated;

select fab.como('authenticated', (select adm from u));
create temp table plano as select public.fin_create_member_plan(gen_random_uuid(), jsonb_build_object('profile_id', p, 'start_on', (select m from mes), 'amount_cents', 40000)) r
  from (select bru p from u union all select atr from u union all select her from u) x;
select public.fin_generate_member_charges(gen_random_uuid(), (r->>'id')::uuid, (select hoje from mes)) from plano;
select fab.dono();

-- Júlio: vence daqui a 10 dias; Atrasado: venceu há 3 dias; Hermeson: cancelada.
update public.fin_member_charges c set due_date = (select hoje from mes) + 10 from u where c.profile_id = u.bru;
update public.fin_member_charges c set due_date = (select hoje from mes) - 3 from u where c.profile_id = u.atr;
update public.fin_member_charges c set status = 'canceled', canceled_at = now(), cancel_reason = 'Inserido errado' from u where c.profile_id = u.her;

select fab.como('service_role');
do $$
declare r jsonb := public.conv_svc_ai_admin_read_more('00000000-0000-0000-0000-00000000e801', 'inadimplentes', '{}'::jsonb);
begin
  assert (r->>'ok')::boolean, 'leitura ok: ' || r::text;
  assert (r->'data'->>'members')::int = 1 and r->'data'->'items'->0->>'name' = 'Atrasado Silva', 'vencidas: só o atrasado ' || r::text;
  assert (r->'data'->>'upcoming_members')::int = 1 and r->'data'->'upcoming'->0->>'name' = 'Júlio César', 'a vencer: o Júlio ' || r::text;
  assert (r->'data'->'upcoming'->0->>'total_cents')::bigint = 40000, 'valor a vencer 400';
  assert not (r->'data'->'upcoming')::text like '%Hermeson%', 'cancelada não entra';
end $$;

do $$
declare j jsonb := public.conv_svc_ai_admin_read_more('00000000-0000-0000-0000-00000000e801', 'socio_ficha', jsonb_build_object('profile_id', (select bru from u)));
declare h jsonb := public.conv_svc_ai_admin_read_more('00000000-0000-0000-0000-00000000e801', 'socio_ficha', jsonb_build_object('profile_id', (select her from u)));
begin
  assert (j->'data'->>'open_cents')::bigint = 40000, 'ficha do Júlio mostra os 400 em aberto: ' || j::text;
  assert j->'data'->>'month_status' = 'open', 'mês em aberto';
  assert h->'data'->>'month_status' = 'canceled', 'ficha do Hermeson acusa a cancelada: ' || h::text;
  assert (h->'data'->>'open_cents')::bigint = 0, 'cancelada não soma';
end $$;
