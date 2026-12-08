# Páginas de Tarefas (estilo Notion): plano de implementação

> **Para agentes:** sub-skill obrigatória: superpowers:executing-plans (modo escolhido: Native). Os passos usam caixas `- [ ]` para acompanhar o progresso.

**Objetivo:** um segundo tipo de item nos espaços de Tarefas, a Página. Ela tem um editor visual TipTap, subpáginas e um painel com as tarefas de uma lista.

**Arquitetura:**
- Modelo Prisma novo, `PaginaTarefas`. O conteúdo fica num JSON do TipTap, validado por uma regra pura.
- Os serviços `server-only` usam o acesso de Tarefas que já existe. O salvamento usa trava otimista por `versao`.
- A rota `/tarefas/paginas/[paginaId]` monta o editor (client) e o painel, que reaproveita os componentes de Tarefas.

**Tecnologias:** Next.js 16 App Router, Prisma 7 com MySQL, Zod 4, Vitest e TipTap 3.35.0.

**Spec:** `docs/superpowers/specs/2026-12-08-tarefas-paginas-design.md`

## Restrições globais

- TipTap fixado em `3.35.0`, em todos os pacotes `@tiptap/*`: `react`, `pm`, `starter-kit`, `extension-list`, `extension-table`, `extensions`.
- Conteúdo:
  - limite de 1 MB, medido com `JSON.stringify(...).length`;
  - mensagem de erro: "Página grande demais, divida em subpáginas.";
  - `href` só pode ser `http:`, `https:` ou `mailto:`.
- O título tem no máximo 120 caracteres. Vazio, vira "Sem título".
- Mensagem de conflito: "Outra pessoa alterou esta página. Copie o seu texto e recarregue."
- O autosave dispara 1500 ms depois da última digitação. Se falhar, tenta de novo a cada 5000 ms.
- Permissões:
  - criar, mover e excluir exigem `tarefas:gerenciar_listas`;
  - editar o texto, o título e a lista do painel exige `podeEditarTarefa`;
  - ver segue `filtroEspacosVisiveis`.
- Commit só dos arquivos da tarefa, com `git commit -m ... -- <arquivos>`. Arquivo novo: `git add -- <arquivo>` antes.

## Foco da revisão

1. **Salvar com a versão antiga.** Se duas abas salvam com a mesma versão, a segunda recebe o conflito e o texto da primeira continua lá. Teste da Tarefa 3.
2. **Mover para baixo de um descendente.** Mover a página A para baixo da subpágina B, que é filha de A, é recusado com "Uma página não pode ficar dentro dela mesma." Teste da Tarefa 2.
3. **Lista de outro espaço no painel.** É recusada com "Não encontrado.". Teste da Tarefa 3.
4. **Nó desconhecido ou `javascript:` vindos de um cliente alterado.** São recusados pela validação. Teste da Tarefa 1.
5. **Excluir uma página com netos.** Some também tudo o que está abaixo dela, em qualquer nível. Teste da Tarefa 2.

---

### Tarefa 1: dados, validação e esquemas

**Arquivos:**
- Modificar: `prisma/schema.prisma`, criando o modelo `PaginaTarefas` conforme a spec, com as relações `paginas` em `Espaco`, `Lista` e `Usuario`, e a relação própria "Subpaginas".
- Criar: `prisma/migrations/20261208010000_tarefas_paginas/migration.sql`, gerado com `prisma migrate diff`.
- Criar: `src/modulos/tarefas/regras/pagina.ts` e `pagina.test.ts`.
- Criar: `src/modulos/tarefas/esquemas/pagina.ts`. Testes em `esquemas.test.ts`.

**Interfaces produzidas:**
- `validarConteudoPagina(doc: unknown): string | null`, que devolve `null` se o conteúdo é válido ou a mensagem do erro.
  - Nós aceitos: `doc`, `paragraph`, `heading`, `text`, `bulletList`, `orderedList`, `listItem`, `taskList`, `taskItem`, `blockquote`, `codeBlock`, `horizontalRule`, `hardBreak`, `table`, `tableRow`, `tableHeader`, `tableCell`.
  - Marcas aceitas: `bold`, `italic`, `strike`, `code`, `link`, `underline`.
