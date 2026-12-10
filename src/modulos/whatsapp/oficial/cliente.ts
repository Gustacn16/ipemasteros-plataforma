// Cliente da Cloud API do WhatsApp (Meta). Sem "server-only" para poder ser testado com
// fetch falso. O token vai só no header, nunca na URL nem em mensagem de erro; o erro
// original da Meta só aparece (curto, sem token) quando o código não tem tradução.
import type { ModeloOficial } from "@/generated/prisma/client";
import { BASE_GRAPH, ErroMeta } from "@/lib/meta-graph";
import { variaveisDoTexto, type BotaoModelo } from "./regras";

export type ConfigOficial = { token: string; numeroId: string; wabaId: string };

export function lerConfigOficial(env: Record<string, string | undefined> = process.env): ConfigOficial | null {
  // trim: um espaço ou quebra de linha colado no painel quebraria o endereço da Meta.
  const token = env.WHATSAPP_OFICIAL_TOKEN?.trim();
  const numeroId = env.WHATSAPP_OFICIAL_NUMERO_ID?.trim();
  const wabaId = env.WHATSAPP_OFICIAL_WABA_ID?.trim();
  if (!token || !numeroId || !wabaId) return null;
  return { token, numeroId, wabaId };
}

/** Mensagem original da Meta, curta e sem nada que pareça token, para o código desconhecido. */
function detalheMeta(mensagem: string): string {
  const limpa = mensagem.replace(/EA[A-Za-z0-9]{20,}/g, "[token]").replace(/\s+/g, " ").trim().slice(0, 200);
  return limpa ? ` (${limpa})` : "";
}

export function traduzirErroOficial(codigo: number | undefined, mensagem: string): string {
  switch (codigo) {
    case 190:
      return "O token da Meta venceu ou foi revogado.";
    case 10:
    case 200:
      return "O token não tem permissão para o WhatsApp.";
    case 131026:
      return "Este número não tem WhatsApp.";
    case 131047:
      return "Passou a janela de 24 h: só modelo aprovado.";
    case 132001:
      return "O modelo não existe ou não está aprovado.";
    case 133010:
      return "O número oficial ainda não foi registrado na Meta.";
    case 131056:
    case 80007:
      return "Muitos envios seguidos; tente mais tarde.";
    default:
      return `A Meta recusou: código ${codigo ?? "desconhecido"}.${detalheMeta(mensagem)}`;
  }
}

type RespostaMeta = { error?: { code?: number; message?: string; error_user_msg?: string; error_data?: { details?: string } } } & Record<string, unknown>;

const ORIGEM_GRAPH = new URL(BASE_GRAPH).origin;
/** Tempo máximo de cada chamada à Meta; ao estourar, cai em "Não foi possível falar com a Meta.". */
export const TEMPO_LIMITE_MS = 30_000;

