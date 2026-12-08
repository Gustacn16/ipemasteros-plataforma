// Capas dos posts dos concorrentes: baixadas da CDN da Meta e guardadas no banco,
// porque o link da Meta expira em poucos dias. Sem "server-only" para testar com fetch falso.
import { ErroNegocio } from "@/lib/erros";
import { daMeta } from "./groq";

const LIMITE_IMAGEM = 2 * 1024 * 1024;
const TEMPO_LIMITE_MS = 15_000;
const TIPOS = new Set(["image/jpeg", "image/png", "image/webp"]);

/** Baixa uma imagem só da CDN da Meta, só JPEG/PNG/WebP e até 2 MB. */
export async function baixarImagem(url: string, fetchFn: typeof fetch = fetch): Promise<{ dados: Uint8Array; tipo: string }> {
  let destino: URL;
  try {
    destino = new URL(url);
  } catch {
    throw new ErroNegocio("Endereço de imagem não permitido");
  }
  if (!daMeta(destino)) throw new ErroNegocio("Endereço de imagem não permitido");
  let resposta: Response;
  try {
    resposta = await fetchFn(destino.toString(), { signal: AbortSignal.timeout(TEMPO_LIMITE_MS), cache: "no-store" });
  } catch {
    throw new ErroNegocio("Não foi possível baixar a imagem");
  }
  const tipo = (resposta.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!resposta.ok || !resposta.body || !TIPOS.has(tipo)) {
    await resposta.body?.cancel();
    throw new ErroNegocio("Não foi possível baixar a imagem");
  }
  const leitor = resposta.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.byteLength;
    if (total > LIMITE_IMAGEM) {
      await leitor.cancel();
      throw new ErroNegocio("Imagem grande demais");
    }
    partes.push(value);
  }
  return { dados: new Uint8Array(Buffer.concat(partes)), tipo };
}
