# WhatsApp entrega 8: API oficial, modelos e disparos (plano de implementação)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O número oficial (62) 3190-2875 fica ligado ao sistema. O Gustavo cria um modelo, manda para aprovação da Meta, faz um disparo de teste e vê o relatório por pessoa (enviada, entregue, lida, respondida, falhou).

**Architecture:**
- **Cliente da Cloud API:** um módulo próprio (`src/modulos/whatsapp/oficial/`) fala com a Graph API. Usa `VERSAO_GRAPH` de `src/lib/meta-graph.ts` e lê o token só de variável de ambiente.
- **Webhook:** `/api/whatsapp-oficial/webhook` recebe da Meta:
  - o status de cada mensagem;
  - as respostas (com descadastro automático);
  - o status dos modelos;
  - a qualidade do número.
- **Envio:** o cron `envios-whatsapp`, que já existe e roda a cada 5 min, ganha um passo:
  - envia o próximo lote dos disparos aprovados;
  - uma vez por hora, sincroniza os modelos e o estado do número.
- **Telas:** a seção nova "API oficial" ganha as abas Disparos e Modelos. Contatos e Automações ficam para a entrega 9. A Visão geral mostra o número oficial, e Ajustes ganha preços, limite e conexão.

**Tech Stack:** Next.js 16 (Server Components, server actions e route handlers), Prisma 7/MySQL, Vitest, Graph API da Meta `v26.0`.

**Spec:** `docs/superpowers/specs/2026-11-24-whatsapp-central-avisos-api-oficial-design.md`, entrega 8 do §9:
- §7.1, §7.2, §7.4, §7.6 e §8;
- §11, itens 1, 4, 5, 6 e 8;
- §7.3 (contatos) só no mínimo que o disparo precisa.

## Já feito fora do código (2026-12-09)

- WABA `1165195782826944`, número +55 62 3190-2875, nome IPEMaster, conectado. O app é IPEMASTER - CLAUDE (`1511909577474473`), e o token vem do usuário do sistema "Conversions API ipe".
- No hPanel de **teste** já estão:
  - `WHATSAPP_OFICIAL_TOKEN`;
  - `WHATSAPP_OFICIAL_WABA_ID`;
  - `WHATSAPP_OFICIAL_NUMERO_ID` (`1400073463200537`, ainda não confirmado).
- Cartão cadastrado na Meta.
- Faltam `WHATSAPP_OFICIAL_APP_SECRET` e `WHATSAPP_OFICIAL_VERIFICACAO` e a configuração do webhook no app. Isso está na Task 8 (runbook) e em "Depois do envio".

## Escolhas que o spec deixou abertas (rulings do controlador)

1. **Contatos na entrega 8, só o mínimo.**
   - Entra a tabela `ContatoOficial` com sincronização automática a partir de alunos (`Aluno.telefone`) e compradores (`Venda.whatsappCliente`).
   - Para testes, entram também "números digitados" no próprio disparo (até 20).
   - Públicos salvos, importação de planilha, a aba Contatos e o descadastro manual ficam na entrega 9.
2. **Público do disparo nesta entrega:**
   - alunos com matrícula ativa numa turma;
   - compradores de um produto;
   - números digitados.

   O público fica gravado como Json no disparo. A lista de pessoas é congelada na aprovação (`EnvioOficial` criados ali), para o relatório bater com o número aprovado.
3. **Marketing:** `consentimentoMarketing` já existe (padrão `false`). Um disparo com modelo de marketing só inclui quem tem consentimento, e até a entrega 9 isso dá zero. A tela mostra o motivo ("sem consentimento de marketing").
4. **Descadastro automático** já nesta entrega, porque o webhook recebe as respostas e é proteção barata. Gatilhos:
   - texto "SAIR", "PARAR", "PARE", "CANCELAR" ou "DESCADASTRAR" (sem acento, minúsculo, mensagem inteira com no máximo 3 palavras);
   - toque num botão de resposta rápida com o texto "Não quero receber".
5. **Horário de envio:** os disparos também só saem entre **8h e 20h** de São Paulo, como os avisos. O que vencer fora desse horário espera a próxima janela.
6. **App ID para upload de exemplo:** lido de `GET /app` com o próprio token. Não precisa de variável nova.
7. **Mídia:**
   - imagem (JPEG/PNG até 5 MB) ou vídeo (MP4 até **15 MB**, porque `MEDIUMBLOB` vai até 16 MB);
   - o upload é por route handler (multipart), não por server action, que tem limite de 2 MB;
   - a mídia é servida em `/api/whatsapp-oficial/midia/[nome]`, rota pública com nome aleatório de 32 hex.
8. **Preços iniciais (US$ por mensagem, Brasil), editáveis em Ajustes:**
   - utilidade `0,0068` (6.800 micro-US$);
   - marketing `0,0625` (62.500 micro-US$).

   O limite mensal padrão é US$ 50. O gasto do mês é a soma de `custoMicroUsd` dos envios aceitos pela Meta no mês de São Paulo.
9. **Limite diário do número:**
   - vem do `messaging_limit_tier` lido da Meta (`TIER_250` → 250, `TIER_1K` → 1.000 e assim por diante, `TIER_UNLIMITED` → 100.000);
   - sem leitura, vale 250;
   - conta os envios aceitos nas últimas 24 h.
10. **Resposta ligada a um envio:**
    - ao envio cujo `wamid` é o `context.id` da resposta;
    - senão, ao último envio para o mesmo contato nas 72 h anteriores;
    - senão, a nenhum.

## Global Constraints

### Banco e dados
- Nunca usar `contains`/`startsWith`/`endsWith` do Prisma. Buscas por texto são feitas em memória.
- Telefone do contato:
  - só dígitos, com 55 e nono dígito: `"55" + chaveTelefone(digitos)`;
  - é válido só se `chaveTelefone` devolve 10 ou 11 dígitos;
  - é único em `ContatoOficial.telefone`.
- Datas: São Paulo é UTC-3 fixo. Usar `diaEmSaoPaulo` (`@/modulos/tarefas/regras/prazo`) para "dia" e "mês".
- Dinheiro em micro-US$ (`Int`), como em `UsoIa`.

