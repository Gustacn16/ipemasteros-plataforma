# Módulo: WhatsApp

## Objetivo
Conectar os números de WhatsApp da escola e dos vendedores ao IPEMaster OS e guardar o que acontece nos grupos e nas conversas. A entrega 1 criou o motor de conexão (projeto à parte, `motor-whatsapp/`, com a Baileys) e a tela de números com o QR. A entrega 2a captura grupos, contatos e mensagens e mostra as telas Grupos e Conversas. A entrega 3 faz o resumo diário dos grupos com IA, a entrega 4 mede os tempos de resposta e o tempo da CS e a entrega 5 avalia com IA as conversas de leads e alunos. O disparo vem nas próximas entregas.

## Entidades
| Entidade | Campos principais |
|---|---|
| `NumeroWhatsapp` | id, nome, finalidade (`escola`/`vendedor`), usuarioId? (dono; só vendedor), telefone?, situacao (`desconectado`/`aguardando_qr`/`conectado`/`erro`), qrAtual?, qrEm?, conectadoEm?, ultimoSinalEm?, erro?, time (`TimeNumeroWhatsapp`: `cs`/`paciente_modelo`/`comercial`/`outro`, padrão `outro`), timeDesde? (quando a gestão mudou o time), excluidoEm |
| `ComandoWhatsapp` | id, numeroId, tipo (`conectar`/`desconectar`), situacao (`pendente`/`em_andamento`/`concluido`/`falhou`), tentativas |
| `ContatoWhatsapp` | id, telefone? (chave canônica com o 9, única), lid? (único), nomeExibido?, alunoId?, usuarioId? |
| `ConversaWhatsapp` | id, jid, tipo (`grupo`/`individual`), chaveGrupo? (= jid nos grupos, único), numeroId? (só individuais), nome?, contatoId?, turmaId?, numeroEnvioId? (sem uso ainda), categoria (padrão `outro`; `pessoal` descarta), monitorada, provisoriaAte?, ultimaMensagemEm? |
| `NumeroNoGrupo` | numeroId + conversaId: quais números da empresa estão em cada grupo |
| `MensagemWhatsapp` | id, conversaId, idExterno (único por conversa), numeroId (quem capturou primeiro), contatoId? (autor), deMim, tipo, texto?, respondeAIdExterno?, enviadaEm |
| `ConfiguracaoWhatsapp` | id (`unica`), modelo (padrão `claude-opus-5-5`), limiteMensalMicroUsd (padrão US$ 80), regrasAtendimento? (JSON: horário por dia da semana, SLA, follow-up; vazio = padrão), atualizadoPorId? |
| `LoteIa` | id, idExterno (único), tipo (`resumo_grupo`/`avaliacao`), dia, situacao (`aberto`/`concluido`/`falhou`), erro?, concluidoEm? |
| `MetricaAtendimentoDia` | id, numeroId, dia (data de São Paulo), time (o do número no dia), conversasComCliente, primeirasRespostasSeg e respostasSeg (listas de segundos, JSON), respostasNoSla, semResposta, followupsFeitos, followupsPerdidos; única por número + dia. Sem dado pessoal |
| `ResumoGrupo` | id, conversaId, dia (data de São Paulo), loteId?, resumo?, temas?, pendencias?, destaques?, participacao, totalMensagens, modelo, situacao (`pendente`/`pronto`/`falhou`), erro?; único por conversa + dia |

Grupo é único pelo jid, mesmo que vários números da empresa estejam nele. Conversa individual é única por número + jid. A mesma mensagem capturada por dois números não duplica (`conversaId` + `idExterno`).

A tela nunca fala com o motor: grava comandos no banco e o motor os busca. O motor também grava o QR, a situação e o sinal de vida (`ultimoSinalEm`).

## Permissões
- `whatsapp:gerenciar_numeros` (admin e gestor): vê todos os números, cria vagas, conecta, desconecta e exclui.
- `whatsapp:conectar_proprio` (papel `comercial`): vê, conecta e desconecta só os números dos quais é dono. Não cria nem exclui.
- `whatsapp:ver_grupos` (admin e gestor): vê os grupos, liga turma e escolhe quais acompanhar. Só a gestão enxerga grupos.
- `whatsapp:ver_equipe` (admin e gestor): vê todas as conversas individuais e muda a categoria delas.
- `whatsapp:ver_proprio` (papel `comercial`): vê e categoriza só as conversas dos números dos quais é dono.
- `whatsapp:avisos` (admin e gestor): vê, cria, edita, aprova e cancela avisos nos grupos e mexe em "Avisos da agenda".
- Abas **Atendimento** e **CS**: só `whatsapp:ver_equipe`. Mudar o time de um número: `whatsapp:gerenciar_numeros`. Editar as regras do atendimento: só o papel `admin`.

