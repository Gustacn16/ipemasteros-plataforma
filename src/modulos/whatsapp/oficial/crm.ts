import "server-only";
import { z } from "zod";
import {
  Prisma,
  type EtapaCrm,
  type SituacaoEnvioOficial,
} from "@/generated/prisma/client";
import { registrarAuditoria } from "@/lib/auditoria";
import { ErroNegocio } from "@/lib/erros";
import { ErroPermissao, temPermissao } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import type { UsuarioAtual } from "@/lib/sessao";
import { nomeBusca } from "@/modulos/academico/regras/normalizar";
import type { BotaoModelo } from "./regras";
import { ETAPAS_CRM, ROTULO_ETAPA_CRM } from "../regras/crm-tela";

const ESCOPO = "whatsapp:oficial";
const LIMITE_PADRAO = 50;
const MAX_NOTA = 1000;
const MAX_TAG = 30;
const MAX_HISTORICO = 100;
const MSG_TAG_REPETIDA = "Já existe uma tag com esse nome.";

export { ETAPAS_CRM, ROTULO_ETAPA_CRM };

/** Paleta fixa das tags (cores 500 do Tailwind: azul, verde, âmbar, vermelho, violeta, rosa, turquesa, cinza). Atribuída pela ordem de criação. */
export const PALETA_TAGS_CRM = [
  "#3b82f6",
  "#22c55e",
  "#f59e0b",
  "#ef4444",
  "#8b5cf6",
  "#ec4899",
  "#14b8a6",
  "#64748b",
] as const;

export type FiltrosCrm = {
  disparoId?: string;
  tagId?: string;
  responsavelId?: string;
  busca?: string;
  desde?: Date;
  limite?: number;
};
export type TagCartao = { id: string; nome: string; cor: string };
export type CartaoCrm = {
  contatoId: string;
  nome: string;
  telefone: string;
  etapa: EtapaCrm;
  ultimaResposta: { texto: string; recebidaEm: Date } | null;
  campanha: { disparoId: string; nome: string } | null;
  tags: TagCartao[];
  responsavel: { id: string; nome: string } | null;
  ultimaRespostaEm: Date;
};

function exigir(ator: UsuarioAtual) {
  if (!temPermissao(ator.papel, ESCOPO)) throw new ErroPermissao(ESCOPO);
}

const esquemaId = z.string().min(1).max(40);

/** Valida um id vindo de fora; id inválido vira ErroNegocio (não ZodError). */
function idValido(valor: string): string {
  const r = esquemaId.safeParse(valor);
  if (!r.success) throw new ErroNegocio("Identificador inválido.");
  return r.data;
}
const esquemaEtapa = z.enum([
  "nova",
  "em_atendimento",
  "resolvida",
  "sem_interesse",
  "saiu",
]);

// ---------- quadro ----------

function incluirCartao(disparoId?: string) {
  return {
    tagsCrm: { include: { tag: true } },
    responsavel: { select: { id: true, nome: true } },
    // Só a resposta mais recente interessa para o texto e a campanha do cartão.
    // Com filtro de campanha, a resposta/campanha do cartão é a mais recente DAQUELE disparo.
    respostas: {
      ...(disparoId ? { where: { envio: { disparoId } } } : {}),
      orderBy: { recebidaEm: "desc" },
      take: 1,
      include: {
        envio: { select: { disparo: { select: { id: true, titulo: true } } } },
      },
    },
  } satisfies Prisma.ContatoOficialInclude;
}

type ContatoComCartao = Prisma.ContatoOficialGetPayload<{
  include: ReturnType<typeof incluirCartao>;
}>;

function paraCartao(c: ContatoComCartao): CartaoCrm {
  const r = c.respostas[0];
  const disparo = r?.envio?.disparo;
  return {
    contatoId: c.id,
    nome: c.nome,
    telefone: c.telefone,
    etapa: c.etapaCrm!,
    ultimaResposta: r ? { texto: r.texto, recebidaEm: r.recebidaEm } : null,
    campanha: disparo ? { disparoId: disparo.id, nome: disparo.titulo } : null,
    tags: c.tagsCrm.map((t) => ({
      id: t.tag.id,
      nome: t.tag.nome,
      cor: t.tag.cor,
    })),
    responsavel: c.responsavel,
    ultimaRespostaEm: c.ultimaRespostaEm ?? new Date(0),
  };
}