### Meta
- Base: `BASE_GRAPH` de `src/lib/meta-graph.ts` (`v26.0`). O token vai só no header `Authorization: Bearer`, nunca na URL.
- Variáveis de ambiente:
  - `WHATSAPP_OFICIAL_TOKEN`
  - `WHATSAPP_OFICIAL_NUMERO_ID`
  - `WHATSAPP_OFICIAL_WABA_ID`
  - `WHATSAPP_OFICIAL_APP_SECRET`
  - `WHATSAPP_OFICIAL_VERIFICACAO`

  Sem as três primeiras, a área mostra "API oficial não configurada" e nada é enviado. Nenhuma função lança por falta delas fora do envio.
- Erros da Meta viram mensagem em português. O erro original nunca é logado (só `codigo`).
- Idioma dos modelos: sempre `pt_BR`.
- Nome do modelo: `/^[a-z0-9_]{1,512}$/`.
- Corpo: até 1.024 caracteres, com variáveis `{{1}}..{{n}}` em sequência, sem pular número, e um exemplo por variável.
- Cabeçalho de texto: até 60 caracteres e no máximo 1 variável.
- Rodapé: até 60 caracteres.
- Botões: no máximo 3, todos do mesmo tipo (`url` ou `resposta`). Texto até 25 caracteres. URL `https://`.

### Envio
- Um envio nunca é mandado duas vezes sem ação humana:
  - claim `pendente → enviando` com `updateMany` condicional antes de chamar a Meta;
  - um envio preso em `enviando` há mais de 10 min vira `falhou` com "A Meta não confirmou o envio.".
- Até **300 envios por execução do cron**, só entre 8h e 20h de São Paulo e dentro do limite diário (ruling 9).
- O status só anda para frente: `enviado` < `entregue` < `lido`. `falhou` só vale a partir de `pendente`, `enviando` ou `enviado`.
- Um contato descadastrado nunca recebe: ele sai na aprovação, e o envio vira `cancelado` com "Descadastrado." se descadastrar depois da aprovação.
- Aprovar exige:
  - modelo `aprovado`;
  - ao menos 1 pessoa;
  - `agendadoPara` no futuro ou agora;
  - `custoEstimado + gastoDoMes ≤ limiteMensal`. Senão, `ErroNegocio` com "O custo estimado passa do limite do mês (US$ X de US$ Y).".

### Permissões, auditoria, logs e commits
- Nova permissão `whatsapp:oficial` (admin e gestor, em `WHATSAPP_GESTAO`) para tudo da API oficial.
- Auditoria (`registrarAuditoria`) ao:
  - criar e editar modelo;
  - enviar modelo para aprovação;
  - subir mídia;
  - criar, editar, aprovar e cancelar disparo;
  - reenviar falhas;
  - mudar os ajustes da API oficial.

  O diff leva só ids, contagens e valores de configuração, nunca texto de mensagem nem telefone.
- Logs (`console.*`) nunca levam telefone, texto de mensagem ou token.
- Commits só dos arquivos da tarefa, por caminho. A mensagem termina com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Nunca `git add -A`, stash, reset ou trocar de branch. Outras sessões commitam na mesma branch `teste`.
- Typecheck: `DATABASE_URL=mysql://u:p@127.0.0.1:3306/x npx next typegen && DATABASE_URL=mysql://u:p@127.0.0.1:3306/x npx tsc --noEmit`.
- Testes: `npx vitest run`.
- Migration: gerar com `npx prisma migrate diff --from-schema <schema do HEAD> --to-schema prisma/schema.prisma --script`, porque não existe banco local.

## Review Focus

1. **Webhook falso ou repetido:**
   - assinatura inválida, ausente ou de outro tamanho → 401 sem processar nada;
   - o mesmo status ou a mesma resposta chegando duas vezes não duplica `RespostaOficial` (único por `wamid`) nem faz o status voltar.
2. **Cron em paralelo ou que cai no meio:** nenhuma pessoa recebe duas vezes. Valem o claim condicional por envio, o `@@unique([disparoId, contatoId])` e a regra dos 10 min. Aprovar não cria envios repetidos para o mesmo telefone (dedupe por contato).
3. **Variáveis do token ausentes ou token sem permissão:** as telas abrem e mostram "API oficial não configurada" ou o erro traduzido. O cron devolve `{ oficial: { configurada: false } }` sem lançar. O resto do `envios-whatsapp` (os avisos) segue normalmente.
4. **Telefone ruim:** vazio, curto, fixo sem DDD ou repetido entre aluno e venda → sai da contagem como "inválido" ou "repetido", e a tela mostra quantos.
5. **Modelo muda depois da aprovação do disparo:** se a Meta pausar ou recusar o modelo, os envios ainda `pendente` desse disparo viram `cancelado` com "O modelo não está mais aprovado na Meta.", e o disparo fica `concluido`.

---

