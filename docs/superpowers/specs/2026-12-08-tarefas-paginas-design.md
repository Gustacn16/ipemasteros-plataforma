# Tarefas: páginas no estilo Notion

Data: 2026-12-08. Pedido do Gustavo, com o print do "Daily CEO" de outra plataforma como referência.

## Intenção

Hoje, dentro de cada espaço de Tarefas, só dá para criar listas de tarefas. O Gustavo quer um segundo tipo de item, a **Página**: um lugar para escrever livremente, como no Notion. Numa página dá para organizar demandas, checklists e listas de documentos, com subpáginas como "TO DO TOTAL", "Reuniões" e "Financeiro". Ao lado do texto fica um painel com as tarefas reais. O objetivo é juntar anotações e tarefas no mesmo lugar, sem abrir outra ferramenta.

Ao criar um item no espaço, a pessoa escolhe entre **Lista de tarefas** (como hoje) e **Página** (novo).

## Objetivos

- Criar, renomear, mover na árvore e excluir páginas dentro de um espaço, com subpáginas em qualquer nível. Na tela, a árvore mostra até 5 níveis.
- Ter um editor visual, igual ao Notion: o texto já aparece formatado.
  - Blocos: títulos H1, H2 e H3, negrito, itálico, lista, lista numerada, checklist com caixa de marcar, citação, bloco de código, tabela (adicionar e remover linha e coluna) e linha divisória.
  - Comandos: uma barra de ferramentas e o menu `/` para inserir blocos.
- Salvar sozinho enquanto a pessoa escreve, com o aviso "Salvando…" ou "Salvo".
- Ter um painel de **Tarefas** à direita da página, que mostra as tarefas de uma lista escolhida do mesmo espaço.
  - As tarefas aparecem agrupadas por status, com grupos que abrem e fecham, a contagem de cada um e a opção "Esconder concluídas".
  - Dá para concluir uma tarefa marcando a caixa, criar uma tarefa rápida e abrir a tarefa no painel de detalhe que já existe.
- A página fica visível para as mesmas pessoas que veem o espaço.

## Fora desta entrega

- Edição ao vivo por várias pessoas ao mesmo tempo.
- Histórico de versões da página.
- Imagens e anexos dentro da página.
- Busca dentro do texto das páginas.
- Bancos de dados no estilo Notion, com propriedades e visões.
- Páginas pessoais fora de um espaço.
- Arrastar blocos para reordenar.

## Anti-objetivos (seria um fracasso mesmo funcionando)

- Perder texto em silêncio, quando duas pessoas editam a mesma página ou a conexão cai.
- Duplicar tarefas: o painel mostra as tarefas reais da lista. Ele não cria uma lista paralela só da página.
- Deixar entrar HTML ou scripts pelo conteúdo da página.
- Deixar o menu lateral pesado para quem só usa listas.

## Restrições

- Stack do projeto: Next.js 16 App Router, Prisma 7 com MySQL, Zod 4, Vitest e Tailwind v4, no padrão `src/modulos/tarefas/` (regras, esquemas, servicos `server-only`, acoes e componentes).
- Acesso igual ao das listas, usando `filtroEspacosVisiveis` e `exigirEspaco`. Professor não vê páginas, porque não navega em espaços.
- Quem cria, renomeia, move e exclui páginas: quem tem `tarefas:gerenciar_listas`.
- Quem edita o conteúdo: quem pode editar tarefas, ou seja, `podeEditarTarefa`, que inclui o colaborador membro do espaço. (Decisão do Claude: a página é um documento de trabalho da equipe, como uma tarefa.)
- Sem dependência paga. O editor usa o **TipTap** (núcleo MIT) com as extensões gratuitas.

## Abordagens consideradas

1. **Editor de texto com marcações (Markdown), reaproveitando o de Processos.** É mais rápido de fazer, mas a pessoa escreve vendo `#` e `- [ ]` e precisa alternar para "Visualizar". Não entrega a sensação do Notion.
2. **Editor visual TipTap (escolhida pelo Gustavo).** Entrega o que aparece no print: o texto já sai formatado e o checklist é clicável. O custo é uma dependência nova e um pouco mais de trabalho.
3. **Blocos feitos à mão (cada bloco é um registro).** Dá controle total, mas é muito trabalho para chegar no nível do TipTap. Foi descartada.

## Desenho

### Dados (Prisma)

Modelo novo `PaginaTarefas`, na tabela `paginas_tarefas`:

