# Onboarding do aluno — design curto

**Pedido (Gustavo, 09/12/2026):** "No painel acadêmico quero que todos os alunos gerem um status de onboarding realizado ou não e uma tarefa na área acadêmica." Depois: "Pode subir a questão do onboarding."

## Intenção
A equipe acadêmica precisa saber quem já recebeu o onboarding (boas-vindas, acessos, grupo) e ter isso como tarefa no dia a dia, sem planilha paralela.

## O que muda
- **Status por matrícula**: "Realizado" ou "Pendente". Quem faz dois cursos tem dois onboardings.
- **Tarefa automática**: quando uma matrícula ativa nasce numa turma planejada ou em andamento (pela venda ou pelo botão "Matricular em turma"), nasce a tarefa "Onboarding — Nome (Turma)" na lista **Onboarding de alunos** do espaço **Acadêmico** em Tarefas, com entrega em 3 dias.
- **Uma fonte da verdade**: se a matrícula tem tarefa, o status é o da tarefa (concluída = Realizado). Sem tarefa, vale a data `onboarding_em` da matrícula.
- **Marcar no Acadêmico**: botão "Marcar realizado" na matrícula conclui a tarefa (ou grava a data, se não houver tarefa). Concluir a tarefa em Tarefas também aparece como Realizado no Acadêmico, sem código extra no módulo Tarefas.
- **Onde aparece**: na ficha do aluno (cada matrícula), na turma (coluna Onboarding) e na visão geral do Acadêmico (cartão "Onboarding pendente" com os nomes e link).

## Alunos que já existem (decisão minha, avisada ao Gustavo)
- Matrícula ativa em turma planejada ou em andamento: ganha tarefa pendente pelo botão "Gerar onboarding pendente" na visão geral (idempotente, só quem tem `academico:gerenciar`).
- Matrícula em turma concluída ou cancelada, ou matrícula não ativa: a migração marca `onboarding_em` = data de criação da matrícula (Realizado).

## Abordagens consideradas
1. **Status derivado da tarefa + data própria quando não há tarefa (escolhida)**: não mexe no módulo Tarefas (outras sessões trabalham nele), sem sincronização.
2. Só um campo na matrícula, sincronizado quando a tarefa muda de status: exigiria gancho no serviço de Tarefas.
3. Só tarefa, sem campo: alunos antigos ficariam sem status.

## Regras
- Espaço "Acadêmico" e lista "Onboarding de alunos" são achados pelo nome; se não existirem, são criados (lista com os status padrão). Membros do espaço: usuários ativos cujo papel tem `academico:gerenciar`.
- Importação de planilha não gera tarefa (histórico).
- Tarefa excluída: volta a valer `onboarding_em`.
- Nada de telefone, e-mail ou CPF na tarefa nem na auditoria; o título leva só nome e turma.

## Fora do escopo
Checklist de itens do onboarding, mensagens automáticas, responsável fixo.
