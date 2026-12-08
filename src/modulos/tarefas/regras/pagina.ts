/** Regras puras das páginas de Tarefas (spec 2026-12-08-tarefas-paginas). */

/** Em bytes; abaixo do limite de corpo das server actions (next.config.mjs, 2 MB). */
export const TAMANHO_MAXIMO_PAGINA = 900_000;
const PROFUNDIDADE_MAXIMA = 60; // o MySQL recusa JSON com mais de 100 níveis
export const ERRO_PAGINA_PROFUNDA = "A página tem níveis demais. Diminua o recuo das listas.";
export const ERRO_PAGINA_GRANDE = "Página grande demais, divida em subpáginas.";
export const ERRO_CONFLITO_PAGINA = "Outra pessoa alterou esta página. Copie o seu texto e recarregue.";
export const ERRO_PAGINA_CICLO = "Uma página não pode ficar dentro dela mesma.";

/** Só o que o editor da página produz; o resto é recusado (cliente alterado). */
const NOS_ACEITOS = new Set([
  "doc",
  "paragraph",
  "heading",
  "text",
  "bulletList",
  "orderedList",
  "listItem",
  "taskList",
  "taskItem",
  "blockquote",
  "codeBlock",
  "horizontalRule",
  "hardBreak",
  "table",
  "tableRow",
  "tableHeader",
  "tableCell",
]);
const MARCAS_ACEITAS = new Set(["bold", "italic", "strike", "code", "link", "underline"]);
const PROTOCOLOS_LINK = ["http:", "https:", "mailto:"];

type No = { type?: unknown; content?: unknown; marks?: unknown; attrs?: unknown };

/** Mesma regra no editor (ao colar) e no servidor: só http, https e mailto absolutos. */
export function linkPermitido(href: unknown): boolean {
  if (typeof href !== "string") return false;
  try {
    return PROTOCOLOS_LINK.includes(new URL(href).protocol);
  } catch {
    return false;
  }
}

function validarNo(no: unknown, nivel = 0): string | null {
  if (nivel > PROFUNDIDADE_MAXIMA) return ERRO_PAGINA_PROFUNDA;
  if (!no || typeof no !== "object") return "Conteúdo inválido.";
  const { type, content, marks } = no as No;
  if (typeof type !== "string" || !NOS_ACEITOS.has(type)) return "A página tem um bloco que o editor não aceita.";
  if (marks !== undefined) {
    if (!Array.isArray(marks)) return "Conteúdo inválido.";
    for (const m of marks as No[]) {
      if (!m || typeof m.type !== "string" || !MARCAS_ACEITAS.has(m.type)) return "A página tem uma formatação que o editor não aceita.";
      if (m.type === "link" && !linkPermitido((m.attrs as { href?: unknown } | undefined)?.href)) return "Links só podem ser http, https ou e-mail.";
    }
  }
  if (content !== undefined) {
    if (!Array.isArray(content)) return "Conteúdo inválido.";
    for (const filho of content) {
      const erro = validarNo(filho, nivel + 1);
      if (erro) return erro;
    }
  }
  return null;
}

/**
 * Cópia do documento só com objetos comuns, para mandar à server action. O ProseMirror cria os
 * attrs (título, checklist, tabela) sem protótipo; o React envia esses objetos como "referência
 * temporária" e o servidor não consegue lê-los (o Prisma quebra ao gravar).
 */
export function conteudoParaEnvio(doc: unknown): unknown {
  return JSON.parse(JSON.stringify(doc ?? null));
}

/** null se o documento do TipTap pode ser gravado; senão, a mensagem para a tela. */
export function validarConteudoPagina(doc: unknown): string | null {
  if (new TextEncoder().encode(JSON.stringify(doc ?? null)).length > TAMANHO_MAXIMO_PAGINA) return ERRO_PAGINA_GRANDE;
  if (!doc || typeof doc !== "object" || (doc as No).type !== "doc") return "Conteúdo inválido.";
  return validarNo(doc);
}

type NoArvore = { id: string; paiId: string | null };

/** Ids de todas as páginas abaixo da raiz (filhas, netas…), sem a raiz. */
export function descendentes(paginas: NoArvore[], raizId: string): string[] {
  const filhasDe = new Map<string, string[]>();
  for (const p of paginas) if (p.paiId) filhasDe.set(p.paiId, [...(filhasDe.get(p.paiId) ?? []), p.id]);
  const achados: string[] = [];
  const fila = [...(filhasDe.get(raizId) ?? [])];
  while (fila.length) {
    const id = fila.shift()!;
    if (id === raizId || achados.includes(id)) continue;
    achados.push(id);
    fila.push(...(filhasDe.get(id) ?? []));
  }
  return achados;
}

export type PaginaArvore<T> = T & { filhas: PaginaArvore<T>[] };

/** true se subir pelos pais a partir da página volta nela mesma (ciclo). */
function emCiclo(paiDe: Map<string, string | null>, id: string): boolean {
  const vistos = new Set<string>();
  let atual: string | null | undefined = id;
  while (atual) {
    if (vistos.has(atual)) return atual === id;
    vistos.add(atual);
    atual = paiDe.get(atual);
  }
  return false;
}

/** Aninha as páginas por paiId, mantendo a ordem recebida. Pai ausente ou ciclo leva a página para a raiz. */
export function montarArvore<T extends NoArvore>(paginas: T[]): PaginaArvore<T>[] {
  const nos = new Map(paginas.map((p) => [p.id, { ...p, filhas: [] as PaginaArvore<T>[] }]));
  const paiDe = new Map(paginas.map((p) => [p.id, p.paiId]));
  const raiz: PaginaArvore<T>[] = [];
  for (const p of paginas) {
    const no = nos.get(p.id)!;
    const pai = p.paiId && !emCiclo(paiDe, p.id) ? nos.get(p.paiId) : undefined;
    (pai ? pai.filhas : raiz).push(no);
  }
  return raiz;
}