## Organização da área
O menu do WhatsApp tem quatro seções. Cada pessoa só vê as que pode usar; ao abrir `/whatsapp`, vai para a primeira disponível (gestão: Visão geral; vendedor: Conversas).

- **Visão geral** (`/whatsapp/visao-geral`): resumo para a gestão. Mostra os números do momento, as oportunidades e os pontos de atenção.
- **Grupos** (`/whatsapp/grupos`): grupos da escola e quais acompanhar.
- **Equipe**: **Atendimento** (tempo de resposta, prazo e follow-up), **Leads** (avaliações da IA), **CS** (tempo até o primeiro contato nas vendas) e **Conversas** (as conversas de cada número; o vendedor vê só as suas).
- **Configurações**: **Números** (conectar, desconectar e cuidar dos números) e **Ajustes** (`/whatsapp/configuracoes`, só quem gerencia números). Em Ajustes ficam as regras de atendimento (horário, prazo de resposta e follow-up; só o admin altera, os outros só leem) e o uso de IA (gasto do mês e limite; só o admin altera). O uso de IA também continua em Saúde do WhatsApp. Na aba Atendimento, as regras aparecem só em texto, com um link para Ajustes.

## Telas
- `/whatsapp` redireciona para a primeira aba que a pessoa pode ver. O menu no topo tem as seções **Visão geral · Grupos · Equipe (Atendimento, Leads, CS, Conversas) · Configurações (Números, Ajustes)**, cada uma só para quem pode. O item "WhatsApp" do menu aparece para quem tem qualquer uma das permissões do módulo.
- `/whatsapp/grupos`: tabela com nome, números da empresa no grupo, mensagens nos últimos 7 dias, turma (seletor) e o interruptor "Acompanhar". Grupo provisório mostra "Histórico guardado até <data>". Ao desmarcar, confirma "As mensagens guardadas deste grupo serão apagadas."
- `/whatsapp/conversas`: filtro por número e categoria; categoria editável por linha (marcar "pessoal" pede confirmação). O clique abre `/whatsapp/conversas/[id]` com as últimas 200 mensagens (texto, ou "[áudio]", "[imagem]" etc.).
- `/whatsapp/numeros`: tabela com nome, finalidade, dono, telefone, situação, conectado em e último sinal. Por linha: **Conectar** (quando não conectado), **Desconectar** (conectado; pede confirmação) e **Excluir** (qualquer situação menos conectado, só gestão). Em erro, a linha mostra o detalhe enviado pelo motor abaixo da situação. **Novo número** (só gestão): nome, finalidade e, para vendedor, o dono entre os usuários ativos com papel `comercial`.
- `/whatsapp/atendimento` (entrega 4): semana de segunda a domingo (`?semana=AAAA-MM-DD`, a segunda; padrão a semana atual). Tabela por número: time, conversas-dia, 1ª resposta e resposta (medianas), % no SLA, % de follow-up ("—" fora dos times de venda) e "Sem resposta agora". Clicar no número (`&numero=`) mostra o gráfico das 8 últimas semanas (sem a série de follow-up para números fora dos times de venda). Card "Sem resposta agora" (conversas com mensagem nos últimos 30 dias) e card "Regras do atendimento", só em texto, com link para Configurações → Ajustes, onde o admin as altera.
- `/whatsapp/cs` (entrega 4): vendas da semana com o tempo até o primeiro contato da CS; as que aguardam ficam no topo. Na semana atual, entram também as vendas de antes da segunda que ainda aguardam. Cabeçalho com a mediana e quantas aguardam; gráfico das 8 últimas semanas. Sem número `cs`, mostra "Nenhum número de CS".
- `/whatsapp/leads` (entrega 5, só gestão, permissão `whatsapp:ver_equipe`): avaliações da IA. Mostra ontem por padrão; filtros por temperatura, situação e número; os quentes ficam no topo. Se alguma avaliação não coube no limite do mês, um aviso aparece no alto da aba.
- Na aba Atendimento (entrega 5, só gestão): coluna "Nota IA" por número, linha da nota no gráfico de 8 semanas e o card "Piores notas da semana".
- Na página de uma conversa (entrega 5, só gestão): card com a avaliação mais recente.
- Na tela Números, a coluna **Time** é um seletor para a gestão, com a ajuda "O tempo da CS conta a partir de quando o número é marcado como CS. Trocar o time muda o que aparece na aba CS."
- **Diálogo Conectar:** pede a conexão e consulta a situação a cada 2 s enquanto aberto. Mostra o QR com a instrução "No celular: WhatsApp › Aparelhos conectados › Conectar um aparelho". Ao conectar, mostra "Conectado!" e fecha em 2 s. Em QR expirado, erro, desconectado, removido no celular ou motor sem resposta, para de consultar e oferece "Tentar de novo". Em erro, mostra o detalhe enviado pelo motor (ex.: "Acesso recusado pelo WhatsApp.", "Não foi possível abrir a conexão (status 405).").

