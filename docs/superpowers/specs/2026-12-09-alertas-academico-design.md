# Alertas e mini relatório no topo do Acadêmico

**Por quê:** o Gustavo quer controle total da área acadêmica numa olhada: o que pede ação agora e como está a base.

## O que entra
1. **Caixa "Alertas"** (topo da visão geral; só o que pede ação, cada linha leva à ficha ou à tarefa):
   - Onboarding atrasado: matrícula ativa em turma aberta, onboarding pendente e matrícula criada há mais de 24 h. Mais antigo primeiro, com "há N h" / "há N dias".
   - Aniversários de hoje e dos próximos 7 dias (alunos ativos e professores), com botão do WhatsApp.
   - Cadastro incompleto: alunos ativos sem telefone e sem data de nascimento (contagem).
   - Sem nada disso: "Tudo em dia".
2. **Mini relatório** (4 números): alunos ativos (de N na base), novos em 30 dias (alunos com matrícula criada no período), onboarding feito (% e "X de Y" nas turmas abertas; atenção abaixo de 80%), turmas em andamento.

## Abordagens
- **Escolhida:** calcular na hora, na própria página, reaproveitando `listarOnboardingPendente` e os aniversários. Barato, sempre atual.
- Descartadas: alertas gravados no banco ou por notificação (mais peças, sem ganho para quem olha a página).

## Decisões do construtor
- "Desde quando" do atraso = `criadoEm` da matrícula. Limite de 24 h em `HORAS_ALERTA_ONBOARDING`.
- O restante da página (onboarding pendente, aniversariantes do mês, produtos) fica igual.