/**
 * Contatos do quadro com o nome ou o telefone buscado. Filtra no código, não com LIKE,
 * que dá erro 1267 (collation) no MySQL da Hostinger. Só lê quem já respondeu.
 */
async function idsDaBusca(busca: string): Promise<string[]> {
  const nome = nomeBusca(busca);
  // Só procura no telefone se a busca parece um telefone (dígitos e pontuação).
  const digitos = /^[\d\s()+-]+$/.test(busca) ? busca.replace(/\D/g, "") : "";
  const contatos = await prisma.contatoOficial.findMany({
    where: { etapaCrm: { not: null } },
    select: { id: true, nome: true, telefone: true },
  });
  return contatos
    .filter((c) => nomeBusca(c.nome).includes(nome) || (digitos !== "" && c.telefone.includes(digitos)))
    .map((c) => c.id);
}

async function ondeDosFiltros(f: FiltrosCrm): Promise<Prisma.ContatoOficialWhereInput> {
  const e: Prisma.ContatoOficialWhereInput[] = [];
  if (f.disparoId)
    e.push({ respostas: { some: { envio: { disparoId: f.disparoId } } } });
  if (f.tagId) e.push({ tagsCrm: { some: { tagId: f.tagId } } });
  if (f.responsavelId) e.push({ responsavelId: f.responsavelId });
  if (f.desde) e.push({ ultimaRespostaEm: { gte: f.desde } });
  const busca = f.busca?.trim().slice(0, 100);
  if (busca) e.push({ id: { in: await idsDaBusca(busca) } });
  return { AND: e };
}

export async function quadroCrm(
  ator: UsuarioAtual,
  filtros: FiltrosCrm,
): Promise<{
  colunas: Record<EtapaCrm, CartaoCrm[]>;
  totais: Record<EtapaCrm, number>;
}> {
  exigir(ator);
  const pedido = Number.isFinite(filtros.limite)
    ? Math.floor(filtros.limite!)
    : LIMITE_PADRAO;
  const limite = Math.min(Math.max(pedido, 1), 500);
  const base = await ondeDosFiltros(filtros);
  const porEtapa = await Promise.all(
    ETAPAS_CRM.map(async (etapa) => {
      const where: Prisma.ContatoOficialWhereInput = {
        ...base,
        etapaCrm: etapa,
      };
      const [contatos, total] = await Promise.all([
        prisma.contatoOficial.findMany({
          where,
          include: incluirCartao(filtros.disparoId),
          orderBy: { ultimaRespostaEm: "desc" },
          take: limite,
        }),
        prisma.contatoOficial.count({ where }),
      ]);
      return { etapa, cartoes: contatos.map(paraCartao), total };
    }),
  );
  const colunas = {} as Record<EtapaCrm, CartaoCrm[]>;
  const totais = {} as Record<EtapaCrm, number>;
  for (const p of porEtapa) {
    colunas[p.etapa] = p.cartoes;
    totais[p.etapa] = p.total;
  }
  return { colunas, totais };
}

