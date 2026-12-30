# Módulo: Cirurgias

## Objetivo
Ligar cada paciente de transplante (paciente modelo) a uma data de cirurgia com vaga e acompanhar o preparo dele até operar. Feito a partir do protótipo "Módulo Cirurgias (prévia)" do Gustavo (30/12/2026).

## Entidades
| Entidade | Campos principais |
|---|---|
| `DataCirurgia` | id, dia (único), descricao (turma), vagas (padrão 2) |
| `Cirurgia` | id, vendaId (única), dataId? (nulo = sem data), entradaPaga? (nulo = vale a entrada da venda), contratoAssinado, examesSangue, riscoCirurgico, consultaPresencial, lancadoAmigo, valorRecebido? (nulo = a entrada da venda), realizadaEm? |

Nome, WhatsApp, tipo de cirurgia (produto) e valor **não são copiados**: vêm da `Venda`.

## Tela
`/cirurgias`, com vagas livres, próxima vaga, prontos para operar e falta receber, e duas abas:
- **Datas:** um cartão por dia, com os pacientes e as vagas livres; ao lado, "O que resolver primeiro" e o aviso de pacientes sem data.
- **Pacientes:** tabela com filtro Com data / Sem data / Realizadas.

Clicar no paciente abre a ficha: checklist, valor já recebido, troca de data e "Marcar como realizada". Clicar numa vaga livre reserva para quem já comprou e está sem data ou abre uma venda nova.

## Regras de negócio
1. Paciente = venda não excluída de produto `paciente_modelo` com "transplante" no nome (`ehCirurgico`). Tratamento Capilar não entra. Vendas antigas e importadas aparecem sozinhas em "Sem data".
2. O formulário de venda de transplante mostra as datas com vaga. "Definir depois" deixa o paciente sem data. A venda registrada pelo Nexu também entra sem data.
3. Nunca passa do limite de vagas: a reserva trava a linha da data (`SELECT ... FOR UPDATE`) dentro da transação. Só se reserva de hoje em diante.
4. Excluir a venda, ou trocar o produto por um que não é cirurgia, libera a vaga. O checklist fica guardado.
5. A data de entrega da venda acompanha o dia da cirurgia (é o "Iniciará em" do aviso ao C.S).
6. Situação: Realizada; Sem data; Data passou; Pronto (6 de 6); Urgente (falta algo e faltam 15 dias ou menos); Em preparo.
7. Cirurgia realizada não troca de data, e só pode ser marcada no dia ou depois.
8. Data com pacientes não pode ser excluída nem ter menos vagas que pacientes. Mudar o dia leva os pacientes junto.
9. "Falta receber" soma o total menos o já recebido dos pacientes com data. O valor recebido é informado à mão (não há controle de parcelas).

## Permissões
| Permissão | admin | gestor | colaborador | comercial | professor |
|---|---|---|---|---|---|
| `cirurgias:ver` | sim | sim | sim | sim | não |
| `cirurgias:gerenciar` (checklist, reserva, realizada) | sim | sim | sim | sim | não |
| `cirurgias:gerenciar_datas` (criar, editar e excluir datas) | sim | sim | não | não | não |

Valores seguem o Comercial: quem não tem `comercial:ver_equipe` só vê os das próprias vendas.

## LGPD
O checklist diz só se o exame foi entregue; **resultado de exame não é guardado aqui**. A auditoria (`cirurgia.*`) registra o dia e os nomes dos campos, sem nome nem telefone.

## Integrações
- **Comercial:** `aplicarDataDaVenda` e `liberarVaga` (`servicos/reserva.ts`) rodam na transação da venda.
- **Agenda:** camada "Cirurgias", com "1 de 2 vagas" e a turma, sem nome de paciente.

## Situação da implementação
Feito em 30/12/2026. A migration `20261230120000_cirurgias` traz as 12 datas do protótipo (23/01 a 24/04/2027, 2 vagas cada). Os 7 pacientes do protótipo eram de exemplo e não foram importados.
