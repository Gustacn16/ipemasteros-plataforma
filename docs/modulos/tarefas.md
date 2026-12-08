# Módulo: Tarefas

## Objetivo
Gestão de tarefas no modelo do ClickUp: hierarquia Espaço → Lista → Tarefa, status personalizáveis por lista, subtarefas e várias visualizações. A meta é substituir o ClickUp na operação da equipe, começando do zero (sem importar dados do ClickUp).

Especificação da F1a: `docs/superpowers/specs/2026-11-02-f1a-tarefas-design.md`.

## Vocabulário
| Na operação | No sistema |
|---|---|
| Departamento | Espaço (ex.: Marketing) |
| Grupo de demandas | Lista (ex.: Campanhas) |
| Demanda | Tarefa |

## Entidades
| Entidade | Campos principais |
|---|---|
| `Espaco` | id, nome, cor, ordem, excluidoEm, membros (`MembroEspaco`, N:N com Usuario) |
| `Lista` | id, espacoId, nome, ordem, excluidoEm |
| `StatusLista` | id, listaId, nome, cor, tipo (`aberto`/`em_andamento`/`concluido`), ordem |
| `Tarefa` | id, listaId, tarefaPaiId? (subtarefa), titulo, descricao (texto simples na F1a), statusId, prioridade (`urgente`/`alta`/`normal`/`baixa`), dataInicio? e dataEntrega? (só data), ordem, concluidaEm?, criadoPorId, excluidoEm |
| `TarefaResponsavel` | tarefaId, usuarioId |
| `ItemChecklist` | id, tarefaId, texto, concluido, ordem |
| `Etiqueta` | id, espacoId, nome, cor |
| `TarefaEtiqueta` | tarefaId, etiquetaId |
| `ComentarioTarefa` | id, tarefaId, autorId, texto (até 5000), editadoEm?, excluidoEm?, criadoEm |
| `MencaoComentario` | comentarioId, usuarioId, lidaEm? (vazio = aviso pendente) |
| `Anexo` | id, tarefaId, nomeArquivo, tamanho, mime, chaveStorage, enviadoPorId |
| `HistoricoTarefa` | id, tarefaId, usuarioId, campo, valorAntes, valorDepois, criadoEm |
| `PaginaTarefas` | id, espacoId, paiId? (subpágina), titulo, conteudo (JSON do TipTap), listaId? (lista do painel), ordem, versao, criadoPorId, excluidoEm |

## Telas
- **Navegação:** o menu principal tem o item "Tarefas". Dentro do módulo, um menu próprio mostra Minhas tarefas, Relatório e a árvore de Espaços e Listas (no celular, recolhível no topo).
- **Visualizações de uma lista** (alternáveis, com filtros e agrupamento salvos por usuário):
  - **Cabeçalho da lista:** `CabecalhoPagina` com o nome da lista, o espaço na descrição e, nas ações, Lista/Quadro, os filtros e (com `tarefas:gerenciar_listas`) a configuração de status.
  - **Lista:** agrupada por status; o cabeçalho de cada grupo tem o ponto na cor do status, o nome e a contagem num chip. Com a área de conteúdo a partir de 42rem (container query), é uma tabela com colunas Tarefa, Responsáveis, Entrega (`ChipPrazo`) e Prioridade (chip). Abaixo disso (celular, ou tablet com os menus abertos), cada tarefa vira um cartão com título, `ChipStatus`, `ChipPrazo`, chip de prioridade e responsáveis; o cartão abre o painel pela mesma URL da linha. Lista sem nenhuma tarefa e sem filtro mostra o estado vazio "Crie a primeira tarefa desta lista" com o campo de criação; com filtro, "Nenhuma tarefa com estes filtros".
  - **Chip de prioridade** (`ChipPrioridade`, em `componentes/exibicao.tsx`): urgente em tom `perigo`, alta em `atencao`, normal e baixa em `neutro`.
  - **Quadro (Kanban):** uma coluna por status, com o ponto na cor do status, o nome e a contagem num chip. Cada cartão tem o menu "Mover para" (⋯) e o botão de concluir (✓). A mudança aparece na hora e volta, com aviso, se o servidor recusar. Também dá para arrastar o cartão de uma coluna para outra. O cartão mostra no topo o chip de prioridade e até 2 etiquetas. Abaixo de uma linha divisória vêm o chip de prazo (`ChipPrazo`; tarefa concluída sem data mostra o chip "Concluída"), o anel de progresso do checklist, as subtarefas e as fotos dos responsáveis (iniciais quando não há foto). Só cores de token, nos dois temas.
  - A escolha Lista/Quadro fica salva no cookie `tarefas_visao` (por navegador, vale para todas as listas).
  - **Calendário:** por data de entrega.
