import "server-only";
import { headers } from "next/headers";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";

export type AcaoAuditoria =
  | "auth.login"
  | "auth.logout"
  | "auth.primeiro_acesso"
  | "auth.senha_redefinida"
  | "usuario.convidado"
  | "usuario.convite_revogado"
  | "usuario.convite_aceito"
  | "usuario.papel_alterado"
  | "usuario.desativado"
  | "usuario.reativado"
  | "usuario.perfil_atualizado"
  | "espaco.criado"
  | "espaco.excluido"
  | "espaco.membros_alterados"
  | "conteudo.aprovado"
  | "conteudo.publicacao_registrada"
  | "agenda.evento_criado"
  | "agenda.evento_editado"
  | "agenda.evento_excluido"
  | "agenda.tipo_alterado"
  | "agenda.assinatura_gerada"
  | "venda.criada"
  | "venda.editada"
  | "venda.excluida"
  | "vendas.importadas"
  | "comercial.aviso_venda_configurado"
  | "cirurgia.agendada"
  | "cirurgia.liberada"
  | "cirurgia.editada"
  | "cirurgia.data_criada"
  | "cirurgia.data_editada"
  | "cirurgia.data_excluida"
  | "aluno.criado"
  | "aluno.editado"
  | "matricula.criada"
  | "matricula.onboarding"
  | "onboarding.gerado"
  | "matricula.editada"
  | "alunos.importados"
  | "professor.criado"
  | "professor.editado"
  | "whatsapp.numero_criado"
  | "whatsapp.numero_excluido"
  | "whatsapp.time_alterado"
  | "whatsapp.conexao_solicitada"
  | "whatsapp.desconexao_solicitada"
  | "whatsapp.grupo_monitorado"
  | "whatsapp.categoria_alterada"
  | "whatsapp.conversa_aberta"
  | "whatsapp.dados_telefone_apagados"
  | "whatsapp.configuracao_alterada"
  | "whatsapp.regras_atendimento_alteradas"
  | "whatsapp.aviso.criar"
  | "whatsapp.aviso.editar"
  | "whatsapp.aviso.aprovar"
  | "whatsapp.aviso.cancelar"
  | "whatsapp.avisos.config"
  | "whatsapp.modelo.criar"
  | "whatsapp.modelo.editar"
  | "whatsapp.modelo.enviar"
  | "whatsapp.midia.subir"
  | "whatsapp.oficial.disparo.criar"
  | "whatsapp.oficial.disparo.editar"
  | "whatsapp.oficial.disparo.aprovar"
  | "whatsapp.oficial.disparo.cancelar"
  | "whatsapp.oficial.disparo.reenviar"
  | "whatsapp.crm.etapa"
  | "whatsapp.crm.responsavel"
  | "whatsapp.crm.nota"
  | "whatsapp.crm.tag"
  | "whatsapp.oficial.ajustes"
  | "whatsapp.oficial.webhook"
  | "nexu.configuracao_alterada"
  | "nexu.proposta_confirmada"
  | "espiao.concorrente_criado"
  | "espiao.concorrente_alterado"
  | "espiao.concorrente_excluido"
  | "espiao.pagina_alterada"
  | "espiao.teto_alterado"
  | "espiao.coleta_manual"
  | "processos.documento_publicado"
  | "processos.versao_restaurada"
  | "processos.documento_excluido"
  | "processos.categoria_excluida"
  | "processos.area_excluida"
  | "planejamento.plano_criado"
  | "planejamento.turma_excluida"
  | "planejamento.indicador_excluido"
  | "planejamento.realizado_lancado";

type DadosAuditoria = {
  usuarioId: string | null;
  acao: AcaoAuditoria;
  entidade: string;
  entidadeId?: string | null;
  /** Antes/depois. NUNCA incluir CPF em claro, senhas ou tokens. */
  diff?: Prisma.InputJsonValue;
};

type ClienteTransacao = Pick<typeof prisma, "logAuditoria">;

export async function obterOrigemRequisicao(): Promise<{ ip: string | null; userAgent: string | null }> {
  try {
    const h = await headers();
    const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
    return { ip, userAgent: h.get("user-agent")?.slice(0, 500) ?? null };
  } catch {
    // Fora de uma requisição (ex.: seed, job) não há cabeçalhos.
    return { ip: null, userAgent: null };
  }
}

/**
 * Grava um registro de auditoria. Passe `tx` para gravar dentro da mesma
 * transação da ação auditada (regra 7 de docs/modulos/core.md).
 */
export async function registrarAuditoria(dados: DadosAuditoria, tx: ClienteTransacao = prisma) {
  const origem = await obterOrigemRequisicao();
  await tx.logAuditoria.create({
    data: {
      usuarioId: dados.usuarioId,
      acao: dados.acao,
      entidade: dados.entidade,
      entidadeId: dados.entidadeId ?? null,
      diff: dados.diff,
      ...origem,
    },
  });
}