| Campo | Tipo e uso |
|---|---|
| `id` | cuid |
| `espacoId` | espaço da página |
| `paiId` | página-mãe; `null` na raiz do espaço |
| `titulo` | VarChar(120); padrão "Sem título" |
| `conteudo` | Json? (documento do TipTap) |
| `listaId` | String?; lista mostrada no painel, do mesmo espaço |
| `ordem` | Decimal(20,10), como nas listas |
| `versao` | Int, começa em 1; controla quem salvou por último |
| `criadoPorId` | quem criou |
| `excluidoEm` | exclusão suave |
| `criadoEm`, `atualizadoEm` | datas de controle |

Índices em `espacoId` e `paiId`.

Regras:
- **Exclusão suave:** ao excluir uma página, as subpáginas são excluídas juntas.
- **Lista excluída:** se a lista do painel for excluída, o painel volta para "Escolha uma lista".

### Salvar e conflito

- O editor salva automaticamente 1,5 s depois da última digitação, e também ao sair da página (`beforeunload` e mudança de rota).
- Cada salvamento envia a `versao` que o editor carregou. O servidor só grava se a versão ainda for a mesma, e então soma 1.
- Se outra pessoa salvou antes, nada é sobrescrito. Aparece o aviso "Outra pessoa alterou esta página. Copie o seu texto e recarregue." O texto local continua na tela.
- Se a conexão falhar, aparece "Não salvo, tentando de novo", e o editor tenta outra vez a cada 5 s.

### Validação do conteúdo

Uma regra pura em `regras/` percorre o JSON e aceita só os tipos de nó e marca do editor. Ela recusa qualquer outro tipo e qualquer `href` que não seja `http`, `https` ou `mailto`. Também limita o tamanho a 1 MB, com o erro "Página grande demais, divida em subpáginas". O conteúdo nunca vira HTML no servidor: o próprio TipTap desenha o JSON no navegador.

### Telas

- **Menu de Tarefas:** dentro de cada espaço, páginas e listas aparecem juntas, por `ordem`. A página tem o ícone de documento e uma seta para abrir as subpáginas. O botão `+` do espaço abre "Nova lista" e "Nova página". Ao passar o mouse sobre uma página, aparece o `+` para criar uma subpágina, além do lápis que já existe nas listas, para renomear e excluir.
- **Rota `/tarefas/paginas/[paginaId]`:**
  - No topo ficam o caminho (Espaço › Página-mãe › Página) e o título, que se edita ali mesmo.
  - Logo abaixo ficam a barra de ferramentas e o editor.
  - À direita fica o painel de Tarefas, com o seletor da lista e um botão para fechar o painel. O painel é guardado por página.
  - No celular, o painel vai para baixo do texto.
- **Tema:** os tokens atuais, com as cores claro e escuro do sistema.

### Painel de Tarefas

Reaproveita `obterListaComTarefas`, o `BotaoConcluir`, o `NovaTarefaRapida` e o `PainelTarefa`, que abre pelo `?tarefa=`. A opção "Esconder concluídas" fica guardada no navegador (cookie ou localStorage).

## Decisões do Claude (depois da revisão)

- **Título:** quem pode editar o conteúdo também pode editar o título. O título vai no mesmo salvamento, com a mesma verificação de `versao`. Criar, mover e excluir continua exigindo `tarefas:gerenciar_listas`.
- **Mover:** a página só pode mudar de lugar dentro do próprio espaço, indo para a raiz ou para baixo de outra página. Ela não pode ir para baixo de si mesma nem de uma subpágina sua. As subpáginas vão junto.
- **Lista do painel:** a escolha vale para todas as pessoas e fica gravada em `listaId`. Quem edita o conteúdo pode mudar a lista. A troca usa uma ação própria e não mexe na `versao`. Se o painel está aberto ou fechado, isso fica guardado no navegador de cada pessoa (localStorage, por página).
- **Ordem no menu:** dentro do espaço, primeiro aparecem as listas, na ordem delas, e depois as páginas da raiz, também na ordem delas. Lista não fica dentro de página. Cada tabela tem a sua ordem, e não existe uma ordem misturada entre listas e páginas.
- **Profundidade:** o menu carrega a árvore inteira do espaço. Uma página tem só id, título e pai, então a árvore é pequena. A partir do 5º nível o recuo para de crescer. O pé de cada página mostra a lista "Subpáginas", e o topo mostra o caminho.
- **Espaço excluído:** as páginas dele somem junto, como já acontece com as listas, porque o filtro exige `espaco.excluidoEm: null`. Não existe tela para restaurar páginas, como também não existe para listas.

## Decisões deixadas para quem constrói

- Versões exatas do TipTap e das extensões. Use as de pelo menos duas semanas atrás.
- Estilo da barra de ferramentas e do menu `/`.
- Como mover uma página na árvore: "Mover para…" ou subir e descer. Arrastar não é obrigatório.