export function criarClienteOficial(config: ConfigOficial, fetchFn: typeof fetch = fetch) {
  async function pedir(url: string, init: RequestInit, autorizacao = `Bearer ${config.token}`): Promise<RespostaMeta> {
    let completa = `${BASE_GRAPH}/${url}`;
    if (url.startsWith("https://")) {
      // O token vai no header: só segue endereços absolutos da própria Graph API.
      if (!URL.canParse(url) || new URL(url).origin !== ORIGEM_GRAPH) throw new ErroMeta("A Meta respondeu com um endereço inesperado.");
      completa = url;
    }
    let resposta: Response;
    try {
      resposta = await fetchFn(completa, {
        cache: "no-store",
        ...init,
        signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
        headers: { ...(init.headers as Record<string, string> | undefined), Authorization: autorizacao },
      });
    } catch {
      throw new ErroMeta("Não foi possível falar com a Meta.");
    }
    const corpo = (await resposta.json().catch(() => ({}))) as RespostaMeta;
    if (!resposta.ok || corpo.error) {
      const codigo = corpo.error?.code;
      // error_user_msg / error_data.details dizem qual campo a Meta recusou; message costuma ser genérica.
      const e = corpo.error;
      const motivo = e?.error_user_msg || e?.error_data?.details || e?.message || `HTTP ${resposta.status}`;
      throw new ErroMeta(traduzirErroOficial(codigo, motivo), codigo);
    }
    return corpo;
  }

  const postJson = (caminho: string, corpo?: unknown) =>
    pedir(caminho, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });

  return {
    async estadoNumero() {
      const r = await pedir(`${config.numeroId}?fields=verified_name,display_phone_number,quality_rating,messaging_limit_tier`, {});
      return {
        nome: String(r.verified_name ?? ""),
        telefone: String(r.display_phone_number ?? ""),
        qualidade: String(r.quality_rating ?? ""),
        limiteTier: typeof r.messaging_limit_tier === "string" ? r.messaging_limit_tier : null,
      };
    },

    async enviarModelo(para: string, modelo: { nome: string; idioma: "pt_BR" }, componentes: unknown[]) {
      const r = await postJson(`${config.numeroId}/messages`, {
        messaging_product: "whatsapp",
        to: para,
        type: "template",
        template: { name: modelo.nome, language: { code: modelo.idioma }, components: componentes },
      });
      const wamid = (r.messages as { id?: string }[] | undefined)?.[0]?.id;
      if (!wamid) throw new ErroMeta("A Meta não confirmou o envio.");
      return { wamid };
    },

    async criarModelo(corpoMeta: unknown) {
      const r = await postJson(`${config.wabaId}/message_templates`, corpoMeta);
      return { metaId: String(r.id ?? ""), situacao: String(r.status ?? "") };
    },

    /** Edita um modelo já criado na Meta (ex.: recusado e corrigido). Nome e idioma não mudam na edição. */
    async editarModelo(metaId: string, corpoMeta: unknown) {
      const { category, components } = corpoMeta as { category?: unknown; components?: unknown };
      await postJson(encodeURIComponent(metaId), { category, components });
    },

    async listarModelos() {
      const saida: { metaId: string; nome: string; situacao: string; motivo: string | null; categoria: "utilidade" | "marketing" | null }[] = [];
      // A Meta já recusou a leitura com "código 100 (Invalid parameter)": tenta de novo com menos
      // parâmetros (sem limit, depois só os campos básicos) antes de desistir.
      const tentativas = [
        `${config.wabaId}/message_templates?fields=id,name,status,category,rejected_reason&limit=100`,
        `${config.wabaId}/message_templates?fields=id,name,status,category,rejected_reason`,
        `${config.wabaId}/message_templates?fields=id,name,status,category`,
      ];
      let primeira: RespostaMeta | undefined;
      for (const [i, url] of tentativas.entries()) {
        try {
          primeira = await pedir(url, {});
          break;
        } catch (e) {
          if (!(e instanceof ErroMeta) || e.codigo !== 100 || i === tentativas.length - 1) throw e;
        }
      }
      let proxima: string | undefined;
      let r: RespostaMeta | undefined = primeira;
      while (r) {
        for (const t of (r.data as { id: string; name: string; status: string; category?: string; rejected_reason?: string }[] | undefined) ?? []) {
          const motivo = t.rejected_reason && t.rejected_reason !== "NONE" ? t.rejected_reason : null;
          const categoria = t.category === "MARKETING" ? "marketing" : t.category === "UTILITY" ? "utilidade" : null;
          saida.push({ metaId: t.id, nome: t.name, situacao: t.status, motivo, categoria });
        }
        proxima = (r.paging as { next?: string } | undefined)?.next;
        r = proxima ? await pedir(proxima, {}) : undefined;
      }
      return saida;
    },

    async subirExemplo(bytes: Uint8Array, tipo: string): Promise<string> {
      const app = await pedir("app", {});
      // A Meta pede o nome do arquivo na sessão de upload; sem ele o recibo (h) pode ser recusado no modelo (131009).
      const extensao = tipo.split("/")[1]?.replace("jpeg", "jpg") ?? "bin";
      const sessao = await postJson(
        `${String(app.id)}/uploads?file_name=exemplo.${extensao}&file_length=${bytes.byteLength}&file_type=${encodeURIComponent(tipo)}`,
      );
      const r = await pedir(
        String(sessao.id),
        { method: "POST", headers: { file_offset: "0" }, body: bytes as unknown as BodyInit },
        `OAuth ${config.token}`,
      );
      if (typeof r.h !== "string" || !r.h) throw new ErroMeta("A Meta não aceitou o arquivo de exemplo.");
      return r.h;
    },

    async inscreverApp(): Promise<void> {
      await postJson(`${config.wabaId}/subscribed_apps`);
    },
  };
}

/** JSON de criação do modelo na Meta. */
export function corpoModeloMeta(m: ModeloOficial & { midia: { handleExemplo: string | null } | null }): unknown {
  const exemplos = m.exemplos as string[];
  const componentes: Record<string, unknown>[] = [];
  if (m.cabecalho === "texto" && m.cabecalhoTexto) {
    const c: Record<string, unknown> = { type: "HEADER", format: "TEXT", text: m.cabecalhoTexto };
    componentes.push(c);
  } else if (m.cabecalho === "imagem" || m.cabecalho === "video") {
    const c: Record<string, unknown> = { type: "HEADER", format: m.cabecalho === "imagem" ? "IMAGE" : "VIDEO" };
    if (m.midia?.handleExemplo) c.example = { header_handle: [m.midia.handleExemplo] };
    componentes.push(c);
  }
  const corpo: Record<string, unknown> = { type: "BODY", text: m.corpo };
  const vars = variaveisDoTexto(m.corpo);
  if (vars.length > 0) corpo.example = { body_text: [exemplos.slice(0, vars.length)] };
  componentes.push(corpo);
  if (m.rodape) componentes.push({ type: "FOOTER", text: m.rodape });
  const botoes = m.botoes as BotaoModelo[];
  if (botoes.length > 0) {
    componentes.push({
      type: "BUTTONS",
      buttons: botoes.map((b) =>
        b.tipo === "url" ? { type: "URL", text: b.texto, url: b.url } : { type: "QUICK_REPLY", text: b.texto },
      ),
    });
  }
  return { name: m.nome, language: "pt_BR", category: m.categoria === "marketing" ? "MARKETING" : "UTILITY", components: componentes };
}
