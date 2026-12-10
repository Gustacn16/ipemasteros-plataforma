# WhatsApp — CRM das respostas da API oficial (design)

Data: 2026-12-10. Complementa a entrega 8 (`2026-11-24-whatsapp-central-avisos-api-oficial-design.md`, §7.6). Onde divergirem, vale este documento.

## Por quê

Os disparos pela API oficial levam botões ("Quero", "Mais informações"). Gustavo precisa ver **quem respondeu**, a qual campanha, e controlar o acompanhamento de cada pessoa — um mini CRM. Hoje as respostas já são gravadas (`RespostaOficial`), mas só aparecem como coluna no relatório de cada disparo.

## Objetivos

- Uma área própria **"CRM"** no topo do WhatsApp (seção nova ao lado de Visão geral, Grupos, Equipe, API oficial, Configurações).
- **Quadro de cartões**, um cartão por pessoa que respondeu, em colunas de situação: **Nova → Em atendimento → Resolvida → Sem interesse**, mais **Saiu** (automática, para quem pediu descadastro).
- Organizar por **campanha** (o disparo de onde veio a resposta) e por **tags** livres.
- Responsável e nota curta por pessoa.

## Fora (não-objetivos)

- Responder pelo site (quem responde usa o aplicativo da Meta). Funil de vendas / cadastro de leads do Comercial. Automações (ainda não existem; quando existirem, entram como campanha).

## Como funciona

**Cartão** (um por contato com ao menos uma resposta): nome, telefone, última resposta (texto ou botão apertado), campanha de origem, há quanto tempo, tags (chips coloridos), avatar do responsável. Clicar abre um painel lateral com o histórico de respostas da pessoa (todas, com campanha e data), responsável, nota e tags.

**Mover**: arrastar o cartão entre colunas (mesmo padrão do quadro de Conteúdo, arrastar nativo) e, como alternativa acessível, um menu "Mover para…" no cartão/painel.

**Regras automáticas**:
- Primeira resposta de uma pessoa → entra em **Nova**.
- Pessoa em Resolvida ou Sem interesse responde de novo → volta para **Nova**.
- Resposta de descadastro → **Saiu** (não sai dali por nova resposta; só manualmente).

**Barra de filtros** acima do quadro: campanha (lista de disparos), tag, responsável, busca por nome/telefone, período da última resposta. Com uma campanha escolhida, aparece uma faixa de resumo: enviados, entregues, lidos, responderam e **quantos apertaram cada botão**.

**Tags**: criadas na hora digitando no painel da pessoa (nome + cor automática); filtro por tag. Uma tela simples para renomear/apagar tags fica no próprio CRM (menu "Tags").

**Ligações com o resto**: no relatório de cada disparo, contagem por botão e link "ver no CRM" (abre o quadro filtrado pela campanha). Na Visão geral, aviso "X respostas novas" com link.

**Permissão**: `whatsapp:oficial` (a mesma de Disparos e Modelos).

## Dados (escolha de Claude)

Acompanhamento é por contato: campos novos em `ContatoOficial` — `etapaCrm` (nova, em_atendimento, resolvida, sem_interesse, saiu; nulo = nunca respondeu), `responsavelId`, `notaCrm`, `ultimaRespostaEm`. Tags: `TagCrm` (nome único, cor) e `ContatoTag` (ligação). O webhook atualiza `etapaCrm`/`ultimaRespostaEm` ao gravar a resposta. Contatos que já responderam antes desta entrega entram em Nova (migração preenche a partir de `RespostaOficial`).

## Abordagens consideradas

1. **Quadro de cartões por situação** (escolhida — pedido do Gustavo: "card como CRM").
2. Lista/tabela com filtros — mais densa, menos visual; descartada.
3. Caixa de entrada com resposta pelo site — projeto bem maior, fora por decisão do Gustavo ("só acompanhar").

## Deixado para quem constrói

Layout exato, cores das tags, paginação/limite de cartões por coluna (sugestão: 50 mais recentes por coluna com "ver mais").