- `descendentes(paginas: {id: string; paiId: string | null}[], raizId: string): string[]`, que devolve os ids abaixo da raiz, sem incluir a raiz.
- `montarArvore<T extends {id; paiId}>(paginas: T[]): (T & {filhas: ...})[]`
- Esquemas Zod:
  - `esquemaNovaPagina {espacoId, paiId?}`
  - `esquemaSalvarPagina {paginaId, versao: int ≥1, titulo, conteudo: unknown}`
  - `esquemaMoverPagina {paginaId, paiId: string | null}`
  - `esquemaListaPainel {paginaId, listaId: string | null}`

- [ ] Escrever testes que falham:
  - **Conteúdo válido:** um doc com heading, taskList e table passa e devolve `null`.
  - **Recusas:**
    - um nó `image` é recusado;
    - um link `javascript:alert(1)` é recusado;
    - um doc com mais de 1 MB devolve a mensagem de tamanho.
  - **Árvore:**
    - `descendentes` com A > B > C devolve `[B, C]`;
    - `montarArvore` aninha as páginas por `paiId`.
  - **Esquema:** um título vazio vira "Sem título", e um título de 121 caracteres é recusado.
- [ ] Rodar `npx vitest run src/modulos/tarefas` e confirmar a FALHA.
- [ ] Implementar as regras, os esquemas, o modelo e a migration (`--from-schema` com a cópia do HEAD). Depois rodar `npx prisma generate`.
- [ ] Rodar os testes e confirmar que PASSAM. Rodar `npx tsc --noEmit` e confirmar que não sai nenhuma linha sobre `tarefas`.
- [ ] Commit `feat(tarefas): modelo e validação das páginas`.

### Tarefa 2: serviços e ações de estrutura (criar, mover, excluir, árvore)

**Arquivos:**
- Criar: `src/modulos/tarefas/servicos/paginas.ts`, `src/modulos/tarefas/acoes/paginas.ts`.
- Modificar: `src/modulos/tarefas/servicos/espacos.ts`. A função `listarArvore` passa a incluir `paginas` (id, titulo, paiId, ordem) com `excluidoEm: null`, na ordem `[ordem asc, titulo asc]`.
- Teste: `src/modulos/tarefas/servicos/paginas.test.ts`, com o Prisma falso no padrão de `comercial/servicos/importacao-meta.test.ts`.

**Interfaces produzidas:**
- `exigirPagina(ator, paginaId)`: devolve a página com o espaço visível, ou lança `ErroNegocio(MENSAGEM_NAO_ENCONTRADO)`.
- `criarPagina(ator, {espacoId, paiId?}): Promise<{id}>`
- `moverPagina(ator, paginaId, paiId | null)`
- `excluirPagina(ator, paginaId)`: faz exclusão suave da página e de todos os descendentes, numa transação.
- Ações `criarPaginaAcao`, `moverPaginaAcao` e `excluirPaginaAcao`, que devolvem `EstadoAcao` e chamam `revalidatePath("/", "layout")`.

- [ ] Testes que falham:
  - **Excluir:** excluir A, com A > B > C, marca `excluidoEm` nas três.
  - **Mover:**
    - mover A para baixo de C dá o erro "Uma página não pode ficar dentro dela mesma.";
    - mover para baixo de uma página de outro espaço dá "Não encontrado.".
  - **Criar:** um colaborador sem `tarefas:gerenciar_listas` recebe `ErroPermissao`.
- [ ] Rodar e confirmar a FALHA. Implementar. Rodar e confirmar que PASSA.
- [ ] Commit `feat(tarefas): criar, mover e excluir páginas`.

### Tarefa 3: carregar, salvar e lista do painel

**Arquivos:**
- Modificar: `servicos/paginas.ts`, `acoes/paginas.ts` e `paginas.test.ts`.

**Interfaces produzidas:**
- `obterPagina(ator, paginaId)`: devolve `{pagina: {id, titulo, conteudo, versao, listaId, espacoId}, caminho: {id, titulo}[], subpaginas: {id, titulo}[], listas: {id, nome}[], podeEditar, podeGerenciar}`.
- `salvarPagina(ator, {paginaId, versao, titulo, conteudo}): Promise<{versao: number}>`
  - Faz um `updateMany` com `where {id, versao}`. Se `count === 0`, lança `ErroNegocio(CONFLITO)`.
  - Valida o conteúdo antes com `validarConteudoPagina`.
- `definirListaPainel(ator, paginaId, listaId | null)`: a lista precisa ser do mesmo espaço e não estar excluída.
- Ações `salvarPaginaAcao`, que devolve `EstadoAcao<{versao}>`, e `definirListaPainelAcao`.