- **Minhas tarefas** (`/tarefas/minhas`): tudo atribuído a mim, agrupado em "Atrasadas", "Hoje", "Próximos 7 dias", "Depois" e "Sem data". No topo, três cartões de resumo (Atrasadas, Hoje e Próximos 7 dias). Cada linha mostra o título, o chip de prazo ("Atrasada N dias", "Vence hoje", "Vence amanhã", "Em N dias", data curta ou "Concluída"; regra `rotuloChipPrazo` em `regras/prazo.ts`) e o chip de status na cor da lista (`ChipPrazo` e `ChipStatus`, em `componentes/chips-tarefa.tsx`). Sem tarefas, aparece "Nada atribuído a você".
- **Relatório** (`/tarefas/relatorio`): no topo, quatro cartões com os números do próprio usuário (abertas, atrasadas agora, entregues no período e % no prazo em anel); entregues e % no prazo mostram a variação contra o período anterior de mesma duração (em % e em pontos percentuais; some sem base de comparação). Abaixo, o pódio do período (só para quem vê a equipe: até 3 pessoas com mais entregas no prazo, desempate por % e nome; some se ninguém entregou no prazo) e o gráfico de entregas por semana (seg–dom; acima de 13 semanas, por mês) em colunas empilhadas no prazo / com atraso / sem data, no mesmo escopo da tabela e contando cada tarefa uma vez. Por fim, uma tabela por pessoa com as mesmas colunas (no celular, um cartão por pessoa). Admin e gestor (`tarefas:ver_relatorio_equipe`) veem a equipe toda (usuários ativos com tarefa no filtro); os demais veem só a própria linha. Filtros na URL: período (`periodo=semana|mes|mes_passado|intervalo`, com `de` e `ate` no intervalo livre; padrão este mês; semana de segunda a domingo) e espaço (`espaco`, padrão todos os visíveis). Clicar numa pessoa (`?pessoa=id`) lista as tarefas dela que entraram na conta, com o selo "No prazo", "Atrasada" ou "Sem data".
- **Detalhe da tarefa** (painel lateral; tela cheia no celular; Esc fecha): cabeçalho fixo com o caminho (espaço › lista › tarefa principal), as ações excluir e fechar, e os chips de status (`ChipStatus`) e de prazo (`ChipPrazo`). O corpo é dividido em seções com título discreto e separador: Detalhes (status, título, datas, prioridade, responsáveis, descrição), Etiquetas, Checklist, Subtarefas, Comentários e Histórico. No celular (abaixo de `sm`), "Salvar alterações" fica numa barra fixa no rodapé do painel. Checklist e histórico usam a cor `primary`. Anexos ficam para a F1c.
- **Comentários** (seção do painel, acima do Histórico): do mais antigo para o mais novo; texto puro com links http/https clicáveis, tempos de vídeo (`01:23`, `1:02:10`) e `@Nome` dos marcados em destaque. `@` abre a lista de quem pode ser marcado (membros do espaço, admin e gestor); Ctrl/⌘+Enter envia. Cada um edita e apaga os próprios; admin e gestor apagam qualquer um. Cartão do quadro e Lista mostram o número de comentários.
- **Menções** (`/tarefas/mencoes`): as últimas 50 menções a você, com ponto nas não lidas e "Marcar todas como lidas". O número de não lidas aparece no item Tarefas do menu principal e em "Menções" no menu do módulo. Abrir a tarefa marca como lidas as menções dela.
- **Páginas** (`/tarefas/paginas/[paginaId]`, estilo Notion): ficam no menu do módulo, dentro de cada espaço, abaixo das listas (botão de nova página ao lado do "+" de lista; "…" para mover ou excluir; "+" para subpágina). A página tem título e um editor visual (TipTap) com texto, títulos, listas, checklist, citação, código, divisória e tabela, pela barra de ferramentas ou digitando "/". Salva sozinha (1,5 s depois de parar de digitar). Ao lado, o painel "Tarefas" mostra uma lista do espaço (a escolha vale para todos que abrem a página), com criação rápida, marcar como concluída e "Esconder concluídas" (preferência no navegador). No rodapé, as subpáginas.
- **Configurações do espaço/lista:** membros, status e etiquetas. A página do espaço usa `CabecalhoPagina`; ela, o diálogo de status e o menu do módulo usam só tokens de cor (item ativo do menu em `accent`).

