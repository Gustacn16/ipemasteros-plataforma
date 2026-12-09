import { prisma } from "@/lib/prisma";

/** Pública de propósito: é daqui que a Meta baixa a mídia do cabeçalho. O nome é um hex aleatório de 32 caracteres. */
export async function GET(_: Request, { params }: RouteContext<"/api/whatsapp-oficial/midia/[nome]">) {
  const { nome } = await params;
  if (!/^[0-9a-f]{32}$/.test(nome)) return new Response(null, { status: 404 });
  const midia = await prisma.midiaOficial.findUnique({ where: { nome }, select: { dados: true, tipo: true } });
  if (!midia) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(midia.dados), {
    headers: {
      "Content-Type": midia.tipo,
      "Cache-Control": "public, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
