import "server-only";
import { ErroPermissao, temPermissao } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import type { UsuarioAtual } from "@/lib/sessao";
import { paraCampoDataHora } from "../regras/aviso-tela";
import type { Publico, VariaveisDisparo } from "./disparos";

function exigir(ator: UsuarioAtual) {
  if (!temPermissao(ator.papel, "whatsapp:oficial")) throw new ErroPermissao("whatsapp:oficial");
}

/** Turmas (não excluídas) e produtos para escolher o público do disparo. */
export async function opcoesDoPublico(ator: UsuarioAtual): Promise<{ turmas: { id: string; nome: string }[]; produtos: { id: string; nome: string }[] }> {
  exigir(ator);
  const [turmas, produtos] = await Promise.all([
    prisma.turma.findMany({ where: { excluidoEm: null }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
    prisma.produto.findMany({ where: { excluidoEm: null }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
  ]);
  return { turmas, produtos };
}

export type DisparoParaEditar = {
  id: string;
  titulo: string;
  modeloId: string;
  publico: Publico;
  variaveis: VariaveisDisparo;
  agendadoPara: string;
};

/** Os rascunhos, com o que o formulário precisa para reabrir a edição. */
export async function rascunhosParaEditar(ator: UsuarioAtual): Promise<Record<string, DisparoParaEditar>> {
  exigir(ator);
  const linhas = await prisma.disparoOficial.findMany({ where: { situacao: "rascunho" } });
  return Object.fromEntries(
    linhas.map((d) => [
      d.id,
      {
        id: d.id,
        titulo: d.titulo,
        modeloId: d.modeloId,
        publico: d.publico as Publico,
        variaveis: d.variaveis as VariaveisDisparo,
        agendadoPara: paraCampoDataHora(d.agendadoPara),
      },
    ]),
  );
}