## Regras de negócio
1. Número de vendedor exige dono (usuário ativo com papel `comercial`); número da escola nunca tem dono.
2. A situação exibida combina o banco com o sinal do motor: sem sinal há mais de 5 min vira "Motor sem resposta"; QR com mais de 90 s vira "O QR expirou. Clique em Conectar de novo." e o QR antigo não é mostrado (o primeiro QR da Baileys vale 60 s; a folga evita expirar um QR ainda válido). O sinal traz a lista de vagas conectadas no motor: uma vaga "conectada" há mais de 2 min que não está na lista vira erro "O motor não está com este número conectado.".
3. Clique duplo em Conectar ou Desconectar não cria dois comandos pendentes para a mesma vaga.
4. Quando o celular remove o aparelho, a tela pede para ler o QR de novo.
5. Só não se exclui número conectado (desconecte antes); a exclusão é lógica (`excluidoEm`) e pede ao motor um `desconectar`, que é entregue mesmo com a vaga excluída para encerrar e apagar a sessão dela. Erro informado pelo motor põe a vaga em `erro` com o detalhe. Criar, excluir, conectar e desconectar geram auditoria (`whatsapp.*`).
6. O QR é gerado em SVG no servidor (`qrcode`) a cada consulta e nunca vai para log nem URL. O segredo do motor (`MOTOR_WHATSAPP_SEGREDO`) nunca aparece na tela.

7. **Grupos:** marcar "Acompanhar" limpa `provisoriaAte` (o histórico guardado vira definitivo); desmarcar apaga as mensagens do grupo na mesma transação. Ligar turma não gera auditoria.
8. **Categoria "pessoal":** apaga as mensagens da conversa na mesma transação da mudança, e a captura passa a descartar as próximas.
9. **Autor das mensagens:** nome do perfil; sem nome, "…" e os 4 últimos dígitos do telefone; sem telefone, "Contato sem nome". A tela nunca mostra o telefone completo nem o JID. Mensagens enviadas pelo próprio número aparecem como "Você".
10. **Auditoria (só ids e nomes de campos, nunca texto):** `whatsapp.grupo_monitorado`, `whatsapp.categoria_alterada` e `whatsapp.conversa_aberta`. Esta última só quando a conversa é de número cujo dono não é quem abre (inclui números da escola, sem dono); abrir a própria conversa ou um grupo não audita.
11. **Limpeza diária (`limpar-whatsapp`, 3h):** apaga as mensagens provisórias vencidas (`provisoriaAte` passou) de grupos que continuam não monitorados e zera `provisoriaAte`; grupo que virou monitorado não perde nada. Também apaga mensagens com mais de 90 dias (`DIAS_RETENCAO`). Em lotes de 5000. Depois: (1) **religa** contatos com telefone e sem aluno/usuário a cadastros feitos depois (índice de telefones refeito na hora), em lotes de 500; só a conversa individual ainda em `lead` muda de categoria, a escolhida à mão fica; (2) **apaga conversas individuais** sem mensagens e sem atividade há mais de 90 dias, menos as `pessoal`; (3) **apaga contatos** sem mensagens, sem conversas e sem ligação com aluno ou usuário, criados há mais de 1 dia (o contato recém-criado ainda vai receber suas mensagens e conversa). A resposta traz só contagens (`provisorias`, `antigas`, `religados`, `conversasVazias`, `contatosVazios`).