## Regras de negócio
1. Ao criar uma lista, ela recebe os status padrão "A fazer" (aberto), "Em andamento" e "Concluído" (concluido). Os status podem ser editados.
2. Toda lista precisa ter pelo menos um status do tipo `aberto` e um do tipo `concluido`.
3. Excluir um status pede um status de destino para as tarefas que estão nele.
4. Mover uma tarefa para um status do tipo `concluido` preenche `concluidaEm`. Sair dele limpa o campo.
5. Subtarefas têm só um nível (subtarefa não tem subtarefa) e herdam a lista da tarefa pai.
6. Concluir uma tarefa pai com subtarefas abertas pede confirmação.
7. Cada pessoa só vê os espaços em que é membro; admin e gestor veem todos. Só membros (ou admin/gestor) podem ser atribuídos; quem sai do espaço continua responsável pelas tarefas que já tinha.
8. Professor só vê as tarefas em que é responsável, sem navegar nos espaços.
9. Menção com `@Nome` em comentário gera aviso no sistema (número no menu e tela Menções). Só vale para quem pode ser responsável no espaço e cujo `@Nome` está no texto; marcar a si mesmo não conta. Ao editar, menções novas entram como não lidas e as retiradas somem.
10. Toda alteração de status, responsável, datas ou prioridade gera uma linha em `HistoricoTarefa`.
11. Arrastar para reordenar usa ordenação fracionária (`ordem` decimal) para evitar reescrever a lista inteira.
12. Páginas: criar, mover e excluir exige `tarefas:gerenciar_listas`; editar o conteúdo exige ser membro do espaço (ou admin/gestor). Excluir uma página exclui também as subpáginas. Uma página não pode ser movida para dentro dela mesma.
13. Páginas usam controle de versão: se outra pessoa salvou antes, o editor trava e avisa "Outra pessoa alterou esta página. Copie o seu texto e recarregue." O conteúdo só aceita os blocos do editor, links http/https/mailto, no máximo 900 KB e 60 níveis de recuo. Recusas do servidor aparecem na tela e só tentam de novo na próxima edição; falha de rede tenta de novo a cada 5 s.

## Relatório: como é calculado
- **Abertas:** tarefas sem `concluidaEm`, contadas agora (o período não vale para elas). **Atrasadas agora:** abertas com entrega anterior a hoje.
- **Entregues:** `concluidaEm` dentro do período (do primeiro dia à meia-noite até o fim do último dia, em São Paulo).
- **No prazo:** entregues com `concluidaEm` ≤ 23:59:59.999 do dia da entrega em São Paulo (UTC−3 fixo).
- **% no prazo:** no prazo ÷ entregues com data, arredondado. "—" se não houver entregue com data. Verde ≥ 80%, amarelo 60–79%, vermelho < 60%.
- Tarefa com vários responsáveis conta para cada um; subtarefa conta como tarefa; tarefas, listas e espaços excluídos ficam de fora.
- **Variação:** compara com o período imediatamente anterior (mês com o mês anterior inteiro, semana com a semana anterior, intervalo livre com os N dias antes dele). Abertas e atrasadas agora não têm variação.
- **Gráfico:** cada tarefa entra uma vez no balde do dia de conclusão (São Paulo), mesmo com vários responsáveis.
- Regras em `src/modulos/tarefas/regras/relatorio.ts` (testes em `relatorio.test.ts`); consulta em `servicos/relatorio.ts`.

## Integrações
- **Agenda:** as tarefas abertas com data de entrega aparecem na camada "Minhas tarefas" da Agenda da plataforma (`modulos/agenda.md`). Elas não vão para o Google: a assinatura `.ics` leva só o calendário da IPEMaster. Enviar tarefas ao Google depende do OAuth, que fica para depois.
- **Acadêmico/Conteúdo:** uma tarefa pode ser vinculada a uma turma ou publicação e aparece na tela delas.

## Fora do escopo (v1)
Tarefas recorrentes, controle de tempo (time tracking), automações ("quando X então Y"), dependências entre tarefas, campos personalizados, importação do ClickUp. Ficam como candidatos para a v2.

## Situação da implementação
**F1a bloco 1 (feito):** espaços com membros, listas, status configuráveis, tarefas e subtarefas, responsáveis, datas, prioridade, visualização Lista com filtros, painel de detalhe e Minhas tarefas.

**F1a bloco 3 (em andamento):** relatório por pessoa (feito). Falta o 2FA.

**F1a bloco 2 (feito):** Quadro com "Mover para", cartão novo, checklist (marcar, adicionar, subir/descer, remover; quem vê a tarefa usa o checklist), etiquetas por espaço (gestão na configuração do espaço e criação rápida no painel por quem tem `tarefas:gerenciar_listas`; filtro por etiqueta na lista) e histórico (`HistoricoTarefa`, gravado na mesma transação em mudanças de status, responsáveis, datas e prioridade; valores guardados como texto pronto para exibir; regras em `regras/historico.ts`). Arrastar no quadro e reordenar cartões ficam para depois.

**Visual etapa 1 (feito):** tema claro e escuro, cores só por tokens e chips em todas as telas de Tarefas: Minhas tarefas com resumo, Lista e Quadro com chips e cartões no celular, Relatório com variação, pódio e gráfico, painel da tarefa com cabeçalho fixo e seções, e configurações com `CabecalhoPagina`.

**Páginas (feito):** páginas e subpáginas por espaço com editor visual, salvamento automático e painel de tarefas de uma lista.

**Comentários (feito):** comentários com links, tempos de vídeo e @menção, contador nos cartões e tela Menções.

**Próximos:** o restante do bloco 3 (2FA). Pastas, anexos, calendário e texto formatado ficam para a F1c.

## Dúvidas em aberto
- As notificações por e-mail são necessárias ou bastam as notificações no sistema?
