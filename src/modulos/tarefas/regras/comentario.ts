/** Regras puras dos comentários de tarefa (spec 2026-12-08-tarefas-comentarios). */

export const TAMANHO_MAXIMO_COMENTARIO = 5000;

export type ParteComentario = { tipo: "texto" | "link" | "tempo" | "mencao"; valor: string };

const LINK = String.raw`https?:\/\/[^\s<>"]+`;
// m:ss, mm:ss ou h:mm:ss (minutos e segundos até 59).
const TEMPO = String.raw`(?<![\d:])(?:\d{1,2}:)?[0-5]?\d:[0-5]\d(?![\d:])`;
const PONTUACAO_FINAL = ".,;:!?)]";

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Quebra o texto em partes para a tela; só destaca @ de quem foi mencionado. Nunca gera HTML. */
export function partesComentario(texto: string, nomesMencionados: string[]): ParteComentario[] {
  const nomes = [...new Set(nomesMencionados)].filter(Boolean).sort((a, b) => b.length - a.length);
  const alternativas = [`(${LINK})`, `(${TEMPO})`];
  if (nomes.length) alternativas.push(`(@(?:${nomes.map(escapar).join("|")}))(?![\\p{L}\\d])`);
  const regex = new RegExp(alternativas.join("|"), "gu");

  const partes: ParteComentario[] = [];
  const empurrar = (tipo: ParteComentario["tipo"], valor: string) => {
    if (!valor) return;
    const ultima = partes.at(-1);
    if (tipo === "texto" && ultima?.tipo === "texto") ultima.valor += valor;
    else partes.push({ tipo, valor });
  };

  let pos = 0;
  for (const m of texto.matchAll(regex)) {
    const inicio = m.index!;
    empurrar("texto", texto.slice(pos, inicio));
    if (m[1]) {
      // Laço em vez de regex: regex com "+$" fica quadrática em links longos cheios de pontos.
      let fim = m[1].length;
      while (fim > 0 && PONTUACAO_FINAL.includes(m[1][fim - 1])) fim--;
      empurrar("link", m[1].slice(0, fim));
      empurrar("texto", m[1].slice(fim));
    } else if (m[2]) empurrar("tempo", m[2]);
    else empurrar("mencao", m[3]);
    pos = inicio + m[0].length;
  }
  empurrar("texto", texto.slice(pos));
  return partes;
}

/** Ids que de fato viram menção: podem ser marcados, têm o @Nome no texto e não são o autor. */
export function mencoesValidas(texto: string, mencionados: string[], pessoas: { id: string; nome: string }[], autorId: string): string[] {
  const porId = new Map(pessoas.map((p) => [p.id, p.nome]));
  return [...new Set(mencionados)].filter((id) => {
    const nome = porId.get(id);
    if (!nome || id === autorId) return false;
    return new RegExp(`@${escapar(nome)}(?![\\p{L}\\d])`, "u").test(texto);
  });
}

/** Se o cursor está logo depois de um "@termo", devolve onde o @ começa e o termo (para a lista de pessoas). */
export function consultaMencao(texto: string, cursor: number): { inicio: number; termo: string } | null {
  const antes = texto.slice(0, cursor);
  const m = antes.match(/(^|\s)@([\p{L}\d]+(?: [\p{L}\d]+)?)?$/u);
  if (!m) return null;
  const termo = m[2] ?? "";
  return { inicio: cursor - termo.length - 1, termo };
}