12. **Contatos duplicados:** se o `lid` do autor é de um contato e o telefone é de outro, os dois são juntados num só, o do telefone: mensagens e conversas do contato do `lid` passam para ele, o contato do `lid` é apagado e o do telefone recebe o `lid`. Aluno/usuário do contato do telefone vale; só se ele não tem nenhum, fica o do outro. Só junta se o contato do `lid` não tem outro telefone; se tem, nada é juntado e nenhum `lid` muda (vale o do telefone). Se outro lote já fez a mesma junção, a captura usa o contato do telefone achado de novo. Mensagens do mesmo lote que já apontavam para o contato do `lid` passam ao do telefone antes de gravar (`ContextoCaptura.juntados`). O apagamento por telefone apaga o contato achado pelo telefone (e o contato do `lid` já juntado a ele); mensagens de grupo gravadas sem autor e contatos que só apareceram pelo `lid` e nunca foram ligados ao telefone não são achados.
13. **Mensagem própria em chat `@lid`:** quando o contato daquele `@lid` já tem telefone, a mensagem enviada por nós vai para a conversa do telefone (`<telefone>@s.whatsapp.net`), e não para uma conversa `@lid` separada. Sem telefone no contato, continua na conversa `@lid`. O resultado fica guardado no `ContextoCaptura` (`jidDoLid`) durante a chamada do motor.
14. **Apagar dados de um telefone (direito do titular, LGPD):** botão "Apagar dados de um telefone" na tela Números, só para `whatsapp:gerenciar_numeros`. Pede o telefone duas vezes. O contato é achado pela chave do telefone (qualquer formato). Numa transação apaga as mensagens dele (também as de grupos), as conversas individuais (com as mensagens delas, em cascata) e o contato. Resultado: "Dados apagados: N mensagens e M conversas." ou "Nenhum contato com este telefone.". Auditoria `whatsapp.dados_telefone_apagados` com o id do contato e as contagens, nunca o telefone; telefone sem contato não audita.

15. **Tela de saúde (`/admin/saude`):** só para `whatsapp:gerenciar_numeros` (item "Saúde" no menu de administração). Mostra se o motor está ligado (algum número com sinal há menos de 5 min; senão, "Sem resposta desde <data>") e, por número, a situação, o último sinal, as mensagens capturadas nas últimas 24 h (contadas pelo `numeroId` que capturou) e a data da última. Números excluídos não aparecem. Textos prontos de LGPD (grupos, termo do vendedor, política de privacidade): `docs/lgpd/whatsapp-textos.md`.

