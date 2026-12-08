# Comentários nas tarefas — desenho

**Pedido (Gustavo, 2026-12-08):** "permita adicionar comentários nas tarefas para ser atualizações e passar correções de vídeos e demandas". Escolheu texto + links + @menção; aprovou o desenho abaixo.

## Objetivo
Conversa dentro da tarefa: atualizações de andamento e listas de correções (ex.: "01:23 trocar a legenda"), com aviso para quem é marcado.

## Não-objetivos (v1)
Anexos/imagens, reações, respostas em fio, e-mail ou WhatsApp de aviso, texto formatado.

## Abordagens consideradas
1. **Texto + links** — mais simples, sem aviso para ninguém.
2. **+ prints** — exige guardar arquivos no servidor; fica para depois.
3. **+ @menção com aviso no sistema** — escolhida. O aviso fica dentro de Tarefas (número no menu + tela Menções), sem criar um sistema de notificações geral.

## Desenho
- **Modelos:** `ComentarioTarefa` (id, tarefaId, autorId, texto Text ≤ 5000, editadoEm?, excluidoEm?, criadoEm) e `MencaoComentario` (comentarioId, usuarioId, lidaEm?; chave composta).
- **Quem comenta:** quem abre o painel da tarefa (vê a tarefa). Autor edita e apaga (soft delete) os próprios; admin/gestor (`tarefas:ver_todos_espacos`) também apaga qualquer um.
- **Menção:** o cliente manda `mencionados: string[]`. O servidor aceita só quem pode ser responsável no espaço (`usuariosAtribuiveis`) e cujo `@Nome` aparece no texto; ignora a própria pessoa. Ao editar, menções novas entram como não lidas e as removidas somem.
- **Exibição:** links http/https clicáveis (abrem em nova aba, `rel="noopener noreferrer"`), tempos `m:ss`/`h:mm:ss` em destaque, `@Nome` dos mencionados em destaque. Texto puro, sem HTML.
- **Painel:** seção "Comentários" acima do Histórico, do mais antigo para o mais novo; caixa com `@` que abre a lista de pessoas; Ctrl/⌘+Enter envia.
- **Cartão do quadro e Lista:** ícone de balão com o número de comentários.
- **Aviso:** número de menções não lidas no item "Tarefas" do menu principal; tela `/tarefas/mencoes` com as últimas 50 (quem, quando, tarefa, trecho, ponto se não lida) e "Marcar todas como lidas". Abrir a tarefa marca como lidas as menções dela para quem abriu.

## Decisões minhas (podem ser revistas)
- Limite de 5000 caracteres por comentário e 200 comentários carregados por tarefa.
- Comentário excluído some da tela (não mostra "comentário apagado").
- Professor não abre o painel hoje, então não comenta nem é mencionável fora dos espaços em que é membro.
