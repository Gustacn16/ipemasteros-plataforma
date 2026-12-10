# WhatsApp — CRM das respostas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Área "CRM" no topo do WhatsApp com quadro de cartões (um por pessoa que respondeu a um disparo da API oficial), colunas de etapa, filtros por campanha/tag/responsável, tags, responsável e nota.

**Architecture:** Estado do acompanhamento vive em `ContatoOficial` (campos novos) + tabelas `TagCrm`/`ContatoTagCrm`. O webhook já grava `RespostaOficial`; passa também a atualizar a etapa do contato por uma regra pura. Um serviço `oficial/crm.ts` monta o quadro e altera etapa/responsável/nota/tags; ações de servidor finas chamam o serviço; a página `/whatsapp/crm` renderiza o quadro (arrastar nativo, igual a `src/modulos/conteudo/componentes/quadro-conteudo.tsx`).

**Tech Stack:** Next.js 16 (App Router, server actions), Prisma 7 / MySQL, Vitest, Tailwind + componentes de `src/components/ui`.

**Spec:** `docs/superpowers/specs/2026-12-10-whatsapp-crm-respostas-design.md`

## Global Constraints

- Todo texto de tela em português do Brasil, linguagem simples. Nomes de código em português (padrão do repo).
- Permissão de tudo: `whatsapp:oficial` (serviço checa com `temPermissao`, ação com `exigirPermissao`), igual a `src/modulos/whatsapp/oficial/disparos.ts`.
- Etapas (enum `EtapaCrm`): `nova`, `em_atendimento`, `resolvida`, `sem_interesse`, `saiu`. Rótulos: "Nova", "Em atendimento", "Resolvida", "Sem interesse", "Saiu". Nulo = nunca respondeu (não aparece no quadro).
- Regras automáticas: primeira resposta → `nova`; resposta nova com etapa `resolvida` ou `sem_interesse` → `nova`; `nova`/`em_atendimento` ficam; resposta de descadastro → `saiu`; etapa `saiu` não muda por resposta (só manualmente).
- Nota: até 1.000 caracteres. Tag: nome 1–30 caracteres, único sem diferenciar maiúsculas; cor escolhida automaticamente de uma paleta fixa de 8 cores, pela ordem de criação.
- Quadro: no máximo 50 cartões por coluna, mais recentes primeiro (`ultimaRespostaEm desc`), com "ver mais" (aumenta o limite por coluna em +50 via parâmetro de busca).
- Auditoria (`registrarAuditoria`) em toda mudança manual: ações `whatsapp.crm.etapa`, `whatsapp.crm.responsavel`, `whatsapp.crm.nota`, `whatsapp.crm.tag`.
- Migração SQL escrita à mão em `prisma/migrations/20261210120000_whatsapp_crm/migration.sql` (deploy roda `prisma migrate deploy`), preenchendo `etapa_crm='nova'` e `ultima_resposta_em` para contatos que já têm respostas (descadastrados → `saiu`).
- Commitar só os próprios arquivos, por caminho; nunca `git add -A`. Typecheck: `DATABASE_URL=mysql://u:p@127.0.0.1:3306/x npx tsc --noEmit`. Testes: `npx vitest run src/modulos/whatsapp/`.

## Review Focus

- Resposta duplicada (reentrega do webhook com o mesmo wamid) não pode mudar a etapa nem `ultimaRespostaEm` de novo — teste na Task 1.
- Contato que respondeu "Sair" e depois "oi": continua em `saiu` — teste na Task 1.
- Filtro por campanha mostra só quem respondeu **àquele** disparo (via `RespostaOficial.envio.disparoId`), não todo contato que recebeu — teste na Task 2.
- Responsável inexistente ou usuário inativo é recusado com ErroNegocio — teste na Task 2.
- Soltar o cartão na mesma coluna não chama o servidor; falha do servidor devolve o cartão à coluna original e mostra o erro — verificar na Task 3 (comportamento do componente, igual ao quadro de Conteúdo).

---

### Task 1: Dados, regra de etapa e webhook

**Files:**
- Modify: `prisma/schema.prisma` (model `ContatoOficial` ~linha 2519; novos `TagCrm`, `ContatoTagCrm`, enum `EtapaCrm`)
- Create: `prisma/migrations/20261210120000_whatsapp_crm/migration.sql`
- Modify: `src/modulos/whatsapp/oficial/regras.ts`, `regras.test.ts`
- Modify: `src/modulos/whatsapp/oficial/webhook.ts` (`processarMensagem`), `webhook.test.ts`