export async function detalheContatoCrm(
  ator: UsuarioAtual,
  contatoId: string,
): Promise<{
  cartao: CartaoCrm;
  nota: string | null;
  descadastrado: boolean;
  respostas: {
    texto: string;
    recebidaEm: Date;
    campanha: string | null;
    descadastrou: boolean;
  }[];
}> {
  exigir(ator);
  const id = idValido(contatoId);
  const c = await prisma.contatoOficial.findUnique({
    where: { id },
    include: {
      ...incluirCartao(),
      respostas: {
        orderBy: { recebidaEm: "desc" },
        take: MAX_HISTORICO,
        include: {
          envio: {
            select: { disparo: { select: { id: true, titulo: true } } },
          },
        },
      },
    },
  });
  if (!c || !c.etapaCrm)
    throw new ErroNegocio("Contato não encontrado no CRM.");
  return {
    cartao: paraCartao(c),
    nota: c.notaCrm,
    descadastrado: !!c.descadastradoEm,
    respostas: c.respostas.map((r) => ({
      texto: r.texto,
      recebidaEm: r.recebidaEm,
      campanha: r.envio?.disparo.titulo ?? null,
      descadastrou: r.descadastrou,
    })),
  };
}

export async function contarNovasCrm(ator: UsuarioAtual): Promise<number> {
  exigir(ator);
  return prisma.contatoOficial.count({ where: { etapaCrm: "nova" } });
}

// ---------- alterações do contato ----------

/** Contato que já respondeu (tem etapa); senão ErroNegocio. */
async function contatoDoCrm(id: string) {
  const c = await prisma.contatoOficial.findUnique({
    where: { id },
    select: { id: true, etapaCrm: true, responsavelId: true, notaCrm: true, descadastradoEm: true },
  });
  if (!c) throw new ErroNegocio("Contato não encontrado.");
  if (!c.etapaCrm)
    throw new ErroNegocio("Este contato ainda não respondeu a nenhum disparo.");
  return { ...c, etapaCrm: c.etapaCrm };
}

export async function moverEtapaCrm(
  ator: UsuarioAtual,
  contatoId: string,
  etapa: EtapaCrm,
): Promise<void> {
  exigir(ator);
  const id = idValido(contatoId);
  const e = esquemaEtapa.safeParse(etapa);
  if (!e.success) throw new ErroNegocio("Etapa inválida.");
  const nova = e.data;
  const c = await contatoDoCrm(id);
  if (c.etapaCrm === nova) return;
  await prisma.$transaction(async (tx) => {
    // Mover para "Saiu" também tira a pessoa dos disparos (como o "Sair" por mensagem). Sair de "Saiu" não reinscreve.
    const saindo = nova === "saiu";
    await tx.contatoOficial.update({
      where: { id },
      data: {
        etapaCrm: nova,
        ...(saindo && !c.descadastradoEm ? { descadastradoEm: new Date(), motivoDescadastro: "crm" } : {}),
      },
    });
    if (saindo) {
      await tx.envioOficial.updateMany({
        where: { contatoId: id, situacao: "pendente" },
        data: { situacao: "cancelado", erro: "Descadastrado." },
      });
    }
    await registrarAuditoria(
      {
        usuarioId: ator.id,
        acao: "whatsapp.crm.etapa",
        entidade: "ContatoOficial",
        entidadeId: id,
        diff: { de: c.etapaCrm, para: nova },
      },
      tx,
    );
  });
}

export async function definirResponsavelCrm(
  ator: UsuarioAtual,
  contatoId: string,
  usuarioId: string | null,
): Promise<void> {
  exigir(ator);
  const id = idValido(contatoId);
  const novo = usuarioId === null ? null : idValido(usuarioId);
  const c = await contatoDoCrm(id);
  if (novo) {
    const u = await prisma.usuario.findUnique({
      where: { id: novo },
      select: { id: true, ativo: true },
    });
    if (!u) throw new ErroNegocio("Pessoa não encontrada.");
    if (!u.ativo)
      throw new ErroNegocio(
        "Essa pessoa está inativa e não pode ser responsável.",
      );
  }
  await prisma.$transaction(async (tx) => {
    await tx.contatoOficial.update({
      where: { id },
      data: { responsavelId: novo },
    });
    await registrarAuditoria(
      {
        usuarioId: ator.id,
        acao: "whatsapp.crm.responsavel",
        entidade: "ContatoOficial",
        entidadeId: id,
        diff: { de: c.responsavelId, para: novo },
      },
      tx,
    );
  });
}