### Task 1: Banco, permissão e regras puras

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20261209130000_whatsapp_oficial/migration.sql`
- Modify: `src/lib/permissoes.ts` (+ o teste de permissões existente)
- Create: `src/modulos/whatsapp/oficial/regras.ts` (+ `regras.test.ts`)

**Interfaces (produz):**
- Prisma, enums:
  - `CategoriaModeloOficial { utilidade marketing }`
  - `CabecalhoModeloOficial { nenhum texto imagem video }`
  - `SituacaoModeloOficial { rascunho em_analise aprovado recusado pausado desativado }`
  - `OrigemContatoOficial { aluno venda manual }`
  - `SituacaoDisparoOficial { rascunho aprovado enviando concluido cancelado }`
  - `SituacaoEnvioOficial { pendente enviando enviado entregue lido falhou cancelado }`
- `model MidiaOficial` (`midias_oficial`):
  - `id`, `nome String @unique @db.Char(32)` (hex aleatório), `tipo String @db.VarChar(40)` (mime), `tamanho Int`, `dados Bytes @db.MediumBlob`;
  - `handleExemplo String? @db.VarChar(255)` (identificador do upload na Meta), `criadoPorId`, `criadoEm`.
- `model ModeloOficial` (`modelos_oficial`):
  - `id`, `nome String @unique @db.VarChar(512)`, `categoria`, `cabecalho @default(nenhum)`, `cabecalhoTexto String? @db.VarChar(60)`;
  - `midiaId String?` (FK `MidiaOficial`, SetNull), `corpo String @db.Text`, `exemplos Json` (`string[]`), `rodape String? @db.VarChar(60)`, `botoes Json` (`{ tipo: "url" | "resposta"; texto: string; url?: string }[]`);
  - `situacao @default(rascunho)`, `motivo String? @db.VarChar(255)`, `metaId String? @unique @db.VarChar(64)`, `sugestao Boolean @default(false)`;
  - `enviadoParaAprovacaoEm DateTime?`, `criadoPorId String?`, `criadoEm`, `atualizadoEm`.
- `model ContatoOficial` (`contatos_oficial`):
  - `id`, `telefone String @unique @db.VarChar(15)`, `nome String @db.VarChar(150)`, `origem`, `alunoId String?` (FK `Aluno`, SetNull);
  - `consentimentoEm DateTime @default(now())`, `consentimentoMarketing Boolean @default(false)`, `descadastradoEm DateTime?`, `motivoDescadastro String? @db.VarChar(60)`, `criadoEm`, `atualizadoEm`.
- `model DisparoOficial` (`disparos_oficial`):
  - `id`, `titulo String @db.VarChar(120)`, `modeloId` (FK, Restrict);
  - `publico Json`, `variaveis Json` (`{ [n: string]: { tipo: "fixo"; valor: string } | { tipo: "campo"; campo: CampoVariavel } }`), `agendadoPara DateTime`, `situacao @default(rascunho)`;
  - `custoEstimadoMicroUsd Int @default(0)`, `aprovadoPorId String?`, `aprovadoEm DateTime?`, `criadoPorId String?`, `criadoEm`, `atualizadoEm`;
  - `@@index([situacao, agendadoPara])`.
- `model EnvioOficial` (`envios_oficial`):
  - `id`, `disparoId` (Cascade), `contatoId` (FK, Cascade), `parametros Json` (valores já resolvidos);
  - `wamid String? @unique @db.VarChar(128)`, `situacao @default(pendente)`, `erro String? @db.VarChar(255)`, `custoMicroUsd Int @default(0)`, `tentativas Int @default(0)`;
  - `enviadoEm DateTime?`, `entregueEm DateTime?`, `lidoEm DateTime?`, `atualizadoEm`;
  - `@@unique([disparoId, contatoId])`, `@@index([situacao])`, `@@index([enviadoEm])`.
- `model RespostaOficial` (`respostas_oficial`):
  - `id`, `wamid String @unique @db.VarChar(128)`, `contatoId String?` (SetNull), `envioId String?` (SetNull);
  - `texto String @db.Text` (cortado em 1.000), `descadastrou Boolean @default(false)`, `recebidaEm DateTime`.
- `ConfiguracaoWhatsapp` ganha:
  - `precoUtilidadeMicroUsd Int @default(6800)`;
  - `precoMarketingMicroUsd Int @default(62500)`;
  - `limiteOficialMicroUsd Int @default(50000000)`;
  - `estadoOficial Json?` (`{ nome, telefone, qualidade, limiteTier, lidoEm }`);
  - `modelosSincronizadosEm DateTime?`.
- Permissão `"whatsapp:oficial"` no tipo `Permissao` e em `WHATSAPP_GESTAO`.
- Exportações de `oficial/regras.ts`:
  - `MAX_LOTE = 300`, `PRESO_MIN = 10`, `MAX_NUMEROS_DIGITADOS = 20`, `MAX_VIDEO_BYTES = 15 * 1024 * 1024`, `MAX_IMAGEM_BYTES = 5 * 1024 * 1024`.
  - `type CampoVariavel = "nome" | "primeiro_nome" | "turma" | "data_formatura"`.
  - `telefoneOficial(digitos: string | null | undefined): string | null`: `"55"+chave`, ou `null` se inválido.
  - `variaveisDoTexto(texto: string): number[]`: números das `{{n}}`, em ordem e sem repetir.
  - `validarModelo(m: EntradaModelo): string | null`: as regras de Meta do Global Constraints; devolve a primeira mensagem de erro.
  - `limiteDoTier(tier: string | null | undefined): number`
  - `custoEstimado(pessoas: number, categoria: CategoriaModeloOficial, precos: { utilidade: number; marketing: number }): number`
  - `dentroDoHorario(agora: Date): boolean`: 8h ≤ hora SP < 20h.
  - `proximaSituacao(atual: SituacaoEnvioOficial, nova: "enviado" | "entregue" | "lido" | "falhou"): SituacaoEnvioOficial | null`: `null` = ignorar.
  - `ehDescadastro(texto: string): boolean`
  - `componentesDoEnvio(modelo, parametros: string[], linkMidia: string | null)`: monta o array `components` da Meta (header de mídia com `link`, body com `{type:"text", text}`).

- [ ] **Step 1: Testes que falham** em `regras.test.ts`:
  - `telefoneOficial("62991234567")` → `"5562991234567"`; `telefoneOficial("6291234567")` → `"5562991234567"`; `telefoneOficial("123")` → `null`; `telefoneOficial(null)` → `null`.
  - `variaveisDoTexto("Oi {{1}}, sua turma {{2}} começa {{3}}. {{1}}")` → `[1,2,3]`.
  - `validarModelo`:
    - um corpo com `{{1}}` e `{{3}}` → mensagem com "em sequência";
    - um nome `"Boas Vindas"` → mensagem com "letras minúsculas";
    - 4 botões → mensagem com "3 botões";
    - botões `url` e `resposta` misturados → mensagem com "mesmo tipo";
    - faltando exemplo para `{{2}}` → mensagem com "exemplo";
    - um modelo válido → `null`.
  - `limiteDoTier("TIER_1K")` → 1000; `limiteDoTier(undefined)` → 250; `limiteDoTier("TIER_UNLIMITED")` → 100000.
  - `custoEstimado(10, "marketing", {utilidade:6800, marketing:62500})` → 625000.
  - `dentroDoHorario(new Date("2026-12-09T10:59:00Z"))` (7h59 SP) → false; `"2026-12-09T11:00:00Z"` → true; `"2026-12-09T23:00:00Z"` (20h) → false.
  - `proximaSituacao("lido","entregue")` → `null`; `proximaSituacao("enviado","lido")` → `"lido"`; `proximaSituacao("entregue","falhou")` → `null`; `proximaSituacao("enviando","falhou")` → `"falhou"`.
  - `ehDescadastro("  Sair ")` → true; `ehDescadastro("quero parar de receber")` → false (4 palavras); `ehDescadastro("PARE")` → true; `ehDescadastro("Não quero receber")` → true.
  - `componentesDoEnvio` com vídeo e 2 parâmetros → `[{type:"header",parameters:[{type:"video",video:{link}}]},{type:"body",parameters:[{type:"text",text:"A"},{type:"text",text:"B"}]}]`. Sem mídia e sem parâmetros → `[]`.
- [ ] **Step 2:** rodar o teste e ver FAIL.
- [ ] **Step 3:** implementar o schema, a migration, a permissão e as regras.
- [ ] **Step 4:** `npx prisma validate` (com o DATABASE_URL fictício), typecheck e `npx vitest run src/modulos/whatsapp src/lib` → PASS.
- [ ] **Step 5:** commit `feat(whatsapp): tabelas e regras da API oficial`.

### Task 2: Cliente da Cloud API

**Files:**
- Create: `src/modulos/whatsapp/oficial/cliente.ts` (+ `cliente.test.ts`, com `fetch` falso)

**Interfaces:**
- Consumes: `BASE_GRAPH`, `ErroMeta` de `src/lib/meta-graph.ts`; `componentesDoEnvio` (Task 1).
- Produces:
  - `type ConfigOficial = { token: string; numeroId: string; wabaId: string }`
  - `lerConfigOficial(env = process.env): ConfigOficial | null`: `null` se faltar alguma das três.
  - `criarClienteOficial(config: ConfigOficial, fetchFn: typeof fetch = fetch)` devolve:
    - `estadoNumero(): Promise<{ nome: string; telefone: string; qualidade: string; limiteTier: string | null }>`: GET `/{numeroId}?fields=verified_name,display_phone_number,quality_rating,messaging_limit_tier`;
    - `enviarModelo(para: string, modelo: { nome: string; idioma: "pt_BR" }, componentes: unknown[]): Promise<{ wamid: string }>`: POST `/{numeroId}/messages`;
    - `criarModelo(corpoMeta: unknown): Promise<{ metaId: string; situacao: string }>`: POST `/{wabaId}/message_templates`;
    - `listarModelos(): Promise<{ metaId: string; nome: string; situacao: string; motivo: string | null }[]>`: GET `/{wabaId}/message_templates?fields=id,name,status,rejected_reason&limit=100`, seguindo `paging.next` só na origem da Graph;
    - `subirExemplo(bytes: Uint8Array, tipo: string): Promise<string>`: `GET /app` (id do app), depois `POST /{appId}/uploads?file_length=&file_type=` (devolve `id` da sessão), depois `POST /{sessao}` com header `file_offset: 0` e o corpo binário (devolve `h`). Nesta chamada, o header é `Authorization: OAuth <token>`.
    - `inscreverApp(): Promise<void>`: POST `/{wabaId}/subscribed_apps`.
  - `corpoModeloMeta(m: ModeloOficial & { midia: { handleExemplo: string | null } | null }): unknown`: monta o JSON de criação (`name`, `language:"pt_BR"`, `category: "UTILITY" | "MARKETING"`, `components` com `example.body_text`, `example.header_handle`, botões `URL`/`QUICK_REPLY`).
  - `traduzirErroOficial(codigo, mensagem): string`. Pelo menos:
    - 190 → "O token da Meta venceu ou foi revogado.";
    - 10 e 200 → "O token não tem permissão para o WhatsApp.";
    - 131026 → "Este número não tem WhatsApp.";
    - 131047 → "Passou a janela de 24 h: só modelo aprovado.";
    - 132001 → "O modelo não existe ou não está aprovado.";
    - 133010 → "O número oficial ainda não foi registrado na Meta.";
    - 131056 e 80007 → "Muitos envios seguidos; tente mais tarde.";
    - outros → "A Meta recusou: código {codigo}.".
  - Todo erro vira `ErroMeta` com essa mensagem. O token nunca vai na URL nem em mensagem de erro.

- [ ] **Step 1: Testes que falham:**
  - `lerConfigOficial({})` → `null`; com as três variáveis → objeto.
  - `enviarModelo` faz POST na URL `.../v26.0/1400073463200537/messages` com header `Authorization: Bearer T` e corpo `{messaging_product:"whatsapp", to, type:"template", template:{name, language:{code:"pt_BR"}, components}}`, e devolve o `wamid` de `messages[0].id`.
  - A Meta responde `{error:{code:131026}}` → rejeita com `ErroMeta` "Este número não tem WhatsApp." e a mensagem não contém o token.
  - `fetch` lança → `ErroMeta("Não foi possível falar com a Meta.")`.
  - `listarModelos` com `paging.next` para outra origem → rejeita.
  - `subirExemplo` faz 3 chamadas na ordem certa e devolve o `h`.
  - `corpoModeloMeta` de um modelo com vídeo, corpo com `{{1}}`, exemplos `["Ana"]` e 1 botão url → `category:"UTILITY"`, `HEADER` com `format:"VIDEO"` e `example.header_handle:[h]`, `BODY` com `example.body_text:[["Ana"]]` e `BUTTONS` com `type:"URL"`.
- [ ] **Step 2–4:** FAIL → implementar → PASS + typecheck.
- [ ] **Step 5:** commit `feat(whatsapp): cliente da API oficial da Meta`.

### Task 3: Webhook

**Files:**
- Create: `src/modulos/whatsapp/oficial/webhook.ts` (+ `webhook.test.ts`)
- Create: `src/app/api/whatsapp-oficial/webhook/route.ts`

**Interfaces:**
- Consumes: Task 1 (`proximaSituacao`, `ehDescadastro`, `telefoneOficial`); Task 2 (`traduzirErroOficial`); `descreverErro` (`@/modulos/nexu/servicos/descrever-erro`).
- Produces:
  - `assinaturaValida(corpo: string, cabecalho: string | null, segredo: string | undefined): boolean`: `sha256=` + HMAC-SHA256 hex, comparado com `timingSafeEqual`. Sem segredo ou cabeçalho → `false`.
  - `verificarAssinatura(params: URLSearchParams, segredo: string | undefined): string | null`: devolve `hub.challenge` se `hub.mode==="subscribe"` e `hub.verify_token` bate; senão `null`.
  - `processarWebhook(corpo: unknown, agora: Date): Promise<{ status: number; respostas: number; modelos: number; descadastros: number }>`. Percorre `entry[].changes[]`:
    - `field:"messages"`, com `value.statuses[]`:
      - atualiza o `EnvioOficial` pelo `wamid` usando `proximaSituacao`;
      - grava `entregueEm` e `lidoEm` (de `timestamp`);
      - em `failed`, `erro = traduzirErroOficial(errors[0].code, ...)`.
    - `field:"messages"`, com `value.messages[]`:
      - acha ou cria o `ContatoOficial` pelo `from` (cria com origem `manual` e nome `contacts[0].profile.name` ou "Sem nome");
      - grava `RespostaOficial` (ignora `P2002` de `wamid`). O texto vem de `text.body`, ou de `button.text`, ou de `interactive.button_reply.title`, ou é "[mídia]";
      - liga ao envio (ruling 10);
      - se `ehDescadastro`, grava `descadastradoEm` e `motivoDescadastro:"resposta"`, e cancela os envios `pendente` do contato com "Descadastrado.".
    - `field:"message_template_status_update"`: acha o `ModeloOficial` por `metaId` (`message_template_id`) e mapeia `APPROVED`→`aprovado`, `REJECTED`→`recusado` (com `motivo`=`reason`), `PAUSED`→`pausado`, `DISABLED`→`desativado`, `PENDING`→`em_analise`. Se saiu de `aprovado`, cancela os envios `pendente` dos disparos desse modelo com "O modelo não está mais aprovado na Meta." (Review Focus 5).
    - `field:"phone_number_quality_update"`: atualiza `estadoOficial.qualidade` e `limiteTier` (de `current_limit`).
    - Outros: ignora.
- Rota:
  - `GET` → `verificarAssinatura` com `WHATSAPP_OFICIAL_VERIFICACAO`: 200 com o challenge em texto, ou 403.
  - `POST`:
    - lê `await request.text()` e confere `assinaturaValida` com `WHATSAPP_OFICIAL_APP_SECRET` (401 se inválida);
    - faz `JSON.parse`, com 400 se inválido;
    - `processarWebhook`. Erro interno → log só com `descreverErro` e resposta 200 (para a Meta não repetir sem fim). Sucesso → 200 `{ok:true}`.
  - `export const dynamic = "force-dynamic"`.

- [ ] **Step 1: Testes que falham** (prisma falso, no padrão de `servicos/avisos.test.ts`):
  - `assinaturaValida` com o HMAC certo → true; um byte trocado → false; cabeçalho de outro tamanho → false; sem segredo → false.
  - `verificarAssinatura` com o token certo → challenge; com o errado → `null`.
  - status `delivered` e depois `sent` do mesmo wamid → fica `entregue`.
  - `read` → `lido` com `lidoEm`.
  - `failed` com 131026 → `falhou` com "Este número não tem WhatsApp.".
  - Mensagem "Sair" de um telefone sem contato → cria o contato, `RespostaOficial.descadastrou=true`, `descadastradoEm` preenchido, e o envio `pendente` dele vira `cancelado`.
  - A mesma mensagem 2 vezes → 1 `RespostaOficial`.
  - Resposta com `context.id` = wamid de um envio → `envioId` desse envio.
  - Modelo `APPROVED` → `aprovado`; `REJECTED` com reason → `recusado` + motivo. `PAUSED` de um modelo com disparo em andamento → os pendentes ficam `cancelado`.
- [ ] **Step 2–4:** FAIL → implementar → PASS + typecheck.
- [ ] **Step 5:** commit `feat(whatsapp): webhook da API oficial`.

### Task 4: Modelos (serviços, mídia e tela)

**Files:**
- Create: `src/modulos/whatsapp/oficial/modelos.ts` (+ `modelos.test.ts`)
- Create: `src/modulos/whatsapp/oficial/sugestoes.ts`: os 4 modelos sugeridos
- Create: `src/modulos/whatsapp/acoes/oficial-modelos.ts`
- Create: `src/app/api/whatsapp-oficial/midia/route.ts` (POST upload, logado) e `src/app/api/whatsapp-oficial/midia/[nome]/route.ts` (GET público)
- Create: `src/app/(app)/whatsapp/modelos/page.tsx`, `src/modulos/whatsapp/componentes/oficial-modelos.tsx`, `form-modelo.tsx` ("use client"), `previa-modelo.tsx`
- Modify: `src/modulos/whatsapp/componentes/abas-whatsapp.tsx` (+ teste): seção nova `oficial` ("API oficial") entre "Equipe" e "Configurações", com as abas `disparos` (`/whatsapp/disparos`, "Disparos") e `modelos` (`/whatsapp/modelos`, "Modelos"), as duas com `whatsapp:oficial`.

**Interfaces:**
- Consumes: Tasks 1–2.
- Produces:
  - `listarModelos(ator): Promise<ModeloNaTela[]>`. Na primeira vez que não existe nenhum modelo, cria as 4 sugestões (`sugestao:true`, `rascunho`), idempotente por `nome`.
  - `salvarModelo(ator, dados: unknown): Promise<{ id: string }>`:
    - zod + `validarModelo`;
    - só edita em `rascunho` ou `recusado` (o recusado volta a `rascunho`);
    - o nome não muda depois de enviado.
  - `enviarParaAprovacao(ator, id)`:
    - exige `rascunho`;
    - se tem mídia sem `handleExemplo`, chama `subirExemplo` e grava;
    - `criarModelo(corpoModeloMeta(...))` → `em_analise` (ou a situação devolvida) + `metaId` + `enviadoParaAprovacaoEm`;
    - um erro da Meta vira `ErroNegocio` com a mensagem traduzida.
  - `sincronizarModelos(agora): Promise<{ atualizados: number }>`: `listarModelos` da Meta → atualiza por `metaId` (e por `nome` se ainda sem `metaId`), aplicando a mesma regra de cancelamento do webhook. Grava `modelosSincronizadosEm`.
  - `salvarMidia(ator, arquivo: File): Promise<{ id: string; nome: string }>`:
    - confere o tipo real pelos primeiros bytes (JPEG `FF D8 FF`, PNG `89 50 4E 47`, MP4 `ftyp` nos bytes 4–7) e os limites da Task 1;
    - `nome` = 16 bytes aleatórios em hex.
  - Rota GET `/api/whatsapp-oficial/midia/[nome]`:
    - devolve os bytes com o `Content-Type` guardado e `Cache-Control: public, max-age=86400`;
    - 404 se o nome não tem 32 hex ou não existe.
  - Sugestões, com a categoria e o texto exatos:
    - `boas_vindas_onboarding` (utilidade, cabeçalho vídeo): "Olá, {{1}}! Seja bem-vindo(a) à IPEMaster. 🎉 Preparamos um vídeo rápido explicando os seus primeiros passos na {{2}}. Qualquer dúvida, é só responder esta mensagem."
    - `aviso_formatura` (utilidade): "Olá, {{1}}! A formatura da {{2}} será em {{3}}. Em breve enviaremos os detalhes. Parabéns pela conquista! 🎓"
    - `follow_up_lead` (marketing): "Oi, {{1}}! Vi que você se interessou pelos nossos cursos. Posso te ajudar a escolher a melhor opção?", com o botão de resposta "Não quero receber".
    - `fim_de_ano` (marketing): "{{1}}, toda a equipe IPEMaster deseja a você um ótimo fim de ano! Obrigado por fazer parte da nossa história. ✨", com o botão de resposta "Não quero receber".
  - Ações: padrão `tratarErroAcao`, com `revalidatePath("/whatsapp/modelos")`.
- Página `/whatsapp/modelos` (exige `whatsapp:oficial`):
  - lista de cartões com nome, categoria, selo da situação, motivo da recusa e "Sugestão";
  - botões "Novo modelo" e "Sincronizar com a Meta";
  - formulário com campos para nome, categoria, cabeçalho (nenhum, texto, imagem ou vídeo, com upload por `fetch` para a rota de mídia), corpo, exemplos (um campo por variável encontrada), rodapé e botões;
  - prévia ao lado, em balão de WhatsApp, com os exemplos no lugar das variáveis;
  - "Enviar para aprovação" com confirmação. Sem configuração, a página mostra o aviso "API oficial não configurada".

- [ ] **Step 1: Testes que falham:**
  - `comercial` → `ErroPermissao` em todas as funções.
  - `listarModelos` com o banco vazio cria 4 sugestões, e chamando de novo continua com 4.
  - `salvarModelo` de um `em_analise` → `ErroNegocio`.
  - `enviarParaAprovacao` com vídeo sem handle chama `subirExemplo` antes de `criarModelo`.
  - Meta responde 132000 → `ErroNegocio` com a mensagem traduzida, e o modelo continua `rascunho`.
  - `sincronizarModelos` muda `em_analise` para `aprovado`.
  - `salvarMidia`:
    - um PNG com extensão .mp4 e tipo `video/mp4` → aceito como `image/png` se ≤ 5 MB;
    - um arquivo de texto → `ErroNegocio`;
    - um vídeo de 16 MB → `ErroNegocio` com "15 MB".
  - Abas: o gestor ganha `disparos` e `modelos` na seção "API oficial"; o comercial não.
- [ ] **Step 2–4:** FAIL → implementar → PASS + typecheck.
- [ ] **Step 5:** commit `feat(whatsapp): modelos da API oficial`.

### Task 5: Contatos mínimos, público e disparos (sem envio)

**Files:**
- Create: `src/modulos/whatsapp/oficial/contatos.ts` (+ teste)
- Create: `src/modulos/whatsapp/oficial/disparos.ts` (+ teste)
- Create: `src/modulos/whatsapp/acoes/oficial-disparos.ts`

**Interfaces:**
- Consumes: Tasks 1, 4. `chaveTelefone` (`regras/captura.ts`).
- Produces:
  - `sincronizarContatos(): Promise<{ criados: number; atualizados: number }>`:
    - percorre os alunos com telefone e as vendas não excluídas com `whatsappCliente`;
    - faz upsert por `telefoneOficial` (aluno → origem `aluno` + `alunoId`; venda → origem `venda`, sem trocar a origem de quem já é `aluno`);
    - nunca mexe em `descadastradoEm` nem em `consentimentoMarketing`.
  - `type Publico = { tipo: "turma"; turmaId: string } | { tipo: "produto"; produtoId: string } | { tipo: "digitados"; telefones: string[] }`.
  - `resolverPublico(publico: Publico, categoria): Promise<{ pessoas: PessoaDoPublico[]; fora: { descadastrados: number; invalidos: number; repetidos: number; semConsentimento: number } }>`:
    - `PessoaDoPublico = { contatoId; nome; turma: string | null; dataFormatura: Date | null }`;
    - `turma`: matrículas `ativa` da turma;
    - `produto`: vendas não excluídas do produto;
    - `digitados`: no máximo 20, cada um vira `ContatoOficial` `manual` com o nome "Contato de teste".

    Começa por `sincronizarContatos()` e deduplica por contato.
  - `valoresDasVariaveis(variaveis, pessoa): string[]`:
    - `primeiro_nome` = primeira palavra do nome;
    - `data_formatura` = `dd/mm/aaaa` ou "a definir";
    - `turma` = nome da turma ou "sua turma".
  - `previaDisparo(ator, dados): Promise<{ pessoas: number; fora: ...; custoEstimadoMicroUsd: number; gastoDoMesMicroUsd: number; limiteMicroUsd: number }>`
  - `salvarDisparo(ator, dados: unknown): Promise<{ id: string }>`:
    - zod: `titulo` (1 a 120), `modeloId`, `publico`, `variaveis` (uma por `{{n}}` do corpo e do cabeçalho), `agendadoPara` (`YYYY-MM-DDTHH:MM` de São Paulo);
    - só em `rascunho`.
  - `aprovarDisparo(ator, id)`:
    - aplica as regras de aprovação do Global Constraints;
    - em transação: claim `rascunho → aprovado` com `updateMany` condicional;
    - `createMany` dos `EnvioOficial` (`pendente`, `parametros` resolvidos) com `skipDuplicates`;
    - grava `custoEstimadoMicroUsd`.
  - `cancelarDisparo(ator, id)`: em `rascunho` ou `aprovado` → `cancelado` e envios `pendente` → `cancelado`. Em `enviando` → para os `pendente` e o disparo vira `concluido`.
  - `reenviarFalhas(ator, id)`: os envios `falhou` de contatos não descadastrados voltam a `pendente` (`tentativas+1`). O disparo volta a `aprovado` se estava `concluido`. Devolve a contagem.
  - `listarDisparos(ator)` e `relatorioDisparo(ator, id)`:
    - contagens enviadas (`enviado`+`entregue`+`lido`), entregues (`entregue`+`lido`), lidas, respondidas (envios com resposta), falhas, canceladas e pendentes;
    - lista por pessoa: nome, telefone mascarado `+55 62 •••••-4567`, situação, erro, `lidoEm`, resposta (texto cortado em 200).
  - `gastoDoMes(agora): Promise<number>`: soma de `custoMicroUsd` dos envios com `enviadoEm` no mês de São Paulo.
  - Todas exigem `whatsapp:oficial` e auditam (`whatsapp.oficial.disparo.criar`, `.editar`, `.aprovar`, `.cancelar`, `.reenviar`, com `{ pessoas: n }`).

- [ ] **Step 1: Testes que falham:**
  - `sincronizarContatos`:
    - aluno "62991234567" e venda "5562991234567" → 1 contato com origem `aluno`;
    - um contato descadastrado continua descadastrado.
  - `resolverPublico` de turma com 3 alunos (1 descadastrado, 1 sem telefone, 1 ok) → 1 pessoa, `descadastrados:1`, `invalidos:1`.
  - Com modelo `marketing` → `pessoas:0`, `semConsentimento:1`.
  - `digitados` com 21 → `ErroNegocio` com "20".
  - `aprovarDisparo`:
    - com modelo `em_analise` → `ErroNegocio`;
    - com custo acima do saldo → `ErroNegocio` com "limite do mês";
    - corrida (count 0) → `ErroNegocio("Este disparo já mudou. Atualize a página.")`;
    - um caso válido cria 1 envio por pessoa e não repete telefone.
  - `valoresDasVariaveis` com `{1:{campo:"primeiro_nome"},2:{fixo:"Turma X"}}` para "Ana Souza" → `["Ana","Turma X"]`.
  - `reenviarFalhas` não devolve à fila um contato descadastrado.
  - `comercial` → `ErroPermissao`.
- [ ] **Step 2–4:** FAIL → implementar → PASS + typecheck.
- [ ] **Step 5:** commit `feat(whatsapp): disparos da API oficial com público e aprovação`.

### Task 6: Envio pelo cron

**Files:**
- Create: `src/modulos/whatsapp/oficial/envio.ts` (+ teste)
- Modify: `src/app/api/cron/[tarefa]/route.ts`

**Interfaces:**
- Consumes: Tasks 1, 2, 4, 5.
- Produces:
  - `enviarLoteOficial(agora: Date, cliente?: ReturnType<typeof criarClienteOficial>): Promise<{ configurada: boolean; enviados: number; falhas: number; presos: number; foraDoHorario: boolean; limiteAtingido: boolean }>`:
    1. Sem `lerConfigOficial()` → `{ configurada:false, ... }` sem consultar o banco.
    2. Envios `enviando` com `atualizadoEm` de mais de 10 min → `falhou` "A Meta não confirmou o envio." (`presos`).
    3. Disparos `aprovado` com `agendadoPara <= agora` → `enviando` (claim condicional).
    4. Fora do horário → para aqui (`foraDoHorario:true`).
    5. Calcula a vaga: `min(MAX_LOTE, limiteDoTier(estadoOficial.limiteTier) − envios com enviadoEm nas últimas 24 h)`. Se ≤ 0, `limiteAtingido:true`.
    6. Pega os `pendente` dos disparos `enviando`, em ordem de `agendadoPara` e `id`, até a vaga. Para cada um:
       - pula e cancela se o contato está descadastrado;
       - pula e cancela se o modelo não está `aprovado`;
       - claim `pendente → enviando` e chama `enviarModelo(contato.telefone, …, componentesDoEnvio(modelo, parametros, linkDaMidia))`, onde o link é `${BETTER_AUTH_URL}/api/whatsapp-oficial/midia/${nome}`;
       - em caso de sucesso → `enviado`, `wamid`, `enviadoEm`, `custoMicroUsd` = preço da categoria;
       - em caso de erro → `falhou` com a mensagem traduzida. Um erro 190, 10 ou 200 (token) interrompe o lote: os já pegos voltam a `pendente`.
    7. Um disparo `enviando` sem nenhum `pendente`/`enviando` → `concluido`.
  - `atualizarEstadoOficial(agora, cliente?)`: `estadoNumero()` → grava `estadoOficial` com `lidoEm`. Nunca lança.
  - No cron `envios-whatsapp`, depois dos avisos e num `try` próprio (falha aqui não muda o resultado dos avisos e vice-versa):
    - `feito.oficial = await enviarLoteOficial(agora)`;
    - se `modelosSincronizadosEm` tem mais de 1 h (ou é nulo) e há config: `sincronizarModelos(agora)` e `atualizarEstadoOficial(agora)`.

    A resposta tem só contagens.

- [ ] **Step 1: Testes que falham** (cliente falso):
  - Sem config → `configurada:false` e o prisma não é chamado.
  - 3 pendentes às 10h SP → 3 `enviarModelo`, 3 `enviado` com wamid e custo, e o disparo `concluido`.
  - Às 21h SP → `foraDoHorario:true` e nenhum envio.
  - Tier 250 com 249 enviados nas últimas 24 h → envia 1.
  - Um envio `enviando` há 11 min → `falhou` "A Meta não confirmou o envio.", e não é reenviado.
  - Erro 190 no 1º de 3 → o 1º fica `falhou`, os outros 2 continuam `pendente`, e o lote para.
  - Um contato descadastrado depois da aprovação → `cancelado` "Descadastrado." e sem chamada à Meta.
  - Dois `enviarLoteOficial` em paralelo sobre os mesmos 2 pendentes (o claim do segundo devolve count 0) → 2 chamadas à Meta no total.
- [ ] **Step 2–4:** FAIL → implementar → PASS + typecheck.
- [ ] **Step 5:** commit `feat(whatsapp): envio dos disparos oficiais pelo cron`.

### Task 7: Telas de disparos, Visão geral e Ajustes

**Files:**
- Create: `src/app/(app)/whatsapp/disparos/page.tsx` e `src/app/(app)/whatsapp/disparos/[id]/page.tsx`
- Create: `src/modulos/whatsapp/componentes/oficial-disparos.tsx`, `form-disparo.tsx` ("use client"), `relatorio-disparo.tsx`
- Create: `src/modulos/whatsapp/oficial/ajustes.ts` (+ teste) e `src/modulos/whatsapp/acoes/oficial-ajustes.ts`
- Modify: `src/app/(app)/whatsapp/configuracoes/page.tsx`
- Modify: `src/modulos/whatsapp/servicos/visao-geral.ts` + `componentes/visao-geral.tsx` (+ teste)

**Interfaces:**
- Consumes: Tasks 2, 4, 5, 6.
- Produces:
  - `obterAjustesOficial(ator): Promise<{ configurada: boolean; webhookPronto: boolean; precos: {...}; limiteMicroUsd: number; gastoDoMesMicroUsd: number; estado: EstadoOficial | null }>`. `webhookPronto` = as variáveis `APP_SECRET` e `VERIFICACAO` existem.
  - `salvarAjustesOficial(ator, { precoUtilidadeUsd, precoMarketingUsd, limiteUsd })`:
    - preços entre 0 e 1 US$;
    - limite entre 0 e 500 US$;
    - auditoria `whatsapp.oficial.ajustes`.
  - `ligarWebhook(ator)`: chama `inscreverApp()` e audita.
  - `panoramaWhatsapp` ganha `oficial: { configurada: boolean; estado: EstadoOficial | null; disparosComFalha: number; proximos: { id; titulo; agendadoPara; pessoas }[] } | null`:
    - `null` para quem não tem `whatsapp:oficial`;
    - uma falha da consulta vira `{ falhou: true }`, no mesmo padrão de `avisos`.
- Telas:
  - `/whatsapp/disparos`:
    - lista com título, modelo, data, situação e as contagens enviadas/entregues/lidas/falhas;
    - botão "Novo disparo";
    - formulário com:
      - título;
      - modelo (só aprovados);
      - público (turma, produto ou números digitados, um por linha);
      - variáveis (para cada `{{n}}`: "texto fixo" ou um campo — nome, primeiro nome, turma, data de formatura);
      - data e hora.
    - "Ver prévia" mostra pessoas, quem ficou de fora (por motivo), o custo estimado e o saldo do mês. Depois vêm Salvar, Aprovar e Cancelar.
  - `/whatsapp/disparos/[id]`:
    - números grandes (enviadas, entregues, lidas, respondidas, falhas);
    - tabela por pessoa;
    - botão "Reenviar para quem falhou" (só se houver falhas).
  - Ajustes, cartão "API oficial", visível com `whatsapp:oficial`:
    - estado do número (nome, telefone, qualidade, limite do dia) ou "API oficial não configurada";
    - situação do webhook;
    - botão "Ligar avisos da Meta" (`ligarWebhook`);
    - preços, limite mensal e gasto do mês.
  - Visão geral:
    - no cartão Números, a linha "API oficial" com ● ativo, a qualidade e o limite/dia (ou "não configurada");
    - em Pontos de atenção, "N disparos com falhas" com link para `/whatsapp/disparos`;
    - em Próximos envios, os disparos `aprovado`/`enviando` dos próximos 7 dias, junto com os avisos ("→ N pessoas").

- [ ] **Step 1: Testes que falham:**
  - `salvarAjustesOficial` com preço 2 → `ErroNegocio`.
  - `comercial` → `ErroPermissao`.
  - `panoramaWhatsapp` para o gestor traz `oficial` com `disparosComFalha`; para quem não tem a permissão, `oficial: null`.
  - Uma falha na consulta dos disparos → `oficial.falhou: true`, e o resto do panorama continua.
- [ ] **Step 2–4:** FAIL → implementar → PASS + typecheck.
- [ ] **Step 5:** commit `feat(whatsapp): telas de disparos e estado da API oficial`.

### Task 8: Documentação e runbook

**Files:**
- Create: `docs/runbooks/whatsapp-api-oficial.md`:
  - as variáveis e de onde vem cada uma:
    - o `APP_SECRET` em developers.facebook.com → app IPEMASTER - CLAUDE → Configurações do app → Básico → Chave secreta;
    - o `VERIFICACAO` vem de `openssl rand -hex 32`;
  - a configuração do webhook no app: produto WhatsApp → Configuração, com:
    - URL de callback `https://teste.plataformaipemaster.com.br/api/whatsapp-oficial/webhook`;
    - o token de verificação;
    - os campos `messages`, `message_template_status_update` e `phone_number_quality_update`;
  - o botão "Ligar avisos da Meta" em Ajustes;
  - como conferir o ID do número (`GET /{waba}/phone_numbers` pelo Explorador da Graph API, ou o estado em Ajustes);
  - o que fazer com o erro 133010 (registrar o número com PIN de 6 dígitos em `POST /{numero}/register`);
  - preços e limite;
  - "nunca colar token no chat".
- Modify: `docs/modulos/whatsapp.md`: seção "API oficial" (modelos, disparos, descadastro, limites, quem aprova).
- Modify: `docs/lgpd/whatsapp-textos.md`: frase sobre mensagens pela API oficial, com descadastro por "SAIR".

- [ ] **Step 1:** escrever.
- [ ] **Step 2:** commit `docs(whatsapp): API oficial`.

## Depois do envio (controlador)

1. Push para `teste` e conferir o deploy e a migration.
2. O Gustavo cola `WHATSAPP_OFICIAL_APP_SECRET` e `WHATSAPP_OFICIAL_VERIFICACAO` no hPanel de teste, com Claude guiando um passo por vez.
3. Configurar o webhook no app da Meta (Claude pelo Chrome, com o OK do Gustavo) e apertar "Ligar avisos da Meta" em Ajustes.
4. Conferir em Ajustes o estado do número. Isso confirma o token e o ID `1400073463200537`.
5. O Gustavo envia o modelo `aviso_formatura` para aprovação, espera o "aprovado" e faz um disparo de teste para o próprio celular (números digitados). Pronto quando o relatório mostra "entregue" e "lida".
