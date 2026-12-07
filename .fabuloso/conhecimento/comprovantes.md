# Comprovantes e mensalidades — João

Atualizado em 04/11/2026. Publicado no projeto agentes N8N (`smztsayzldjmkzmufqcz`), organização `bkkdufqmfuxobyahvhjx`, pelo plugin Supabase. Commit/push locais pendentes: .git sem escrita nesta sessão.

## Fluxo e decisões
- `receiptContext.ts`: assunto recente, titular, competência declarada e contexto limitado ao arquivo. Declarações do remetente prevalecem sobre perguntas do agente; lista genérica de opções não define finalidade. Mais de uma finalidade exige esclarecer.
- `receiptIntent.ts`: finalidade exclusiva. Mensalidade nunca tenta inscrição como segunda opção. Sem finalidade, pergunta. Uma explicação posterior da competência pode retomar a baixa; pedido de outro assunto não a dispara. Nome explícito e competência em mensagens separadas preservam titularidade dentro do comprovante atual.
- `turnShortcuts.ts`: mídia com legenda e arquivo seguido de texto na mesma rajada consultam o stage do arquivo pendente, em vez de usar comprovante anterior. Admin só usa baixa própria com indicação de titularidade.
- `receiptForward.ts`: resultado e motivo do banco determinam a resposta. Divergência, duplicado e leitura incerta recebem instrução específica. Erro de RPC não vira confirmação de pagamento.
- `financeReceiptOcr.ts`: agendamento, cancelamento e processamento não são pagamento concluído; preserva apenas campos estruturados. Mantém os formatos bancários já cobertos por testes.

## Banco
Migration `20261104091056_joao_receipt_evidence.sql`, sem backfill e sem exclusão de dados.
- Novo overload `conv_svc_receipt_membership_auto(uuid,jsonb)`, restrito a service_role, com `month` e `purpose_kind`. Assinatura antiga UUID mantida como wrapper com as mesmas guardas.
- Exige OCR ok, valor/data com confiança alta, coerência entre declarado e OCR e data não futura. Não inventa a data do pagamento.
- Competência explícita filtra a cobrança antes de comparar o valor. Sem competência, mais de uma cobrança compatível é ambiguidade; não prioriza automaticamente o mês atual.
- Favorecido aceita nome cadastrado ou CNPJ compatível com a chave Pix configurada, reutilizando a regra financeira existente. O OCR não usa o CNPJ do pagador como favorecido.
- Retorna a competência realmente paga e a registra no detalhe da intenção.
- Travas por perfil, hash e identificador serializam chamadas automáticas. Mesmo identificador de transação em arquivos distintos é duplicado.
- Inserção da submissão e aprovação ficam na mesma subtransação. Falha de aprovação desfaz ambas, preservando a intenção pendente.
- Reconcilia documento e cobrança; não consulta o extrato do banco.

## Verificação
- Regressão ampla final: 708 testes em 53 arquivos passaram. Após a última guarda adicional para administradores sem finalidade, os 123 testes afetados passaram; Deno check também passou.
- 24 arquivos SQL passaram em PGlite, incluindo novo teste `joao_receipt_evidence.sql`: ambiguidade, competência atrasada, confiança, data futura, agendamento, duplicidade por transação e permissões negativas.
- Build passou. Deno check dos módulos receiptIntent e turnShortcuts passou.
- Typecheck geral ainda tem erros anteriores em humor.test.ts (global Deno ausente no tsc) e turn.ts (inferência de ChatMessage.role). Não foram atribuídos a esta mudança.
- Não houve avaliação com modelo real nem medição de custo/queda de erros em produção. O plugin permitiu investigar os registros reais após a identificação da conta correta.