- [ ] Testes que falham:
  - **Versões:** dois salvamentos com `versao: 1`. O primeiro devolve 2, e o segundo dá o erro de conflito.
  - **Conteúdo:** salvar um nó `image` é recusado.
  - **Lista do painel:** uma lista de outro espaço dá "Não encontrado.".
- [ ] Rodar e confirmar a FALHA. Implementar. Rodar e confirmar que PASSA.
- [ ] Commit `feat(tarefas): salvar página com controle de versão`.

### Tarefa 4: editor TipTap

**Arquivos:**
- Instalar: `npm i @tiptap/react@3.35.0 @tiptap/pm@3.35.0 @tiptap/starter-kit@3.35.0 @tiptap/extension-list@3.35.0 @tiptap/extension-table@3.35.0 @tiptap/extensions@3.35.0`
- Criar: `src/modulos/tarefas/componentes/pagina/editor-pagina.tsx` (client).
  - Usa StarterKit com o Link limitado a `protocols: ['http','https','mailto']`, TaskList e TaskItem (`nested: true`), TableKit (`resizable: false`) e Placeholder ("Digite / para inserir um bloco…").
  - Autosave e estado "Salvando…", "Salvo", "Não salvo, tentando de novo" ou a mensagem de conflito.
  - Salva também ao sair, com `beforeunload`.
- Criar: `pagina/barra-editor.tsx`.
  - Botões: H1, H2, H3, B, I, lista, lista numerada, checklist, citação, código, divisória e tabela.
  - Com o cursor numa tabela, aparecem "+ Linha", "+ Coluna", "− Linha", "− Coluna" e "Remover tabela".
- Criar: `pagina/menu-barra.tsx`.
  - Abre ao digitar `/` numa linha vazia e mostra os mesmos blocos da barra.
  - Navega com ↑↓, Enter insere e Esc fecha.
  - Feito com `@tiptap/suggestion`, que já vem como dependência do TipTap.
- Estilos do conteúdo em `src/app/globals.css`, numa classe `.pagina-conteudo`: títulos, listas, checklist com caixinha, tabela com borda e citação. Tudo com os tokens do tema.

- [ ] Rodar `npx tsc --noEmit` e o build, e confirmar que passam.
- [ ] Commit `feat(tarefas): editor visual das páginas`.

### Tarefa 5: rota, painel de tarefas e menu

**Arquivos:**
- Criar: `src/app/(app)/tarefas/paginas/[paginaId]/page.tsx`.
  - Converte o erro em 404, como na página da lista.
  - Monta o caminho, o título editável (input no editor), o editor, a lista de "Subpáginas" no pé e o painel.
- Criar: `pagina/painel-tarefas-pagina.tsx`.
  - Seletor da lista.
  - Grupos por status, que abrem e fecham, com contagem.
  - "Esconder concluídas", guardado em localStorage com a chave `pagina-esconder-concluidas`.
  - `BotaoConcluir`, `NovaTarefaRapida` e um link `?tarefa=` que abre o `PainelTarefa`.
  - Botão de fechar, com o estado guardado em localStorage na chave `pagina-painel-<id>`.
  - No celular, fica abaixo do editor.
- Modificar: `menu-tarefas.tsx`.
  - O `+` do espaço vira um menu com "Nova lista" e "Nova página".
  - As páginas aparecem depois das listas, em árvore, com seta para abrir e fechar e o ícone `FileTextIcon`. O recuo para de crescer no nível 5.
  - Cada página tem, ao passar o mouse, `+` para subpágina e "…" com "Mover para…" e "Excluir".
- Rodar `npx next typegen`.

- [ ] Rodar tsc e build. Testar no navegador: as telas de login seguem em ordem e a rota sem sessão redireciona para `/login`.
- [ ] Commit `feat(tarefas): página com painel de tarefas e menu`.

### Tarefa 6: documentação e revisão final

- [ ] Atualizar `docs/modulos/tarefas.md` (se existir) com a seção "Páginas".
- [ ] Fazer a revisão independente com um Agent de review, somente leitura, sobre o diff completo. Corrigir o que for real.
- [ ] Rodar `npx vitest run`, `npx tsc --noEmit` e `npx next build --webpack`, e confirmar que passam. Fazer commit, conferir com `git log origin/teste..HEAD` e fazer push para `teste`. Depois conferir o deploy com `hosting_get-deployment`.