16. **Resumo diário dos grupos (entrega 3):** todo dia o cron `ia-whatsapp` (07:30 UTC) pede à IA, em lote, o resumo de ontem (dia de São Paulo) de cada grupo monitorado com mensagens; o cron `coletar-ia-whatsapp` (a cada 15 min) recolhe os resultados. O resumo traz resumo, temas, pendências (mensagens sem resposta), destaques e quem mais falou. Situação `pendente`, `pronto` ou `falhou`. A IA recebe só texto e nome do contato, nunca telefone nem JID. Gasto do mês limitado por `ConfiguracaoWhatsapp.limiteMensalMicroUsd` (padrão US$ 80), somando só a origem `whatsapp`.
17. **Telas do resumo:** em `/whatsapp/conversas/[id]` de um grupo, painel acima das mensagens com seletor de dia (`?dia=AAAA-MM-DD`, padrão ontem; valor inválido vira ontem), mostrando Resumo, Temas, Sem resposta, Destaques e Quem mais falou. Resumo pendente mostra "O resumo deste dia ainda está sendo preparado."; falhou ou inexistente, "Sem resumo neste dia.". A lista de grupos ganha a coluna "Pendências de ontem" (número, ou "—" sem resumo pronto). `/admin/saude` ganha o cartão "IA do WhatsApp" com o gasto do mês e o limite; só o admin edita o limite (ação `salvarLimiteIaWhatsappAcao`, permissão `whatsapp:gerenciar_numeros`, entre US$ 0 e US$ 500).
18. **Retenção dos resumos:** 365 dias. A limpeza diária apaga `ResumoGrupo` com `dia` anterior a 365 dias e devolve `resumosAntigos` na resposta.
19. **Vez do cliente (entrega 4):** conversas individuais `lead`/`aluno` de números não excluídos. Uma vez começa na primeira mensagem do cliente sem resposta e termina na próxima mensagem `deMim` (toda mensagem `deMim` é resposta humana). A 1ª resposta do dia é a da primeira vez do dia. A vez conta no dia em que começou.
20. **SLA em horário comercial:** o tempo de resposta conta só dentro do horário (padrão: segunda a sexta 8h–18h, sábado 8h–12h, domingo fechado; fuso de São Paulo fixo em UTC-3). Cliente que escreve sexta 19h e recebe resposta segunda 8h05 conta 5 min. % no SLA = respostas em até o SLA (padrão 15 min) ÷ (respostas + vezes abertas que já passaram do SLA).
21. **Follow-up (só `paciente_modelo` e `comercial`):** uma mensagem da empresa sem nenhuma mensagem nas 24 h seguintes cria um follow-up devido. A próxima mensagem da empresa em até 3 dias conta como feito; se o cliente responder antes, é cancelado e não conta; passados 3 dias sem mensagem, é perdido. Conta no dia em que venceu. Os outros times mostram "—".
22. **Tempo da CS:** horas corridas de `Venda.criadoEm` até a primeira mensagem `deMim` de um número `cs` para o contato da venda (telefone achado em qualquer formato, sem LIKE). Só entram vendas a partir do menor `timeDesde` dos números `cs`. Sem envio em 7 dias, a venda fica "sem contato"; antes disso, "aguardando". Venda sem WhatsApp aparece como "sem WhatsApp na venda". A CS é calculada na hora, sem tabela própria.
23. **Cron `metricas-whatsapp` (de hora em hora):** refaz a `MetricaAtendimentoDia` de hoje e dos 4 dias anteriores (o follow-up se decide em até 3 dias). Número sem nenhuma linha recebe 35 dias, para carregar o histórico. Linhas de dias anteriores mantêm o `time` gravado; só a de hoje (ou uma nova) recebe o time atual. A resposta traz só contagens.
24. **Retenção das métricas:** 365 dias. A limpeza diária apaga `MetricaAtendimentoDia` antigas e devolve `metricasAntigas`.
25. **Auditoria da entrega 4:** `whatsapp.time_alterado` (de/para) e `whatsapp.regras_atendimento_alteradas`.

## Avisos nos grupos
Avisos de texto da escola para os grupos de WhatsApp. Menu: **Grupos → Avisos**. O card **Avisos da agenda** fica em **Configurações → Ajustes**.

**Como funciona**
- Toda segunda, a partir das 7h (São Paulo), o sistema cria um rascunho para cada evento da semana seguinte (segunda a domingo). Só entram os tipos de evento marcados para divulgar em "Avisos da agenda". É um aviso por evento.
- O texto é feito pela IA. Sem verba, sem chave ou sem resposta válida, o sistema usa um texto padrão: título, dia, hora e local.
- O horário sugerido é a véspera do evento, às 9h.
- Os grupos sugeridos são os da turma do evento. Se não houver, os grupos padrão do tipo. Se não houver, nenhum.
- Também dá para criar um aviso avulso, sem evento.
- Quem aprova: admin e gestor (permissão `whatsapp:avisos`). **Nada é enviado sem aprovação.** Dá para cancelar só antes do envio começar.

**Limites**
- Só texto, até 1.500 caracteres.
- No máximo 30 grupos por aviso e 60 envios por número por dia. O que passar vira "falhou" com "Limite de envios do dia atingido.".
- Só entre 8h e 20h (São Paulo). Na aprovação, o horário precisa ser 8h ou mais, e o último envio precisa caber até 20h.
- Entre um grupo e outro, o sistema espera de 8 a 20 segundos.
- O número que envia precisa estar conectado, ser da escola e estar dentro do grupo. Sem número assim, o envio fica "sem número".