## Incidentes reais e publicação
- Thieslley, 04/11: administrador/sócio enviou arquivo e informou nome, valor e mês em mensagens separadas. A intenção existia em awaiting_purpose, mas o agente dizia que não havia comprovante pendente. Reproduzido: reconhecer nome sem preposição, preservar titularidade entre mensagens e encaminhar a própria mensalidade com leitura incerta ao financeiro, usando o arquivo guardado e sem quitação automática.
- Também foram observadas baixas automáticas antigas com confiança baixa no valor; a nova guarda exige confiança alta. Isso é um risco confirmado no fluxo anterior, não prova de que esses pagamentos estivessem incorretos.
- Migration aplicada: `20261104091056_joao_receipt_evidence.sql` (versão real atribuída pelo Supabase; arquivo local renomeado para coincidir).
- Funções publicadas: `whatsapp-webhook` v117 e `finance-receipt-whatsapp` v14. Ambas ACTIVE, configuração de autenticação anterior preservada.
- Verificação SQL publicada: confiança alta aceita; agendamento/confiança baixa recusados; service_role autorizado; anon/authenticated sem execução.
- Advisor de segurança: oito avisos anteriores; nenhum referente às funções novas desta tarefa.
- Não foram alteradas cobranças históricas, reprocessadas intenções antigas ou enviadas mensagens manualmente durante a investigação.

- Proteção final: arquivo do administrador sem finalidade explícita não tenta quitar inscrição de campeonato por valor. Caso reproduzido em teste antes da correção; webhook republicado na versão 117.

## Pendências
- Commit e push dos arquivos da tarefa quando .git estiver gravável. Não incluir supabase/.temp/cli-latest nem .codex, que já estavam alterados.
- Sincronizar com main remota antes de commitar; módulos publicados foram comparados com HEAD e os arquivos não afetados da versão remota foram preservados no pacote.
- Regenerar mapa completo de schema/base quando a conexão direta funcionar; a migration aplicada e o registro de entregas já estão disponíveis.
- Typecheck global e avaliação com o modelo real permanecem pendentes conforme observações acima.

A credencial de .env.local foi carregada sem exposição, mas o acesso direto falhou em DNS. A conexão pelo plugin Supabase funcionou por `link_6ab980ea43348191889ff9429865af6f`, confirmado pela organização e pelo projeto.

## Abatimento de despesas na mensalidade (04/11/2026)
- Caso: o sócio Ítalo Cangussú (admin, profile a585c738…) paga a mensalidade (R$ 400) já descontando "Custo aplicativo" (R$ 148/mês) e, desde 11/2026, "Custo agente de IA" (R$ 23/mês). O Pix dele vem líquido (R$ 229) e isso é o esperado.
- Banco (`20261104140904_mensalidade_abatimento_despesas.sql`, aplicada no remoto pela API de migrations com `SUPABASE_ACCESS_TOKEN`): coluna `fin_recurrences.offset_profile_id` → profiles. Em `fin_private`: `member_offsets`/`member_offset_cents` (despesas pendentes da mesma competência ligadas ao sócio), `settle_member_offsets` (paga as despesas) e `member_offset_plan` (recorrências ativas abatidas).
- `fin_approve_receipt`: se valor alocado + abatimento = saldo da mensalidade, quita a mensalidade cheia e paga as despesas na mesma conta e data (saldo líquido da conta = Pix; DRE com receita 400 e despesas 171). Vale para baixa automática, aprovação pelo WhatsApp e painel; retorna `offset_cents`.
- `conv_svc_receipt_membership_auto` aceita Pix cheio OU líquido; `AMOUNT_MISMATCH` devolve o valor líquido; retorno ganha `offset_cents` e `offset_items`. `socio_ficha` (`ai_admin_read_more`) ganha `data.offsets`; a proposta `fin_receipt_approve` ganha `offset_cents/offset_items` (`conv_private.receipt_proposal_offsets`).
- TS (`_shared/aiAgent`): `receiptForward.ts` (offsetNote na baixa e no aviso ao financeiro), `adminReads.ts` (linha "Abatido da mensalidade todo mês"), `adminMessagesFin.ts` (proposta cita o abatimento).
- Dados: "Custo aplicativo" ligada ao Ítalo; criada recorrência "Custo agente de IA" R$ 23 (mesma categoria/conta, dia 5, início 2026-11-01). Outubro ficou como estava (lançado cheio pela planilha).
- Testes: PGlite `mensalidade_abatimento_despesas.sql` 25/25; `mensalidadeAbatimento.test.ts` e 91 testes afetados passaram; deno check ok. Deploy: `whatsapp-webhook` v119 (verify_jwt false preservado).
- Pendências: o painel (formulário de recorrência) não mostra nem edita `offset_profile_id`; só por SQL. O papel de leitura do script não executa funções `fin_private` (permissão revogada, esperado).

