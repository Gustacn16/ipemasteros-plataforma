import "server-only";
import { registrarAuditoria } from "@/lib/auditoria";
import { ErroNegocio } from "@/lib/erros";
import { prisma } from "@/lib/prisma";
import type { UsuarioAtual } from "@/lib/sessao";
import type { FotoEnviada } from "@/modulos/core/servicos/perfil";
import type { DadosProfessor } from "../esquemas/academico";
import { MENSAGEM_NAO_ENCONTRADO, camposAlterados, deDia, exigirPermissaoAcademico, paraDia } from "./acesso";

export async function listarProfessores(ator: UsuarioAtual) {
  exigirPermissaoAcademico(ator, "academico:ver");
  return prisma.professor.findMany({
    orderBy: [{ ativo: "desc" }, { nome: "asc" }],
    select: { id: true, nome: true, especialidade: true, ativo: true, funcao: true, area: true, cidade: true, fotoAtualizadaEm: true },
  });
}

export async function obterProfessor(ator: UsuarioAtual, id: string) {
  exigirPermissaoAcademico(ator, "academico:ver");
  const professor = await prisma.professor.findUnique({ where: { id } });
  if (!professor) throw new ErroNegocio(MENSAGEM_NAO_ENCONTRADO);
  return { ...professor, dataNascimento: deDia(professor.dataNascimento) };
}
export type ProfessorDetalhe = Awaited<ReturnType<typeof obterProfessor>>;

const professorParaBanco = (d: DadosProfessor) => ({ ...d, dataNascimento: paraDia(d.dataNascimento) });

export async function criarProfessor(ator: UsuarioAtual, dados: DadosProfessor) {
  exigirPermissaoAcademico(ator, "academico:gerenciar");
  return prisma.$transaction(async (tx) => {
    const professor = await tx.professor.create({ data: professorParaBanco(dados), select: { id: true } });
    await registrarAuditoria({ usuarioId: ator.id, acao: "professor.criado", entidade: "Professor", entidadeId: professor.id }, tx);
    return professor;
  });
}

export async function editarProfessor(ator: UsuarioAtual, id: string, dados: DadosProfessor) {
  exigirPermissaoAcademico(ator, "academico:gerenciar");
  await prisma.$transaction(async (tx) => {
    const antes = await tx.professor.findUnique({ where: { id } });
    if (!antes) throw new ErroNegocio(MENSAGEM_NAO_ENCONTRADO);
    await tx.professor.update({ where: { id }, data: professorParaBanco(dados) });
    await registrarAuditoria(
      { usuarioId: ator.id, acao: "professor.editado", entidade: "Professor", entidadeId: id, diff: { campos: camposAlterados(antes, dados) } },
      tx,
    );
  });
}

/** Troca a foto do professor. A auditoria registra só que a foto mudou. */
export async function salvarFotoProfessor(ator: UsuarioAtual, id: string, foto: FotoEnviada) {
  exigirPermissaoAcademico(ator, "academico:gerenciar");
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.professor.updateMany({ where: { id }, data: { fotoAtualizadaEm: new Date() } });
    if (count === 0) throw new ErroNegocio(MENSAGEM_NAO_ENCONTRADO);
    await tx.fotoProfessor.upsert({
      where: { professorId: id },
      create: { professorId: id, dados: foto.dados, tipo: foto.tipo },
      update: { dados: foto.dados, tipo: foto.tipo },
    });
    await registrarAuditoria(
      { usuarioId: ator.id, acao: "professor.editado", entidade: "Professor", entidadeId: id, diff: { campos: ["foto"] } },
      tx,
    );
  });
}

export async function obterFotoProfessor(ator: UsuarioAtual, id: string) {
  exigirPermissaoAcademico(ator, "academico:ver");
  return prisma.fotoProfessor.findUnique({ where: { professorId: id }, select: { dados: true, tipo: true } });
}

export async function definirAtivoProfessor(ator: UsuarioAtual, id: string, ativo: boolean) {
  exigirPermissaoAcademico(ator, "academico:gerenciar");
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.professor.updateMany({ where: { id }, data: { ativo } });
    if (count === 0) throw new ErroNegocio(MENSAGEM_NAO_ENCONTRADO);
    await registrarAuditoria(
      { usuarioId: ator.id, acao: "professor.editado", entidade: "Professor", entidadeId: id, diff: { campos: ["ativo"] } },
      tx,
    );
  });
}
