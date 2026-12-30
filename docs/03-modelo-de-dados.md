# 03 — Modelo de dados

Visão geral das entidades e de como os módulos se relacionam. Os campos detalhados de cada entidade estão no doc do módulo (`docs/modulos/`).

## Convenções
- **Banco:** MySQL 8 (Hostinger), charset `utf8mb4`, collation `utf8mb4_unicode_ci` nas tabelas **e na conexão** (`src/lib/url-banco.ts`). Sem isso, o LIKE do Prisma (`contains`, `startsWith`, `endsWith`) dá "Illegal mix of collations" (1267) na Hostinger.
- **Prisma:** model em `PascalCase` singular (`Aluno`) mapeado para tabela `snake_case` plural (`@@map("alunos")`). Campos em `camelCase` mapeados para `snake_case` (`@map`).
- **IDs:** `String @id @default(cuid())`.
- **Auditoria de linha:** todo model tem `criadoEm` e `atualizadoEm`. Os de negócio também têm `criadoPorId`.
- **Exclusão lógica:** `excluidoEm DateTime?` em entidades de negócio. As consultas padrão filtram `excluidoEm = null`. Exclusão física só acontece em anonimização LGPD ou em tabelas técnicas.
- **Enums:** valores em minúsculo e sem acento (`em_andamento`).
- **Dinheiro:** `Decimal(12,2)` em reais. Nunca usar `Float`.
- **Datas:** `DateTime` em UTC.
- **Dados pessoais sensíveis** (CPF): ver `04-seguranca-permissoes.md`. Ficam guardados criptografados e com um hash para busca.
- **Migrations:** sempre via `prisma migrate dev --name <descricao_curta>`. Migrations já aplicadas em `teste`/`main` nunca são editadas: crie uma nova.

## Mapa de entidades por módulo
| Módulo | Entidades |
|---|---|
| Core | `Usuario`, `FotoUsuario`, `Sessao`, `Conta`, `Verificacao`, `Convite`, `LogAuditoria`, `SolicitacaoTitular`, `LimiteTentativa` |
| Tarefas | `Espaco`, `Pasta`, `Lista`, `StatusLista`, `Tarefa`, `TarefaResponsavel`, `ItemChecklist`, `Etiqueta`, `TarefaEtiqueta`, `Comentario`, `Anexo` |
| Agenda | `TipoEvento`, `EventoInstitucional`, `AgendaExterna`, `AssinaturaAgenda` |
| Acadêmico | `Curso`, `Turma`, `Disciplina`, `Aula`, `Professor`, `Aluno`, `Matricula`, `Presenca`, `Fornecedor`, `TurmaFornecedor`, `ModeloAvaliacao`, `PerguntaAvaliacao`, `RespostaAvaliacao` |
| Conteúdo | `Canal`, `Campanha`, `Publicacao`, `PublicacaoCanal`, `MidiaPublicacao` |
| Comercial | `Produto`, `OfertaProduto`, `LinkProduto`, `CanalVenda`, `Venda`, `MetaVenda` (Kommo e Meta Ads depois) |
| Cirurgias | `DataCirurgia`, `Cirurgia` |
| WhatsApp | `NumeroWhatsapp`, `ComandoWhatsapp`, `ContatoWhatsapp`, `ConversaWhatsapp`, `NumeroNoGrupo`, `MensagemWhatsapp` |
| Planejamento | `PlanoAnual`, `PremissaProdutoPlano`, `TurmaPlano`, `MetaAvulsaPlano`, `FechamentoMesPlano`, `IndicadorPlano`, `MetaMensalIndicador`, `RealizadoMensalIndicador` |
| Processos | `CategoriaProcesso`, `AreaProcesso`, `DocumentoProcesso`, `VersaoDocumentoProcesso`, `LigacaoDocumentoProcesso` |