**Quando algo dá errado**
- Aviso com mais de 30 minutos de atraso não sai. Ele falha com um alerta pedindo para reagendar.
- Comando pendente mais de 30 minutos depois do horário falha com "Passou do horário (o motor ficou parado).", mesmo com o motor antigo, e o aviso fecha.
- O envio nunca é repetido sozinho. Se o motor não confirmar em 2 minutos, falha com "O motor não confirmou o envio.". Repetir poderia mandar a mensagem duas vezes.
- Se o evento mudar depois da aprovação (data, hora, título, local ou exclusão), o aviso volta a rascunho com o alerta "O evento mudou depois da aprovação. Confira e aprove de novo.". Se o aviso já estava sendo enviado, os envios que faltam são cancelados.

**Antes do primeiro aviso:** atualize o motor na VPS (runbook, passo 15) e crie o cron `envios-whatsapp` (passo 18).

**Auditoria:** criar aviso avulso, editar, aprovar, cancelar e mudar "Avisos da agenda". Só guarda ids e contagens, nunca o texto.

## API oficial
Disparos de mensagens pela API oficial da Meta, com modelos aprovados. As telas são `/whatsapp/modelos` e `/whatsapp/disparos`; o cartão de estado e os ajustes ficam em **Configurações → Ajustes**. Passo a passo de ligação: `docs/runbooks/whatsapp-api-oficial.md`.

**Modelos**
- Um modelo é o texto que a Meta aprova antes de qualquer envio. Idioma sempre `pt_BR`.
- Corpo de até 1.024 caracteres, com variáveis `{{1}}`, `{{2}}` etc. em sequência e um exemplo para cada uma.
- Cabeçalho de texto: até 60 caracteres e no máximo 1 variável. Cabeçalho de texto não tem variáveis na prática, então use texto fixo. Cabeçalho de mídia: imagem (JPEG ou PNG, até 5 MB) ou vídeo (MP4, até 15 MB).
- Rodapé: até 60 caracteres.
- Botões: no máximo 3, todos do mesmo tipo (`url` ou `resposta`). Texto de até 25 caracteres.
- Depois de criado, o modelo é enviado para a Meta. Só modelo **aprovado** pode ser usado num disparo. Se a Meta pausar ou recusar o modelo, os envios que ainda não saíram viram "cancelado".

**Disparos**
- Público: alunos com matrícula ativa numa turma, compradores de um produto, ou números digitados (até 20, para teste).
- Ao aprovar, a lista de pessoas fica travada e cria-se um envio para cada telefone. Um telefone repetido entre aluno e compra conta uma vez só.
- Os envios saem só entre **8h e 20h** (São Paulo), até **300 por rodada** do cron `envios-whatsapp` (a cada 5 minutos), e dentro do limite diário da Meta (ver Limites).
- Ao concluir, a tela mostra o relatório: enviado, entregue, lido e falhou, com o motivo em português.
- **Reenviar para quem falhou:** cuidado. Um envio que a Meta não confirmou pode ter chegado mesmo assim, então o reenvio pode duplicar a mensagem para essas pessoas. A tela avisa antes de confirmar.
- Um envio nunca é repetido sozinho. Se ficar preso em "enviando" por mais de 10 minutos, vira "falhou" com "A Meta não confirmou o envio.".

**Descadastro**
- Quem responde **SAIR**, **PARAR**, **PARE**, **CANCELAR** ou **DESCADASTRAR** (sem acento, mensagem inteira com no máximo 3 palavras), ou toca no botão **Não quero receber**, sai da lista na hora.
- Quem se descadastra antes do envio não recebe. Se descadastrar depois da aprovação, o envio que ainda não saiu vira "cancelado" com "Descadastrado.".

**Marketing**
- Modelo de marketing só vai para quem tem consentimento de marketing (`consentimentoMarketing`). Até a entrega 9 isso dá zero pessoas, e a tela mostra "sem consentimento de marketing".

**Limites**
- Limite mensal padrão: **US$ 50**. O gasto do mês soma os envios que a Meta aceitou no mês (horário de São Paulo). Aprovar um disparo exige que o custo estimado caiba no que sobra do mês.
- Preços iniciais por mensagem: utilidade **US$ 0,0068**, marketing **US$ 0,0625**. Editáveis em Ajustes.
- Limite diário: vem da faixa (tier) que a Meta dá ao número (`TIER_250` = 250 por dia, `TIER_1K` = 1.000, e assim por diante). Sem leitura, vale 250. Conta os envios aceitos nas últimas 24 horas.

