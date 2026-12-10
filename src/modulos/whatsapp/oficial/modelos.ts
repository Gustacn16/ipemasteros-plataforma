import "server-only";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { Prisma, type SituacaoModeloOficial } from "@/generated/prisma/client";
import { registrarAuditoria } from "@/lib/auditoria";
import { ErroNegocio } from "@/lib/erros";
import { ErroMeta } from "@/lib/meta-graph";
import { ErroPermissao, temPermissao } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import type { UsuarioAtual } from "@/lib/sessao";
import { LIMITE_PADRAO_MICRO_USD, MODELO_PADRAO } from "../servicos/configuracao";
import { corpoModeloMeta, criarClienteOficial, lerConfigOficial } from "./cliente";
import { MAX_IMAGEM_BYTES, MAX_VIDEO_BYTES, situacaoDaMeta, validarModelo, type BotaoModelo, type EntradaModelo } from "./regras";
import { SUGESTOES } from "./sugestoes";
import { aplicarSituacaoModelo } from "./webhook";

const ESCOPO = "whatsapp:oficial";
const NAO_CONFIGURADA = "API oficial não configurada.";

export type ModeloNaTela = EntradaModelo & {
  id: string;
  midiaId: string | null;
  midiaNome: string | null;
  situacao: SituacaoModeloOficial;
  motivo: string | null;
  sugestao: boolean;
  enviadoParaAprovacaoEm: Date | null;
  categoriaMudouEm: Date | null;
  atualizadoEm: Date;
};

function exigir(ator: UsuarioAtual) {
  if (!temPermissao(ator.papel, ESCOPO)) throw new ErroPermissao(ESCOPO);
}

function clienteOuErro() {
  const config = lerConfigOficial();
  if (!config) throw new ErroNegocio(NAO_CONFIGURADA);
  return criarClienteOficial(config);
}

type LinhaModelo = Awaited<ReturnType<typeof prisma.modeloOficial.findMany>>[number] & { midia?: { nome: string } | null };

function paraTela(m: LinhaModelo): ModeloNaTela {
  return {
    id: m.id,
    nome: m.nome,
    categoria: m.categoria,
    cabecalho: m.cabecalho,
    cabecalhoTexto: m.cabecalhoTexto,
    midiaId: m.midiaId,
    midiaNome: m.midia?.nome ?? null,
    corpo: m.corpo,
    exemplos: m.exemplos as string[],
    rodape: m.rodape,
    botoes: m.botoes as BotaoModelo[],
    situacao: m.situacao,
    motivo: m.motivo,
    sugestao: m.sugestao,
    enviadoParaAprovacaoEm: m.enviadoParaAprovacaoEm,
    categoriaMudouEm: m.categoriaMudouEm,
    atualizadoEm: m.atualizadoEm,
  };
}

export async function listarModelos(ator: UsuarioAtual): Promise<ModeloNaTela[]> {
  exigir(ator);
  if ((await prisma.modeloOficial.count()) === 0) {
    for (const s of SUGESTOES) {
      try {
        await prisma.modeloOficial.create({ data: { ...s, sugestao: true, situacao: "rascunho", criadoPorId: ator.id } });
      } catch (e) {
        if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e; // outra aba criou antes
      }
    }
  }
  const linhas = await prisma.modeloOficial.findMany({ include: { midia: { select: { nome: true } } }, orderBy: { criadoEm: "asc" } });
  return linhas.map(paraTela);
}

/** Estado para a tela: se a API está configurada e quando foi a última sincronização. */
export async function estadoModelos(ator: UsuarioAtual): Promise<{ configurada: boolean; sincronizadoEm: Date | null }> {
  exigir(ator);
  const linha = await prisma.configuracaoWhatsapp.findUnique({ where: { id: "unica" } });
  return { configurada: lerConfigOficial() !== null, sincronizadoEm: linha?.modelosSincronizadosEm ?? null };
}

const esquemaModelo = z.object({
  id: z.string().min(1).max(40).optional(),
  nome: z.string().max(512),
  categoria: z.enum(["utilidade", "marketing"]),
  cabecalho: z.enum(["nenhum", "texto", "imagem", "video"]),
  cabecalhoTexto: z.string().max(200).nullable().optional(),
  midiaId: z.string().min(1).max(40).nullable().optional(),
  corpo: z.string().max(5000),
  exemplos: z.array(z.string().max(200)).max(20),
  rodape: z.string().max(200).nullable().optional(),
  botoes: z
    .array(z.object({ tipo: z.enum(["url", "resposta"]), texto: z.string().max(100), url: z.string().max(2000).optional() }))
    .max(10),
});

