-- Despesas recorrentes geradas todo dia (07/12/2026).
-- Antes, os lançamentos de uma recorrência só nasciam ao salvá-la ou no botão "Gerar lançamentos"
-- da aba Recorrências. Ninguém clicou em dezembro: faltou o "Custo aplicativo" de 12/2026, o
-- abatimento da mensalidade do Ítalo caiu de R$ 171 para R$ 23 e o Pix líquido de R$ 229 deixou de
-- ser reconhecido como a mensalidade dele. Aluguel, contador etc. também ficaram fora do DRE do mês.
-- Agora a rotina diária das mensalidades também gera as recorrências (até o fim do mês seguinte,
-- idempotente pelo índice único recorrência+competência; lançamento cancelado continua na tabela e
-- não é recriado).

create or replace function fin_private.generate_daily(p_today date default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_today date := coalesce(p_today, fin_private.today()); v_rec integer;
begin
  -- recorrências primeiro: a mensalidade do mês já encontra as despesas que abatem dela
  v_rec := fin_private.generate_recurrences(null, (v_today + interval '1 month')::date);
  perform fin_private.generate_charges(null, v_today);
  return jsonb_build_object('recurrence_entries', v_rec);
end $$;

revoke all on function fin_private.generate_daily(date) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_namespace where nspname='cron') then
    perform cron.unschedule(jobid) from cron.job where jobname='fin-generate-member-charges';
    perform cron.schedule('fin-generate-member-charges','0 9 * * *',
      'select fin_private.generate_daily(fin_private.today())');
  end if;
end $$;