## Comprovante do admin que também é sócio (04/11/2026)
- Caso real: Ítalo mandou só a imagem de R$ 229; o João perguntou do Card, ele respondeu "É a mensalidade de novembro", o modelo pediu confirmação e no "Confirmo" disse que não registrou nada.
- Banco (`20261104180000_joao_comprovante_mensalidade_propria_admin.sql`, aplicada no remoto): `conv_private.ai_admin_own_membership_hint(admin, amount, paid_on)` devolve `{competence_month, total_due_cents, offset_cents}` quando exatamente UMA mensalidade em aberto do admin bate com o valor cheio ou líquido (com abatimento). `conv_svc_ai_admin_receipt` passa a devolver `own_membership` quando o favorecido está ok, o arquivo é inédito (staged) e não duplicado.
- TS (`_shared/aiAgent`): `studentCard.ts::receiptReceivedMessage`, com `own_membership` e assunto nulo ou mensalidade, pergunta "É a sua mensalidade de MM/AAAA? Se for, responde "sim" que eu dou baixa." no lugar da pergunta do Card. `receiptContext.ts`: `OWN_MEMBERSHIP_QUESTION` e `confirmedOwnMembershipMonth(transcript)` (o "sim" logo após a pergunta devolve o mês). `turnShortcuts.ts::adminOwnMembership` aceita esse "sim" e também "é a mensalidade de novembro" sem citar outro sócio quando o valor bate com a mensalidade dele (`ownMembershipReference` + `ownMembershipHint`).
- Testes: `__tests__/conversations/joaoAdminMensalidadePropria.test.ts` e `supabase/tests/pglite/mensalidade_abatimento_despesas.sql`. Deploy: `whatsapp-webhook`.

## Segunda leitura por IA e finalidade pelo sentido (04/11/2026)
- Caso: comprovante da mensalidade R$ 320 do Diego (04/11); o OCR leu com confiança baixa e pegou "Pagador" como favorecido no PDF. Intents b630dce4 e 55540027 seguem `awaiting_purpose`, não reprocessados.
- `_shared/receiptVision.ts` (usado em `finance-receipt-whatsapp/index.ts` via `withSecondRead`): quando amount/date/payee não vêm 'high', ou o favorecido é um rótulo como "Pagador", a IA de visão (`STC_AI_API_KEY`, modelo `STC_RECEIPT_VISION_MODEL`, padrão `openai/gpt-6-luna`; PDF como part `file`, imagem como `image_url`) lê o mesmo arquivo. `mergeVision` por campo: concordam → high; OCR ausente/duvidoso e IA leu → vale a IA (high); OCR high e IA discorda → fica o OCR rebaixado a low; `completed=false` → `payment_status` 'pending'. Marca `ai_checked:true`. Falha da IA não muda nada. A baixa segue conferida no banco (valor exato, favorecido, duplicado).
- `financeReceiptOcr.ts::validPayee` rejeita rótulos de pagador.
- Finalidade pelo sentido: `_shared/aiAgent/receiptPurposeAi.ts::ownMembershipVerdict` (own/not_own/unclear/unrelated) é usado em `turnShortcuts.ts` quando o valor do comprovante do admin bate com a própria mensalidade em aberto e a conversa não diz "mensalidade". `unclear` → o João pergunta "É a sua mensalidade de MM/AAAA? Se for, me confirma que eu dou baixa..." sem afirmar.
- `receiptIntent.ts::replyIntent` (yes/no/other): a confirmação da proposta "Vou classificar o comprovante..." aceita qualquer forma de concordar ("fechado", "pode", 👍), não só "confirmo"; só vale quando a última mensagem do João é a proposta.
- Regra: o João nunca afirma finalidade com dúvida; pergunta. Nenhuma ação depende de palavra exata.
- Testes: `__tests__/finance/receiptVision.test.ts`, `__tests__/conversations/receiptConfirmSentido.test.ts`, bloco do veredito em `joaoAdminMensalidadePropria.test.ts`. Deploy: `whatsapp-webhook` e `finance-receipt-whatsapp`; sem migration.

