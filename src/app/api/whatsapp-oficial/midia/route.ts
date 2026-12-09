import { ErroNegocio } from "@/lib/erros";
import { ErroPermissao } from "@/lib/permissoes";
import { exigirPermissao } from "@/lib/sessao";
import { MAX_VIDEO_BYTES } from "@/modulos/whatsapp/oficial/regras";
import { salvarMidia } from "@/modulos/whatsapp/oficial/modelos";

/** Upload (multipart) da mídia do cabeçalho de um modelo. Só para quem tem `whatsapp:oficial`. */
export async function POST(request: Request) {
  try {
    const ator = await exigirPermissao("whatsapp:oficial");
    // Recusa antes de ler o corpo inteiro na memória.
    const tamanho = Number(request.headers.get("content-length"));
    if (Number.isFinite(tamanho) && tamanho > MAX_VIDEO_BYTES + 64 * 1024) {
      return Response.json({ erro: "Arquivo grande demais." }, { status: 413 });
    }
    const form = await request.formData().catch(() => null);
    const arquivo = form?.get("arquivo");
    if (!(arquivo instanceof File)) return Response.json({ erro: "Escolha um arquivo." }, { status: 400 });
    return Response.json(await salvarMidia(ator, arquivo));
  } catch (e) {
    if (e instanceof ErroPermissao) return Response.json({ erro: "Você não tem permissão para esta ação." }, { status: 403 });
    if (e instanceof ErroNegocio) return Response.json({ erro: e.message }, { status: 400 });
    throw e;
  }
}
