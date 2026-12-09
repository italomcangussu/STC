-- Renovação do Card Mensal pelo João com aviso: pagamento antigo (> 60 dias), favorecido não lido e valor
-- diferente do comprovante viram aviso na proposta, nunca "Algum dado veio num formato que não entendi".

create temp table u as select fab.usuario('adm-card@x.com') as adm;
insert into public.profiles (id, name, role) select adm, 'Admin Card', 'admin' from u on conflict (id) do update set name = excluded.name, role = excluded.role;
insert into public.conv_contacts (id, phone, name, profile_id, link_status) select '00000000-0000-0000-0000-00000000c701', '558800000701', 'Admin Card', adm, 'linked' from u;
insert into public.conv_conversations (id, kind, contact_id) values ('00000000-0000-0000-0000-00000000d701', 'direct', '00000000-0000-0000-0000-00000000c701');
insert into public.conv_ai_sessions (id, conversation_id, requester_contact_id, expires_at) values
  ('00000000-0000-0000-0000-00000000e701', '00000000-0000-0000-0000-00000000d701', '00000000-0000-0000-0000-00000000c701', now() + interval '1 day');
insert into public.non_socio_students (id, name, plan_type, plan_status, master_expiration_date) values
  ('00000000-0000-0000-0000-000000000b71', 'Erick Souza', 'Card Mensal', 'active', current_date - 30);
insert into public.conv_messages (id, conversation_id, direction, kind, status, origin, sender_contact_id) values
  ('00000000-0000-0000-0000-0000000007a1', '00000000-0000-0000-0000-00000000d701', 'inbound', 'image', 'received', 'customer', '00000000-0000-0000-0000-00000000c701');
insert into public.fin_receipt_submissions (id, profile_id, status, storage_path, file_name, content_type, size_bytes, content_sha256,
  declared_amount_cents, declared_paid_on, ocr_status, ocr, request_id, source, source_message_id)
select '00000000-0000-0000-0000-0000000007f1', adm, 'in_review', 'x/card/c.jpg', 'c.jpg', 'image/jpeg', 100, repeat('c', 64),
  20000, current_date - 70, 'ok', jsonb_build_object('amount_cents', 20000), gen_random_uuid(), 'whatsapp', '00000000-0000-0000-0000-0000000007a1' from u;

do $$
declare r jsonb; w jsonb;
begin
  -- comprovante de 70 dias atrás, sem favorecido lido, e o admin diz R$ 250 (o comprovante mostra R$ 200)
  r := conv_private.ai_student_card_propose('00000000-0000-0000-0000-00000000e701',
    jsonb_build_object('student_id', '00000000-0000-0000-0000-000000000b71', 'amount_cents', 25000));
  assert (r->>'ok')::boolean, 'renovação com aviso vira proposta: ' || r::text;
  w := r->'summary'->'warnings';
  assert w ? 'Não li o favorecido no comprovante.', 'avisa o favorecido não lido: ' || w::text;
  assert w ? 'O comprovante mostra R$ 200,00, diferente do valor informado.', 'avisa o valor diferente: ' || w::text;
  assert w ? 'A data do pagamento é de mais de 60 dias atrás.', 'avisa a data antiga: ' || w::text;

  -- comprovante que não foi lido
  update public.fin_receipt_submissions set ocr_status = 'failed' where id = '00000000-0000-0000-0000-0000000007f1';
  r := conv_private.ai_student_card_propose('00000000-0000-0000-0000-00000000e701',
    jsonb_build_object('student_id', '00000000-0000-0000-0000-000000000b71'));
  assert (r->>'ok')::boolean, 'comprovante ilegível também vira proposta: ' || r::text;
  assert r->'summary'->'warnings' ? 'Não consegui ler o comprovante; confira valor e data com ele.', 'avisa que não leu: ' || r::text;
end $$;