## Mensalidade de quem fala (04/11/2026)
- Pergunta do tipo "qual o pix da mensalidade?" / "valor?" no privado era respondida com "Ainda não registrei nada. Me diga o que falta..." (fallback de `decide.ts::plain()`, que aparece quando o modelo não tem o dado e tenta afirmar sucesso). Causa: `conv_svc_ai_financial_context` só trazia pendências avulsas de sócio, nunca a mensalidade de quem fala. Dado ausente no contexto é a causa típica desse fallback.
- RPC `public.conv_svc_ai_my_membership(p_session uuid) → jsonb` (migration `20261104200000`; só service_role, security definer, stable): só conversa direct, contato linked/manual, perfil socio/admin ativo, sem delegação (assessor de professor não vê). Devolve mensalidades (`charge_type='membership'`, competência até o mês atual) em aberto/parcial e a última paga: `competence_month`, `due_date`, `status`, `total_due_cents`, `offset_cents` (`fin_private.member_offset_cents`), `to_pay_cents` (total devido menos abatimento; 0 se paga).
- `turnContext.loadTurnContext` carrega `ctx.my_membership` só fora de grupo. `promptAdmin.myMembershipText(ctx)` (chamada dentro de `financialContextText`) escreve o bloco "MENSALIDADE DE QUEM FALA": "MM/AAAA: EM ABERTO | vence DD/MM/AAAA | valor a pagar R$ X (já com o abatimento de R$ Y)" ou "MM/AAAA: PAGA". Vazio em grupo.
- Testes: `supabase/tests/pglite/joao_minha_mensalidade.sql`, `__tests__/conversations/joaoMyMembership.test.ts`.

## Comprovante já usado não vira pendência nova (04/11/2026)
- Caso: em 03/11 o Marcelo Sampieri reenviou o mesmo PDF do Pix de 28/10, que já tinha pago a inscrição do Serra e Sertão (intenção confirmada + `fin_entries` do campeonato, sem `fin_receipt_submissions`). Disse "mensalidade", o valor não bateu e `conv_svc_receipt_escalate` criou uma submissão nova "em análise", porque só procurava duplicado em `fin_receipt_submissions`.
- Regra: `fin_private.receipt_prior_use(intent)` acusa uso anterior do mesmo arquivo (sha256) OU do mesmo identificador Pix normalizado, em intenções confirmed/escalated/needs_review e submissões submitted/in_review/approved, só se o uso for ANTERIOR à intenção. `conv_svc_receipt_escalate` chama isso antes de repassar: reenvio → intenção 'canceled' e retorno `{ok:false, code:'DUPLICATE', used_for, used_on}`.
- João: `receiptIntent.ts::alreadyUsedMessage` (action `receipt_already_used`, entrega firme em `turnShortcuts` DONE) diz onde e quando foi usado e pede o comprovante novo; não repassa ao financeiro.
- Migration `20261104210000_joao_comprovante_ja_usado.sql` também rejeitou as submissões presas por esse buraco (só a do Marcelo), em nome de quem recebeu o repasse, com motivo. Testes: `supabase/tests/pglite/joao_comprovante_ja_usado.sql`, `__tests__/conversations/receiptForward.test.ts`. Deploy: `whatsapp-webhook` v123 (verify_jwt false).
- Pendência: o fluxo antigo sem financeiro configurado (`conv_svc_receipt_purpose`) ainda não acusa reenvio; o João só percebe o reenvio depois que a pessoa diz a finalidade, não na chegada do arquivo.

## Despesas recorrentes geradas todo dia (07/12/2026)
- Caso: o Pix de R$ 229 do Ítalo (07/12) não foi reconhecido como mensalidade de 12/2026. O "Custo aplicativo" de dezembro não existia: os lançamentos de recorrência só nasciam ao salvar a recorrência ou no botão "Gerar lançamentos" (aba Recorrências), e o cron diário gerava só mensalidades. O abatimento caiu para R$ 23 (só a IA, criada à mão pela migration de 04/11) e o líquido esperado virou R$ 377. Aluguel, contador, internet, administrador e k-lanche também estavam sem dezembro.
- Dados: `fin_private.generate_recurrences(null, null)` rodado no remoto em 07/12 (13 lançamentos: 12/2026 e 01/2027). A intenção 903fc86c (R$ 229, awaiting_purpose) fica para o Ítalo dizer que é a mensalidade.
- Banco (`20261207135043_fin_recorrencias_geracao_diaria.sql`, aplicada): `fin_private.generate_daily(date)` gera as recorrências até o fim do mês seguinte e depois as mensalidades; o cron `fin-generate-member-charges` (09:00 UTC) chama ela. Lançamento cancelado não volta (não há delete em `fin_entries`); recorrência inativa não avança.
- Teste: `supabase/tests/pglite/fin_recorrencias_geracao_diaria.sql`.