export async function salvarModelo(ator: UsuarioAtual, dados: unknown): Promise<{ id: string }> {
  exigir(ator);
  const v = esquemaModelo.parse(dados);
  const entrada: EntradaModelo = {
    nome: v.nome.trim(),
    categoria: v.categoria,
    cabecalho: v.cabecalho,
    cabecalhoTexto: v.cabecalho === "texto" ? (v.cabecalhoTexto ?? "") : null,
    corpo: v.corpo,
    exemplos: v.exemplos,
    rodape: v.rodape?.trim() ? v.rodape : null,
    botoes: v.botoes,
  };
  const erro = validarModelo(entrada);
  if (erro) throw new ErroNegocio(erro);

  let midiaId: string | null = null;
  if (v.cabecalho === "imagem" || v.cabecalho === "video") {
    if (v.midiaId) {
      const midia = await prisma.midiaOficial.findUnique({ where: { id: v.midiaId } });
      if (!midia) throw new ErroNegocio("O arquivo do cabeçalho não existe mais. Envie de novo.");
      const certo = v.cabecalho === "video" ? midia.tipo === "video/mp4" : midia.tipo.startsWith("image/");
      if (!certo) throw new ErroNegocio(v.cabecalho === "video" ? "O cabeçalho de vídeo precisa de um arquivo MP4." : "O cabeçalho de imagem precisa de um arquivo JPEG ou PNG.");
      midiaId = midia.id;
    }
  }
  const dadosModelo = { ...entrada, midiaId };

  try {
    return await prisma.$transaction(async (tx) => {
      let id: string;
      if (v.id) {
        const atual = await tx.modeloOficial.findUnique({ where: { id: v.id } });
        if (!atual) throw new ErroNegocio("Modelo não encontrado.");
        if (atual.situacao !== "rascunho" && atual.situacao !== "recusado") {
          throw new ErroNegocio("Só é possível editar um modelo em rascunho ou recusado.");
        }
        if (atual.enviadoParaAprovacaoEm && atual.nome !== entrada.nome) {
          throw new ErroNegocio("O nome do modelo não muda depois de enviado para a Meta.");
        }
        const r = await tx.modeloOficial.updateMany({
          where: { id: atual.id, situacao: atual.situacao },
          data: { ...dadosModelo, situacao: "rascunho", motivo: null },
        });
        if (r.count === 0) throw new ErroNegocio("Este modelo já mudou. Atualize a página.");
        id = atual.id;
      } else {
        id = (await tx.modeloOficial.create({ data: { ...dadosModelo, criadoPorId: ator.id } })).id;
      }
      await registrarAuditoria(
        {
          usuarioId: ator.id,
          acao: v.id ? "whatsapp.modelo.editar" : "whatsapp.modelo.criar",
          entidade: "ModeloOficial",
          entidadeId: id,
          diff: { variaveis: entrada.exemplos.length, botoes: entrada.botoes.length },
        },
        tx,
      );
      return { id };
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new ErroNegocio("Já existe um modelo com este nome.");
    throw e;
  }
}

export async function enviarParaAprovacao(ator: UsuarioAtual, id: string): Promise<void> {
  exigir(ator);
  const modelo = await prisma.modeloOficial.findUnique({ where: { id }, include: { midia: true } });
  if (!modelo) throw new ErroNegocio("Modelo não encontrado.");
  if (modelo.situacao !== "rascunho") throw new ErroNegocio("Só é possível enviar um modelo em rascunho.");
  const erro = validarModelo(paraTela(modelo));
  if (erro) throw new ErroNegocio(erro);
  const comMidia = modelo.cabecalho === "imagem" || modelo.cabecalho === "video";
  if (comMidia && !modelo.midia) throw new ErroNegocio("Envie o arquivo do cabeçalho antes de mandar para aprovação.");

  const cliente = clienteOuErro();
  let resposta: { metaId: string; situacao: string };
  let handle: string | null = null;
  try {
    // Sobe o exemplo a cada envio: um recibo guardado de outra tentativa pode não valer mais (131009).
    if (modelo.midia) {
      handle = await cliente.subirExemplo(new Uint8Array(modelo.midia.dados), modelo.midia.tipo);
      await prisma.midiaOficial.update({ where: { id: modelo.midia.id }, data: { handleExemplo: handle } });
    }
    const midia = modelo.midia ? { ...modelo.midia, handleExemplo: handle ?? modelo.midia.handleExemplo } : null;
    const corpoMeta = corpoModeloMeta({ ...modelo, midia });
    if (modelo.metaId) {
      // Já existe na Meta (recusado e corrigido): a Meta recusa criar outro com o mesmo nome, então edita.
      await cliente.editarModelo(modelo.metaId, corpoMeta);
      resposta = { metaId: modelo.metaId, situacao: "PENDING" };
    } else {
      resposta = await cliente.criarModelo(corpoMeta);
    }
  } catch (e) {
    if (e instanceof ErroMeta) throw new ErroNegocio(e.message);
    throw e;
  }

  const situacao = situacaoDaMeta(resposta.situacao) ?? "em_analise";
  const r = await prisma.modeloOficial.updateMany({
    where: { id, situacao: "rascunho" },
    data: { situacao, metaId: resposta.metaId || null, enviadoParaAprovacaoEm: new Date(), motivo: null, categoriaMudouEm: null },
  });
  if (r.count === 0) throw new ErroNegocio("Este modelo já mudou. Atualize a página.");
  await registrarAuditoria({
    usuarioId: ator.id,
    acao: "whatsapp.modelo.enviar",
    entidade: "ModeloOficial",
    entidadeId: id,
    diff: { situacao },
  });
}

/** Sem checagem de permissão: para o cron e para quem já a conferiu. */
export async function sincronizarModelos(agora: Date): Promise<{ atualizados: number }> {
  const remotos = await clienteOuErro().listarModelos().catch((e) => {
    if (e instanceof ErroMeta) throw new ErroNegocio(e.message);
    throw e;
  });
  const locais = await prisma.modeloOficial.findMany();
  let atualizados = 0;
  for (const r of remotos) {
    const local = locais.find((m) => m.metaId === r.metaId) ?? locais.find((m) => !m.metaId && m.enviadoParaAprovacaoEm !== null && m.nome === r.nome);
    if (!local) continue;
    const situacao = situacaoDaMeta(r.situacao);
    let mudou = false;
    if (local.metaId !== r.metaId) {
      await prisma.modeloOficial.update({ where: { id: local.id }, data: { metaId: r.metaId } });
      mudou = true;
    }
    // A Meta é quem manda na categoria: se ela reclassificou, guarda a nova e a data do aviso.
    if (r.categoria && r.categoria !== local.categoria && local.situacao !== "rascunho") {
      await prisma.modeloOficial.update({ where: { id: local.id }, data: { categoria: r.categoria, categoriaMudouEm: agora } });
      mudou = true;
    }
    // Em rascunho o modelo está sendo corrigido aqui: a situação antiga da Meta não desfaz a edição.
    if (situacao && situacao !== local.situacao && local.situacao !== "rascunho") {
      await aplicarSituacaoModelo(local.id, situacao, situacao === "recusado" ? (r.motivo?.slice(0, 255) ?? null) : null);
      mudou = true;
    }
    if (mudou) atualizados++;
  }
  await prisma.configuracaoWhatsapp.upsert({
    where: { id: "unica" },
    create: { id: "unica", modelo: MODELO_PADRAO, limiteMensalMicroUsd: LIMITE_PADRAO_MICRO_USD, modelosSincronizadosEm: agora },
    update: { modelosSincronizadosEm: agora },
  });
  return { atualizados };
}

export async function sincronizarModelosComo(ator: UsuarioAtual, agora: Date): Promise<{ atualizados: number }> {
  exigir(ator);
  return sincronizarModelos(agora);
}

function tipoPelosBytes(b: Uint8Array): "image/jpeg" | "image/png" | "video/mp4" | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 4 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b.length >= 8 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) return "video/mp4";
  return null;
}

