// Descoberta de páginas no site do concorrente: a página inicial e os links que parecem de pós.

/** "concorrente.com.br" (ou uma URL dele) → página inicial em https. Inválido → null. */
export function urlDoSite(site: string): string | null {
  const bruto = site.trim();
  if (!bruto) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(bruto) ? bruto : `https://${bruto}`);
    if (!/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(u.hostname)) return null;
    return `https://${u.hostname.toLowerCase()}/`;
  } catch {
    return null;
  }
}

const semWww = (host: string) => host.toLowerCase().replace(/^www\./, "");

/** Chave para comparar endereços: sem protocolo, www, query, âncora e barra final. */
export function normalizarUrl(url: string): string {
  try {
    const u = new URL(url);
    return `${semWww(u.hostname)}${u.pathname.replace(/\/+$/, "")}`.toLowerCase();
  } catch {
    return url.trim().toLowerCase();
  }
}

const semAcento = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

const PESOS: [RegExp, number][] = [
  [/\bpos\b|pos-?graduac|posgraduac|especializac|\bmba\b|residencia/, 3],
  [/\bcursos?\b/, 2],
  [/matricula|inscric/, 1],
];
const FORA = /\/(blog|noticias?|artigos?|politica|privacidade|termos|login|entrar|carrinho|checkout|contato|tag|categoria)(\/|-|$)/;
const ARQUIVO = /\.(pdf|jpe?g|png|gif|webp|svg|zip|docx?|xlsx?|mp4)$/;

/** Até `vagas` links do mesmo site que parecem página de pós, sem os já conhecidos. */
export function escolherPaginasDePos(
  links: { url: string; texto: string }[],
  urlBase: string,
  conhecidas: Set<string>,
  vagas: number,
): { url: string; rotulo: string }[] {
  if (vagas <= 0) return [];
  let base: URL;
  try {
    base = new URL(urlBase);
  } catch {
    return [];
  }
  const vistos = new Set(conhecidas);
  const candidatos: { url: string; rotulo: string; peso: number }[] = [];
  for (const l of links) {
    let u: URL;
    try {
      u = new URL(l.url, base);
    } catch {
      continue;
    }
    if ((u.protocol !== "https:" && u.protocol !== "http:") || semWww(u.hostname) !== semWww(base.hostname)) continue;
    const caminho = semAcento(decodeURIComponent(u.pathname));
    if (caminho === "/" || FORA.test(caminho) || ARQUIVO.test(caminho)) continue;
    const alvo = `${caminho.replace(/[/_-]+/g, " ")} ${semAcento(l.texto)}`;
    const peso = PESOS.reduce((t, [re, p]) => (re.test(caminho.replace(/[/_]+/g, " ")) || re.test(alvo) ? Math.max(t, p) : t), 0);
    if (!peso) continue;
    u.search = "";
    u.hash = "";
    const chave = normalizarUrl(u.toString());
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    const texto = l.texto.replace(/\s+/g, " ").trim();
    const rotulo = (texto || caminho.split("/").filter(Boolean).at(-1)?.replace(/[-_]+/g, " ") || u.hostname).slice(0, 60).trim();
    candidatos.push({ url: u.toString().replace(/\/$/, u.pathname === "/" ? "/" : ""), rotulo, peso });
  }
  return candidatos
    .map((c, i) => ({ ...c, i }))
    .sort((a, b) => b.peso - a.peso || a.i - b.i)
    .slice(0, vagas)
    .map(({ url, rotulo }) => ({ url, rotulo }));
}