## Revisão das conversas dos admins (07/12/2026)
- **"Mensalidade desse mês" virava outro sócio** (Tiago Gomes, 07/12): `receiptContext.ts::namedOwner` lia "desse mes" como titular → `membershipIsForAnother` → finalidade 'other' → repasse ao financeiro em vez da baixa. Tempo e situação ("desse/deste mês", "do mês atual", "atual", "agora", "atrasada", "ok", "referente a") são descartados antes de achar o nome (`NOT_A_NAME`). Teste: `receiptSafety.test.ts`.
- **Hermeson sem mensalidade de 12/2026**: a cobrança gerada cedo (07/10) foi cancelada à mão em 10/10 ("Inserido errado"), três horas antes da migration `20261010112046`, cujo marcador `COMPETENCE_GENERATED_EARLY_20261010` reabre cobrança estacionada. Sem o marcador, o gerador não recria (conflito plano+competência). Correção de dados: `docs/auditorias/2026-12-07-mensalidades-dezembro-travadas.sql` (marcador + `generate_charges` + `conv_svc_receipt_membership_auto` para Hermeson e Tiago; reenvio do Henrique cancelado).
- **"Quem falta pagar?" e ficha** (migration `20261207144246_joao_quem_falta_pagar.sql`): `ai_admin_read_more` `inadimplentes` devolve também `upcoming` (mensalidade do mês em aberto ainda no prazo, `display_status` forecast/open/partial); `socio_ficha` conta forecast em `open_cents` e devolve `month`/`month_status` (paid/open/canceled/none). `adminReads.ts` escreve "Ainda não pagaram a mensalidade de MM/AAAA..." e "- Mensalidade de MM/AAAA: PAGA | EM ABERTO | CANCELADA no sistema | NÃO EXISTE"; "em dia" virou "sem nada vencido". Testes: `joao_quem_falta_pagar.sql`, `joaoQuemFaltaPagar.test.ts`.
- **"Confirmado" ignorado** (Henrique, 05/12, aprovação do comprovante do Júlio): o modelo devolveu vazio sem `customer_confirmed` → `decide.ts` "Não entendi bem". `turnAnswerGuards.ts::acceptOpenAdminProposal` (chamado em `serverOverrides`): proposta de admin aberta (`isAdminProposalAction`) + fala que é só aceite (`isPureYes`: sim, confirmo, confirmado, "confirmo o pagamento", ok, 👍…) = aceite; o banco confere em `conv_svc_ai_confirm`. Não vale em grupo nem com recusa. Teste: `joaoAceiteAdmin.test.ts`. Não houve trace da resposta crua do modelo para reproduzir.
- **Bolha repetida** (Henrique, 02/12: legenda e PDF = dois turnos = mesma proposta duas vezes): `public.conv_svc_ai_repeated_bubble(conversa, texto)` (migration `20261207144248`) diz se a última mensagem da conversa é do João com o mesmo texto há < 5 min; `turnDelivery.ts::entregar` pula a bolha (falha na conferência não cala). Testes: `joao_sem_bolha_repetida.sql`, `firmDelivery.test.ts`.
- **Confirmação dupla** ("Recebi! ... paga" do João + "Pagamento identificado" da automação): `fin_private.receipt_auto_paid_notice` (migration `20261207144251`) não enfileira o aviso quando a submissão é a intenção do próprio pagador (`whatsapp_receipt_intents.id = submission.id` e mesmo perfil). Continua para comprovante encaminhado pelo admin (caso Júlio) e do aplicativo. A automação `member_pendency_paid` não está nas migrations (criada pelo painel em 07/10); o teste PGlite cria uma. Teste: `joao_sem_aviso_duplo_de_pagamento.sql`.
- **Lista cortada** (categorias em duas bolhas): `cadence.ts::cutPoint` prefere fim de frase forte a vírgula e não corta dentro de parênteses (corta antes deles). Teste: `cadenciaParenteses.test.ts`.
- Falhas anteriores e alheias, iguais com e sem estas mudanças: `aiAdminStudentCard` ("lê o comprovante, propõe..."), `sql/automations` (teto por contato) e `sql/topics` (expiração da sessão).