**Interfaces:**
- Produces: enum `EtapaCrm`; `ContatoOficial.etapaCrm EtapaCrm?` (`etapa_crm`), `responsavelId String?` (`responsavel_id`, relação `Usuario` onDelete SetNull, nome da relação `ContatoOficialResponsavel`), `notaCrm String? @db.Text` (`nota_crm`), `ultimaRespostaEm DateTime?` (`ultima_resposta_em`), índice `(etapaCrm, ultimaRespostaEm)`. `TagCrm { id, nome VarChar(30) @unique, cor VarChar(20), criadoEm }` (`tags_crm`). `ContatoTagCrm { contatoId, tagId, @@id([contatoId, tagId]) }` (`contatos_tags_crm`, cascade nos dois lados).
- Produces: `export function proximaEtapaCrm(atual: EtapaCrm | null, descadastrou: boolean): EtapaCrm` em `regras.ts`.

- [ ] **Step 1: Testes de `proximaEtapaCrm`** em `regras.test.ts`: `(null,false)→"nova"`, `("resolvida",false)→"nova"`, `("sem_interesse",false)→"nova"`, `("em_atendimento",false)→"em_atendimento"`, `("nova",false)→"nova"`, `("saiu",false)→"saiu"`, `(qualquer,true)→"saiu"`.
- [ ] **Step 2: Testes do webhook** em `webhook.test.ts` (estender o mock de `contatoOficial` com `update` que aplica `data`): primeira resposta grava `etapaCrm:"nova"` e `ultimaRespostaEm` = data da mensagem; contato em `resolvida` volta para `nova`; "Sair" → `saiu`; "Sair" e depois "oi" → continua `saiu`; mesma mensagem reentregue (mesmo wamid, P2002) não chama o update de etapa uma segunda vez.
- [ ] **Step 3: Rodar e ver falhar.** `npx vitest run src/modulos/whatsapp/oficial/regras.test.ts src/modulos/whatsapp/oficial/webhook.test.ts` → FAIL.
- [ ] **Step 4: Schema + migração + implementação.** Em `processarMensagem`, depois de `respostaOficial.create` dar certo (não no caminho P2002), `contatoOficial.update` com `etapaCrm: proximaEtapaCrm(contato.etapaCrm, descadastrou)` e `ultimaRespostaEm: max(atual, recebidaEm)`. Rodar `npx prisma generate`. Migração: `ALTER TABLE contatos_oficial ADD ...`, `CREATE TABLE tags_crm`, `CREATE TABLE contatos_tags_crm` com FKs, depois `UPDATE` de preenchimento (subconsulta `MAX(recebida_em)` em `respostas_oficial`; `saiu` quando `descadastrado_em IS NOT NULL`). Seguir o estilo de `prisma/migrations/20261209130000_whatsapp_oficial/migration.sql` (utf8mb4_unicode_ci, nomes de índice/FK do Prisma).
- [ ] **Step 5: Testes + typecheck passam.**
- [ ] **Step 6: Commit** `feat(whatsapp): etapa do CRM nos contatos da API oficial`.

### Task 2: Serviço do CRM

**Files:**
- Create: `src/modulos/whatsapp/oficial/crm.ts`, `crm.test.ts` (mock de prisma no estilo de `modelos.test.ts`)

**Interfaces:**
- Consumes: campos e enum da Task 1.
- Produces (todas exigem `whatsapp:oficial`, primeiro argumento `ator: UsuarioAtual`):
  - `type FiltrosCrm = { disparoId?: string; tagId?: string; responsavelId?: string; busca?: string; desde?: Date; limite?: number }`
  - `type CartaoCrm = { contatoId; nome; telefone; etapa: EtapaCrm; ultimaResposta: { texto: string; recebidaEm: Date } | null; campanha: { disparoId: string; nome: string } | null; tags: { id; nome; cor }[]; responsavel: { id; nome } | null; ultimaRespostaEm: Date }`
  - `quadroCrm(ator, filtros: FiltrosCrm): Promise<{ colunas: Record<EtapaCrm, CartaoCrm[]>; totais: Record<EtapaCrm, number> }>` — campanha do cartão = disparo da resposta mais recente (nome do disparo = o que `listarDisparos` usa como título). Busca casa nome ou telefone (só dígitos). `limite` padrão 50.
  - `detalheContatoCrm(ator, contatoId): Promise<{ cartao: CartaoCrm; nota: string | null; respostas: { texto; recebidaEm; campanha: string | null; descadastrou: boolean }[] }>`
  - `moverEtapaCrm(ator, contatoId, etapa: EtapaCrm): Promise<void>`
  - `definirResponsavelCrm(ator, contatoId, usuarioId: string | null): Promise<void>` — usuário precisa existir e estar ativo.
  - `salvarNotaCrm(ator, contatoId, nota: string): Promise<void>` — vazio vira null; >1000 → ErroNegocio.
  - `adicionarTagCrm(ator, contatoId, nome: string): Promise<{ id; nome; cor }>` — reaproveita tag existente (sem diferenciar maiúsculas) ou cria.
  - `removerTagCrm(ator, contatoId, tagId): Promise<void>`; `listarTagsCrm(ator)`; `renomearTagCrm(ator, tagId, nome)`; `apagarTagCrm(ator, tagId)`.
  - `resumoCampanhaCrm(ator, disparoId): Promise<{ enviados; entregues; lidos; responderam; porBotao: { texto: string; quantidade: number }[] }>` — `porBotao` conta respostas cujo texto é igual ao texto de um botão de resposta rápida do modelo do disparo, uma por contato.
  - `contarNovasCrm(ator): Promise<number>`.
  - `const ROTULO_ETAPA_CRM: Record<EtapaCrm, string>`, `const ETAPAS_CRM: EtapaCrm[]` (na ordem do quadro).

