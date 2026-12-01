import { temPermissao } from "@/lib/permissoes";
import { obterUsuarioAtual } from "@/lib/sessao";
import { obterFotoProfessor } from "@/modulos/academico/servicos/professores";

/** Foto do professor. Só para quem vê o Acadêmico: é dado pessoal e não fica pública. */
export async function GET(_: Request, { params }: RouteContext<"/api/professores/[id]/foto">) {
  const usuario = await obterUsuarioAtual();
  if (!usuario || !temPermissao(usuario.papel, "academico:ver")) return new Response(null, { status: 401 });
  const { id } = await params;
  const foto = await obterFotoProfessor(usuario, id);
  if (!foto) return new Response(null, { status: 404 });
  return new Response(foto.dados, {
    headers: {
      "Content-Type": foto.tipo,
      // A URL muda (?v=) a cada nova foto.
      "Cache-Control": "private, max-age=2592000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
