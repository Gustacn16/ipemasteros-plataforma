import { describe, expect, it } from "vitest";
import { ErroNegocio } from "@/lib/erros";
import { baixarImagem } from "./imagem";

const CDN = "https://scontent.cdninstagram.com/v/capa.jpg";

function fetchFalso(corpo: Uint8Array, headers: Record<string, string>, status = 200) {
  const urls: string[] = [];
  const fn = (async (entrada: string | URL | Request) => {
    urls.push(String(entrada));
    return new Response(corpo as BodyInit, { status, headers });
  }) as typeof fetch;
  return { fn, urls };
}

describe("baixarImagem", () => {
  it("devolve os bytes e o tipo de uma imagem da CDN da Meta", async () => {
    const { fn } = fetchFalso(new Uint8Array([1, 2, 3]), { "content-type": "image/jpeg" });
    const r = await baixarImagem(CDN, fn);
    expect(r.tipo).toBe("image/jpeg");
    expect([...r.dados]).toEqual([1, 2, 3]);
  });

  it("recusa endereço fora da CDN da Meta sem chamar a rede", async () => {
    const { fn, urls } = fetchFalso(new Uint8Array([1]), { "content-type": "image/jpeg" });
    await expect(baixarImagem("https://exemplo.com/capa.jpg", fn)).rejects.toBeInstanceOf(ErroNegocio);
    await expect(baixarImagem("http://scontent.cdninstagram.com/v/capa.jpg", fn)).rejects.toBeInstanceOf(ErroNegocio);
    expect(urls).toHaveLength(0);
  });

  it("recusa o que não é imagem (ex.: vídeo de carrossel)", async () => {
    const { fn } = fetchFalso(new Uint8Array([1]), { "content-type": "video/mp4" });
    await expect(baixarImagem(CDN, fn)).rejects.toBeInstanceOf(ErroNegocio);
  });

  it("recusa imagem acima de 2 MB", async () => {
    const { fn } = fetchFalso(new Uint8Array(2 * 1024 * 1024 + 1), { "content-type": "image/webp" });
    await expect(baixarImagem(CDN, fn)).rejects.toBeInstanceOf(ErroNegocio);
  });

  it("recusa resposta de erro", async () => {
    const { fn } = fetchFalso(new Uint8Array([1]), { "content-type": "image/jpeg" }, 403);
    await expect(baixarImagem(CDN, fn)).rejects.toBeInstanceOf(ErroNegocio);
  });
});