- [ ] **Step 1: Testes** (`crm.test.ts`): sem permissão → `ErroPermissao`; quadro agrupa por etapa e ignora contatos com etapa nula; filtro `disparoId` só traz quem respondeu àquele disparo (contato que recebeu e não respondeu fica de fora); filtro por tag; busca por "9912" acha telefone; `moverEtapaCrm` grava e audita `whatsapp.crm.etapa`; responsável inexistente ou inativo → ErroNegocio; nota de 1001 caracteres → ErroNegocio; `adicionarTagCrm("VIP")` depois `("vip")` reaproveita a mesma tag; tag com nome vazio ou 31 caracteres → ErroNegocio; `resumoCampanhaCrm` conta botões ("Quero": 2, "Mais informações": 1) e conta uma vez por contato.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar `crm.ts`** (`import "server-only"`; validação com zod como em `disparos.ts`).
- [ ] **Step 4: Testes + typecheck passam.**
- [ ] **Step 5: Commit** `feat(whatsapp): serviço do CRM das respostas`.

### Task 3: Página CRM com quadro de cartões

**Files:**
- Create: `src/modulos/whatsapp/acoes/oficial-crm.ts` (ações finas, padrão de `acoes/oficial-modelos.ts`, `revalidatePath("/whatsapp/crm")`)
- Create: `src/app/(app)/whatsapp/crm/page.tsx`
- Create: `src/modulos/whatsapp/componentes/quadro-crm.tsx` (cliente: colunas, cartões arrastáveis, menu "Mover para…")
- Create: `src/modulos/whatsapp/componentes/painel-contato-crm.tsx` (cliente: painel lateral com histórico, responsável, nota, tags)
- Create: `src/modulos/whatsapp/componentes/filtros-crm.tsx` (filtros via parâmetros de busca: `campanha`, `tag`, `responsavel`, `busca`, `desde`, `limite`) e diálogo "Tags" (renomear/apagar)
- Modify: `src/modulos/whatsapp/componentes/abas-whatsapp.tsx` + `abas-whatsapp.test.ts` — seção nova `{ chave: "crm", rotulo: "CRM", abas: [{ chave: "crm", href: "/whatsapp/crm", rotulo: "Quadro", permissoes: ["whatsapp:oficial"] }] }` entre "Equipe" e "API oficial".

**Interfaces:**
- Consumes: tudo de `crm.ts` (Task 2). Lista de usuários para responsável: o serviço já usado por outras telas em `src/modulos/core/servicos/usuarios.ts`.

- [ ] **Step 1: Teste das abas**: papel com `whatsapp:oficial` vê a seção "CRM" com href `/whatsapp/crm`; papel sem a permissão não vê.
- [ ] **Step 2: Implementar ações, página e componentes.** Página: `exigirPermissaoPagina("whatsapp:oficial")`, cabeçalho "CRM das respostas" com descrição "Quem respondeu aos disparos da API oficial. Arraste o cartão para mudar a etapa; responda pelo aplicativo da Meta.", filtros, faixa de resumo quando `campanha` está escolhida (`resumoCampanhaCrm`), quadro. Cartão: nome, telefone formatado, última resposta (até 80 caracteres), campanha, tempo relativo, chips de tag com a cor, iniciais do responsável. Arrastar: mesmo padrão de `quadro-conteudo.tsx` (atualização otimista, volta ao lugar e mostra erro com `toast` se a ação falhar; soltar na mesma coluna não chama nada). Coluna vazia mostra "Ninguém aqui." "Ver mais" aparece quando `totais[etapa] > cartões mostrados`. Estado vazio geral: "Ainda ninguém respondeu aos disparos."
- [ ] **Step 3: Testes + typecheck + `npx next lint` (ou `npm run lint`) passam.**
- [ ] **Step 4: Commit** `feat(whatsapp): área CRM com quadro das respostas`.