export async function salvarNotaCrm(
  ator: UsuarioAtual,
  contatoId: string,
  nota: string,
): Promise<void> {
  exigir(ator);
  const id = idValido(contatoId);
  const texto = z
    .string()
    .trim()
    .max(MAX_NOTA, `A nota pode ter no máximo ${MAX_NOTA} caracteres.`)
    .safeParse(nota);
  if (!texto.success)
    throw new ErroNegocio(texto.error.issues[0]?.message ?? "Nota inválida.");
  await contatoDoCrm(id);
  const valor = texto.data === "" ? null : texto.data;
  await prisma.$transaction(async (tx) => {
    await tx.contatoOficial.update({ where: { id }, data: { notaCrm: valor } });
    await registrarAuditoria(
      {
        usuarioId: ator.id,
        acao: "whatsapp.crm.nota",
        entidade: "ContatoOficial",
        entidadeId: id,
        diff: { tamanho: valor?.length ?? 0 },
      },
      tx,
    );
  });
}

// ---------- tags ----------

function nomeDeTag(nome: string): string {
  const r = z
    .string()
    .trim()
    .min(1, "Dê um nome à tag.")
    .max(MAX_TAG, `O nome da tag pode ter no máximo ${MAX_TAG} caracteres.`)
    .safeParse(nome);
  if (!r.success)
    throw new ErroNegocio(
      r.error.issues[0]?.message ?? "Nome de tag inválido.",
    );
  return r.data;
}

const igual = (a: string, b: string) =>
  a.toLocaleLowerCase("pt-BR") === b.toLocaleLowerCase("pt-BR");

export async function adicionarTagCrm(
  ator: UsuarioAtual,
  contatoId: string,
  nome: string,
): Promise<TagCartao> {
  exigir(ator);
  const id = idValido(contatoId);
  const limpo = nomeDeTag(nome);
  await contatoDoCrm(id);
  const todas = await prisma.tagCrm.findMany();
  let tag = todas.find((t) => igual(t.nome, limpo));
  if (!tag) {
    try {
      tag = await prisma.tagCrm.create({
        data: {
          nome: limpo,
          cor: PALETA_TAGS_CRM[todas.length % PALETA_TAGS_CRM.length]!,
        },
      });
    } catch (e) {
      // Outra pessoa criou a mesma tag ao mesmo tempo.
      if (!(
        e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002"
      ))
        throw e;
      tag = (await prisma.tagCrm.findMany()).find((t) => igual(t.nome, limpo));
      if (!tag) throw new ErroNegocio(MSG_TAG_REPETIDA);
    }
  }
  const t = tag;
  await prisma.$transaction(async (tx) => {
    await tx.contatoTagCrm.createMany({
      data: [{ contatoId: id, tagId: t.id }],
      skipDuplicates: true,
    });
    await registrarAuditoria(
      {
        usuarioId: ator.id,
        acao: "whatsapp.crm.tag",
        entidade: "ContatoOficial",
        entidadeId: id,
        diff: { adicionou: t.nome },
      },
      tx,
    );
  });
  return { id: t.id, nome: t.nome, cor: t.cor };
}

export async function removerTagCrm(
  ator: UsuarioAtual,
  contatoId: string,
  tagId: string,
): Promise<void> {
  exigir(ator);
  const id = idValido(contatoId);
  const tid = idValido(tagId);
  await prisma.$transaction(async (tx) => {
    const r = await tx.contatoTagCrm.deleteMany({
      where: { contatoId: id, tagId: tid },
    });
    if (r.count > 0) {
      await registrarAuditoria(
        {
          usuarioId: ator.id,
          acao: "whatsapp.crm.tag",
          entidade: "ContatoOficial",
          entidadeId: id,
          diff: { removeu: tid },
        },
        tx,
      );
    }
  });
}

export async function listarTagsCrm(ator: UsuarioAtual): Promise<TagCartao[]> {
  exigir(ator);
  const tags = await prisma.tagCrm.findMany({ orderBy: { criadoEm: "asc" } });
  return tags.map((t) => ({ id: t.id, nome: t.nome, cor: t.cor }));
}