## Diagrama (relações principais)
```mermaid
erDiagram
  Usuario ||--o| Professor : "pode ser"
  Usuario ||--o{ LogAuditoria : gera
  Usuario ||--o{ AgendaExterna : "liga (link iCal)"
  Usuario ||--o| AssinaturaAgenda : assina
  TipoEvento ||--o{ EventoInstitucional : classifica
  Usuario ||--o{ EventoInstitucional : cria

  Espaco ||--o{ Pasta : contem
  Pasta ||--o{ Lista : contem
  Espaco ||--o{ Lista : "contem (sem pasta)"
  Lista ||--o{ StatusLista : define
  Lista ||--o{ Tarefa : contem
  Tarefa ||--o{ Tarefa : subtarefas
  Tarefa ||--o{ TarefaResponsavel : ""
  Usuario ||--o{ TarefaResponsavel : ""

  Curso ||--o{ Turma : tem
  Turma ||--o{ Aula : tem
  Disciplina ||--o{ Aula : ""
  Professor ||--o{ Aula : ministra
  Aluno ||--o{ Matricula : ""
  Turma ||--o{ Matricula : ""
  Aula ||--o{ Presenca : registra
  Matricula ||--o{ Presenca : ""
  Aula ||--o{ RespostaAvaliacao : recebe
  Turma ||--o{ TurmaFornecedor : ""
  Fornecedor ||--o{ TurmaFornecedor : ""

  Canal ||--o{ PublicacaoCanal : ""
  Publicacao ||--o{ PublicacaoCanal : "publicada em"
  Campanha ||--o{ Publicacao : agrupa
  Curso ||--o{ Campanha : promove

  Curso ||--o{ CampanhaAnuncio : "atribuida a"
  CampanhaAnuncio ||--o{ MetricaDiariaAnuncio : ""
  Curso ||--o{ NegocioKommo : "venda de"
  LeadKommo ||--o{ NegocioKommo : ""

  Usuario ||--o{ NumeroWhatsapp : "dono (vendedor)"
  NumeroWhatsapp ||--o{ ComandoWhatsapp : ""
  NumeroWhatsapp ||--o{ ConversaWhatsapp : "individuais"
  NumeroWhatsapp ||--o{ NumeroNoGrupo : ""
  ConversaWhatsapp ||--o{ NumeroNoGrupo : "grupo com"
  ConversaWhatsapp ||--o{ MensagemWhatsapp : contem
  ContatoWhatsapp ||--o{ MensagemWhatsapp : "autor de"
  ContatoWhatsapp ||--o{ ConversaWhatsapp : "conversa com"
  Turma ||--o{ ConversaWhatsapp : "grupo da turma"
  Aluno ||--o{ ContatoWhatsapp : "telefone de"
  Usuario ||--o{ ContatoWhatsapp : "telefone de"

```

## Vínculos entre módulos
- **Tarefa ↔ outras entidades:** `Tarefa` tem `turmaId?` e `publicacaoId?` opcionais. Assim uma tarefa pode pertencer a uma turma ou a uma publicação sem acoplamento polimórfico.
- **Agenda ↔ entidades:** a Agenda não grava nada nas tabelas de outros módulos. A camada de tarefas lê as entregas de `Tarefa` na hora. Os eventos da agenda pessoal (`AgendaExterna`, link iCal cifrado) são lidos do Google ou do Outlook e nunca vão para o banco. `AssinaturaAgenda` guarda só o hash do token do link `.ics`. Detalhes em `modulos/agenda.md`.
- **Professor ↔ Usuario:** `Professor.usuarioId?` é opcional. Um professor pode ser cadastrado antes de receber acesso.
- **Comercial ↔ Acadêmico:** o `Produto` do Comercial é o catálogo único; as turmas do Acadêmico vão apontar para ele (ver `modulos/comercial.md`).
- **Cirurgias ↔ Comercial:** `Cirurgia.vendaId` é único; o paciente é a própria `Venda` de transplante. Detalhes em `modulos/cirurgias.md`.
- **WhatsApp ↔ Acadêmico e Core:** `ContatoWhatsapp` liga-se a `Aluno` ou `Usuario` pelo telefone (`alunoId?`, `usuarioId?`, `SetNull` ao apagar). O grupo (`ConversaWhatsapp` com `tipo = grupo`) pode apontar para uma `Turma` (`turmaId?`). `ResumoGrupo` (resumo diário por grupo, único por conversa + dia, apagado junto com a conversa) liga-se a `ConversaWhatsapp` e, opcionalmente, a `LoteIa` (`SetNull`); `ConfiguracaoWhatsapp` guarda modelo e limite mensal da IA do WhatsApp. O WhatsApp nunca grava nas tabelas desses módulos. Detalhes em `modulos/whatsapp.md`.
- **Planejamento ↔ Comercial e Conteúdo:** `PremissaProdutoPlano`, `TurmaPlano` e `MetaAvulsaPlano` apontam para `Produto`. O realizado é lido na hora de `Venda`, `MetricaDiariaAnuncio`, `MetricaContaInstagram` e `Publicacao`; o Planejamento nunca grava nessas tabelas. A meta do mês fechado fica em `FechamentoMesPlano` (retrato JSON). Detalhes em `modulos/planejamento.md`.

## Seed
`prisma/seed.ts` cria um admin de desenvolvimento, papéis de exemplo, um espaço de tarefas e uma turma fictícia com alunos **fictícios**. Nunca usar dados reais no seed.
