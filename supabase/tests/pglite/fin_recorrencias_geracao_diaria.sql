-- 07/12/2026: dezembro sem o "Custo aplicativo" porque ninguém clicou em "Gerar lançamentos".
-- A rotina diária tem de gerar as recorrências do mês e o abatimento da mensalidade volta a valer.
create temp table u as select fab.usuario('henrique@x.com') as adm, fab.usuario('italo@x.com') as ita;
grant select on u to service_role, authenticated;
insert into public.profiles (id, name, role) select adm, 'Henrique Coelho', 'admin' from u on conflict (id) do update set name = excluded.name, role = excluded.role;
insert into public.profiles (id, name, role, is_active) select ita, 'Ítalo Cangussú', 'admin', true from u on conflict (id) do update set name = excluded.name, role = excluded.role, is_active = true;
insert into public.fin_settings (id, payee_names) values (true, array['Sobral Tenis Clube']) on conflict (id) do update set payee_names = excluded.payee_names;
insert into public.fin_accounts (id, name, kind, active, is_default_receipts, opening_date) values ('00000000-0000-0000-0000-0000000000c1', 'Cora', 'bank', true, true, '2026-01-01');
insert into public.fin_categories (id, name, kind, dre_line, active) values ('00000000-0000-0000-0000-0000000000b2', 'Sistemas', 'expense', 'administrative', true);

create temp table mes as select date_trunc('month', now() at time zone 'America/Fortaleza')::date m, (now() at time zone 'America/Fortaleza')::date hoje;
grant select on mes to service_role, authenticated;

select fab.como('authenticated', (select adm from u));
create temp table plano as select public.fin_create_member_plan(gen_random_uuid(), jsonb_build_object('profile_id', (select ita from u), 'start_on', (select m from mes), 'amount_cents', 40000)) r;
select fab.dono();

-- recorrências que começaram no mês passado, com lançamento só do mês passado (como estava no remoto)
insert into public.fin_recurrences (id, description, category_id, amount_cents, frequency, due_day, due_month_offset, start_month, account_id, active, offset_profile_id)
select '00000000-0000-0000-0000-0000000000e1'::uuid, 'Custo aplicativo', '00000000-0000-0000-0000-0000000000b2'::uuid, 14800, 'monthly', 5, 0, (m - interval '1 month')::date, '00000000-0000-0000-0000-0000000000c1'::uuid, true, ita from mes, u
union all
select '00000000-0000-0000-0000-0000000000e2'::uuid, 'Custo agente de IA', '00000000-0000-0000-0000-0000000000b2'::uuid, 2300, 'monthly', 5, 0, (m - interval '1 month')::date, '00000000-0000-0000-0000-0000000000c1'::uuid, true, ita from mes, u;
select fin_private.generate_recurrences(null, (select (m - interval '1 month')::date from mes));

do $$ begin
  assert (select count(*) from public.fin_entries e, mes where e.recurrence_id is not null and e.competence_date = mes.m) = 0, 'cenário: mês atual sem lançamento';
end $$;

-- a rotina diária
select fin_private.generate_daily((select hoje from mes));

create temp table cob as select c.id from public.fin_member_charges c, mes, u where c.competence_month = mes.m and c.profile_id = u.ita and c.charge_type = 'membership';
grant select on cob to service_role, authenticated;

do $$ begin
  assert (select count(*) from public.fin_entries e, mes where e.recurrence_id is not null and e.competence_date = mes.m) = 2, 'gera as duas despesas do mês';
  assert (select count(*) from public.fin_entries e, mes where e.recurrence_id is not null and e.competence_date = (mes.m + interval '1 month')::date) = 2, 'gera também o mês seguinte';
  assert (select count(*) from cob) = 1, 'gera a mensalidade do mês';
  assert fin_private.member_offset_cents((select id from cob)) = 17100, 'abatimento volta a 148 + 23';
  assert (conv_private.ai_admin_own_membership_hint((select ita from u), 22900, (select hoje from mes))->>'offset_cents')::int = 17100, 'Pix de 229 reconhecido como a mensalidade';
end $$;

-- idempotente: rodar de novo não cria nada
do $$ begin
  assert (fin_private.generate_daily((select hoje from mes))->>'recurrence_entries')::int = 0, 'segunda rodada não gera nada';
end $$;

-- lançamento cancelado não volta
update public.fin_entries set status = 'canceled', canceled_at = now(), cancel_reason = 'teste' where recurrence_id = '00000000-0000-0000-0000-0000000000e2' and competence_date = (select (m + interval '1 month')::date from mes);
do $$ begin
  perform fin_private.generate_daily((select hoje from mes));
  assert (select count(*) from public.fin_entries where recurrence_id = '00000000-0000-0000-0000-0000000000e2' and competence_date = (select (m + interval '1 month')::date from mes) and status <> 'canceled') = 0, 'cancelado não é recriado';
end $$;

-- recorrência desativada não gera
update public.fin_recurrences set active = false where id = '00000000-0000-0000-0000-0000000000e1';
do $$ begin
  assert (fin_private.generate_daily(((select m from mes) + interval '2 month')::date)->>'recurrence_entries')::int = 2, 'a ativa gera mês+2 e mês+3';
  assert (select count(*) from public.fin_entries where recurrence_id = '00000000-0000-0000-0000-0000000000e1' and competence_date > (select (m + interval '1 month')::date from mes)) = 0, 'a desativada não avança';
end $$;
