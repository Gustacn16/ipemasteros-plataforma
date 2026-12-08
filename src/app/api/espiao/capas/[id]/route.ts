import { ErroPermissao } from "@/lib/permissoes";
import { obterUsuarioAtual } from "@/lib/sessao";
import { obterCapa } from "@/modulos/espiao/servicos/visao";

/** Capa de um post de concorrente, guardada na coleta. Só para quem vê o Espião. */
export async function GET(_: Request, { params }: RouteContext<"/api/espiao/capas/[id]">) {
  const usuario = await obterUsuarioAtual();
  if (!usuario) return new Response(null, { status: 401 });
  const { id } = await params;
  let capa: Awaited<ReturnType<typeof obterCapa>>;
  try {
    capa = await obterCapa(usuario, id);
  } catch (e) {
    if (e instanceof ErroPermissao) return new Response(null, { status: 403 });
    throw e;
  }
  if (!capa) return new Response(null, { status: 404 });
  return new Response(capa.dados as BodyInit, {
    headers: {
      "Content-Type": capa.tipo,
      // A capa de um post não muda.
      "Cache-Control": "private, max-age=2592000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