### Task 4: Ligações com relatório e Visão geral

**Files:**
- Modify: `src/modulos/whatsapp/componentes/relatorio-disparo.tsx` (e o page de `src/app/(app)/whatsapp/disparos/[id]/page.tsx` se precisar buscar o resumo)
- Modify: `src/modulos/whatsapp/componentes/visao-geral.tsx` (e sua página/serviço de dados)

**Interfaces:**
- Consumes: `resumoCampanhaCrm`, `contarNovasCrm` (Task 2).

- [ ] **Step 1: Relatório do disparo**: bloco "Botões apertados" com `porBotao` (some quando vazio) e link "Ver no CRM" para `/whatsapp/crm?campanha=<id>`.
- [ ] **Step 2: Visão geral**: para quem tem `whatsapp:oficial` e `contarNovasCrm > 0`, aviso "X resposta(s) nova(s) no CRM" com link `/whatsapp/crm`.
- [ ] **Step 3: Testes + typecheck passam** (`npx vitest run src/modulos/whatsapp/`).
- [ ] **Step 4: Commit** `feat(whatsapp): relatório e visão geral apontam para o CRM`.

### Task 5: Gestão de modelos em tabela (pedido extra do Gustavo, 2026-12-10)

Gustavo pediu a tela de Modelos no estilo do Gerenciador da Meta: tabela com situação colorida ("em análise amarelo, aprovado verde e tal").

**Files:**
- Modify: `src/modulos/whatsapp/componentes/oficial-modelos.tsx` (vira tabela), `src/app/(app)/whatsapp/modelos/page.tsx` (filtros por parâmetros de busca: `busca`, `categoria`, `situacao`)
- Modify: `src/modulos/whatsapp/oficial/cliente.ts` (`listarModelos` passa a pedir e devolver `category`), `src/modulos/whatsapp/oficial/modelos.ts` (`sincronizarModelos` atualiza `categoria` local quando a Meta mudou; `ModeloNaTela` ganha a data da última mudança), testes correspondentes (`cliente.test.ts`, `modelos.test.ts`)
- `ModeloOficial.atualizadoEm` já existe. Migração nova para `categoriaMudouEm` ( `prisma/migrations/20261210130000_modelos_atualizado_em/migration.sql`).

**Regras:**
- Cores da situação (chip): Rascunho = cinza; Em análise = amarelo; Aprovado = verde; Recusado = vermelho; Pausado = laranja; Desativado = cinza escuro. Mesmas cores em tema claro e escuro (usar classes com variante `dark:`).
- Colunas: Nome (com prévia do corpo em 1 linha, cortada, embaixo, como na Meta), Categoria, Situação, Cabeçalho (Nenhum/Texto/Imagem/Vídeo), Última atualização, Ações.
- Ações por linha: abrir (expande a linha mostrando o `FormModelo` quando editável — rascunho/recusado — ou a `PreviaModelo`), e o motivo da recusa em vermelho quando recusado.
- Acima da tabela: contadores clicáveis por situação ("Aprovados 1 · Em análise 2 · Recusados 0 · Rascunhos 2") que aplicam o filtro; busca por nome; filtro de categoria.
- Quando a sincronização muda a categoria (a Meta reclassificou), mostrar na linha um aviso amarelo "A Meta mudou a categoria para Marketing" — guardar em campo `categoriaMudouEm DateTime?` (na mesma migração) e mostrar enquanto existir; some quando o modelo for editado e reenviado.
- Mobile: a tabela rola na horizontal ou vira lista; nada pode ficar cortado.

- [ ] **Step 1: Testes**: `listarModelos` do cliente devolve `categoria` a partir de `category` ("MARKETING" → "marketing"); `sincronizarModelos` com local `utilidade` e remoto `MARKETING` grava `categoria:"marketing"` e `categoriaMudouEm`, e conta como atualizado; remoto sem `category` não mexe na categoria.
- [ ] **Step 2: Ver falhar; implementar; testes + typecheck passam.**
- [ ] **Step 3: Commit** `feat(whatsapp): modelos em tabela com situação colorida`.