export async function renomearTagCrm(
  ator: UsuarioAtual,
  tagId: string,
  nome: string,
): Promise<void> {
  exigir(ator);
  const id = idValido(tagId);
  const limpo = nomeDeTag(nome);
  const atual = await prisma.tagCrm.findUnique({ where: { id } });
  if (!atual) throw new ErroNegocio("Tag não encontrada.");
  const todas = await prisma.tagCrm.findMany();
  if (todas.some((t) => t.id !== id && igual(t.nome, limpo)))
    throw new ErroNegocio(MSG_TAG_REPETIDA);
  try {
    await prisma.$transaction(async (tx) => {
      await tx.tagCrm.update({ where: { id }, data: { nome: limpo } });
      await registrarAuditoria(
        {
          usuarioId: ator.id,
          acao: "whatsapp.crm.tag",
          entidade: "TagCrm",
          entidadeId: id,
          diff: { de: atual.nome, para: limpo },
        },
        tx,
      );
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
      throw new ErroNegocio(MSG_TAG_REPETIDA);
    throw e;
  }
}

export async function apagarTagCrm(
  ator: UsuarioAtual,
  tagId: string,
): Promise<void> {
  exigir(ator);
  const id = idValido(tagId);
  const atual = await prisma.tagCrm.findUnique({ where: { id } });
  if (!atual) throw new ErroNegocio("Tag não encontrada.");
  await prisma.$transaction(async (tx) => {
    await tx.tagCrm.delete({ where: { id } }); // as ligações saem em cascata
    await registrarAuditoria(
      {
        usuarioId: ator.id,
        acao: "whatsapp.crm.tag",
        entidade: "TagCrm",
        entidadeId: id,
        diff: { apagou: atual.nome },
      },
      tx,
    );
  });
}

// ---------- resumo da campanha ----------

export async function resumoCampanhaCrm(
  ator: UsuarioAtual,
  disparoId: string,
): Promise<{
  enviados: number;
  entregues: number;
  lidos: number;
  responderam: number;
  porBotao: { texto: string; quantidade: number }[];
}> {
  exigir(ator);
  const id = idValido(disparoId);
  const disparo = await prisma.disparoOficial.findUnique({
    where: { id },
    select: { id: true, modeloId: true },
  });
  if (!disparo) throw new ErroNegocio("Disparo não encontrado.");
  const [grupos, modelo, respostas] = await Promise.all([
    prisma.envioOficial.groupBy({
      by: ["situacao"],
      where: { disparoId: id },
      _count: { _all: true },
    }),
    prisma.modeloOficial.findUnique({
      where: { id: disparo.modeloId },
      select: { botoes: true },
    }),
    prisma.respostaOficial.findMany({
      where: { envio: { disparoId: id }, contatoId: { not: null } },
      select: { contatoId: true, texto: true },
    }),
  ]);
  const n = (s: SituacaoEnvioOficial) =>
    grupos.find((g) => g.situacao === s)?._count._all ?? 0;

  const botoes = ((modelo?.botoes ?? []) as BotaoModelo[]).filter(
    (b) => b.tipo === "resposta",
  );
  const porContato = new Map<string, Set<string>>(); // texto do botão -> contatos
  const quemRespondeu = new Set<string>();
  for (const r of respostas) {
    if (!r.contatoId) continue;
    quemRespondeu.add(r.contatoId);
    if (botoes.some((b) => b.texto === r.texto)) {
      const s = porContato.get(r.texto) ?? new Set<string>();
      s.add(r.contatoId);
      porContato.set(r.texto, s);
    }
  }
  return {
    enviados: n("enviado") + n("entregue") + n("lido"),
    entregues: n("entregue") + n("lido"),
    lidos: n("lido"),
    responderam: quemRespondeu.size,
    porBotao: botoes.map((b) => ({
      texto: b.texto,
      quantidade: porContato.get(b.texto)?.size ?? 0,
    })),
  };
}