export async function salvarMidia(ator: UsuarioAtual, arquivo: File): Promise<{ id: string; nome: string }> {
  exigir(ator);
  // Evita ler na memória um arquivo enorme: o maior limite aceito é o do vídeo.
  if (arquivo.size > MAX_VIDEO_BYTES) throw new ErroNegocio("O arquivo passa de 15 MB (limite do vídeo; imagem vai até 5 MB).");
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  const tipo = tipoPelosBytes(bytes);
  if (!tipo) throw new ErroNegocio("Arquivo não aceito. Envie uma imagem JPEG ou PNG, ou um vídeo MP4.");
  if (tipo === "video/mp4" && bytes.length > MAX_VIDEO_BYTES) throw new ErroNegocio("O vídeo passa de 15 MB.");
  if (tipo !== "video/mp4" && bytes.length > MAX_IMAGEM_BYTES) throw new ErroNegocio("A imagem passa de 5 MB.");
  const nome = randomBytes(16).toString("hex");
  const midia = await prisma.midiaOficial.create({
    data: { nome, tipo, tamanho: bytes.length, dados: bytes, criadoPorId: ator.id },
  });
  await registrarAuditoria({
    usuarioId: ator.id,
    acao: "whatsapp.midia.subir",
    entidade: "MidiaOficial",
    entidadeId: midia.id,
    diff: { tipo, tamanho: bytes.length },
  });
  return { id: midia.id, nome };
}