**Quem aprova**
- Permissão `whatsapp:oficial`: admin e gestor. Só eles criam e editam modelos, criam, aprovam, cancelam e reenviam disparos, e mexem nos ajustes.
- Toda ação dessas gera auditoria (ids e contagens, nunca o texto da mensagem nem o telefone).

## Situação da implementação
**Entrega 1:** motor, comandos, tela de números e conexão por QR. Verificação na tela com o motor ligado é feita no site `teste`.

**Entrega 2a:** captura (histórico recente do pareamento e mensagens ao vivo), abas, grupos e conversas com as mensagens capturadas, limpeza diária. O histórico só chega na hora do pareamento: para recebê-lo, desconecte e leia o QR de novo. Responder mensagens fica para depois.

**Entrega 4:** abas Atendimento e CS, time dos números, regras do atendimento e cron `metricas-whatsapp` (ver itens 19–25).

**Entrega 2b (servidor):** arquivos de implantação do motor na VPS Hostinger (`motor-whatsapp/deploy/`: unidade systemd e cópia diária das sessões) e runbook `docs/runbooks/whatsapp-motor-vps.md`. A implantação em si depende do Gustavo contratar a VPS.

**Entrega 5:** avaliação das conversas de leads e alunos com IA e a aba Leads. Tabela `avaliacoes_conversa` (modelo `AvaliacaoConversa`), migration `20261120100000_whatsapp_avaliacoes`. Sem cron novo.
- **Quando roda:** toda madrugada o cron `ia-whatsapp` (4h30 em São Paulo, com repetição às 5h) cria primeiro o lote dos resumos dos grupos e depois o lote das avaliações. O `coletar-ia-whatsapp` (a cada 15 min) recolhe os dois tipos.
- **O que é avaliado:** conversas individuais de categoria `lead` ou `aluno`, em números não excluídos dos times `cs`, `paciente_modelo` ou `comercial`, que tiveram mensagem ontem. A IA recebe os últimos 14 dias (ontem marcado), só com os papéis Cliente e Atendente (sem nomes e sem telefones) e, só para comentar, os tempos medidos pelo sistema.
- **Vendas (paciente_modelo e comercial):** situação (novo, qualificando, interessado, objeção, negociando, sem retorno, fechou, perdido), temperatura (quente, morno ou frio, com o motivo), o que o cliente respondeu, próximo passo e notas de 0 a 10 em qualificação, quebra de objeção, follow-up, clareza e cordialidade e condução para o fechamento.
- **CS:** notas de cordialidade, clareza, resolveu a dúvida e conduziu o próximo passo. Não tem temperatura.
- **Nota do tempo de resposta (sistema):** `round(10 × vezes no SLA ÷ vezes do cliente ontem)`. Vez ainda aberta no fim de ontem só conta como fora do SLA se o tempo útil já passou do SLA; senão fica de fora (não dá para julgar), e sem nenhuma vez julgável não há nota de tempo. A **nota geral** é a média dos critérios que têm nota. "Não se aplica" fica vazio e não entra na média.
- **Venda casada:** se existe venda não apagada, dos últimos 90 dias, com o mesmo telefone, a situação vira "fechou" e a venda aparece na avaliação.
- **Modelo:** as avaliações usam o Claude Sonnet 5.5, por escolha do Gustavo em 19/11/2026, para caber no orçamento (com o Opus, 100 conversas por dia custariam cerca de US$ 120 por mês). Os resumos dos grupos continuam no modelo configurado (Opus). Tudo pela API em lote (50% mais barata).
- **Limite de gasto:** o limite mensal de US$ 80 (`ConfiguracaoWhatsapp`) vale para resumos e avaliações juntos. Os resumos vão primeiro, e a reserva desconta a estimativa dos itens ainda pendentes. Avaliação que não cabe vira "falhou". A aba Leads avisa só das de vendas (paciente modelo e comercial) que ficaram de fora por falta de orçamento; as de CS que ficaram de fora não aparecem na tela.
- **LGPD:** as avaliações ficam 365 dias (a rotina `limpar-whatsapp` apaga depois). Apagar os dados de um telefone apaga suas conversas e, em cascata, as avaliações.
