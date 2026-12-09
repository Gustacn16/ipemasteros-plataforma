import { NextResponse } from "next/server";
import { descreverErro } from "@/modulos/nexu/servicos/descrever-erro";
import { assinaturaValida, processarWebhook, verificarAssinatura } from "@/modulos/whatsapp/oficial/webhook";

// Webhook da API oficial do WhatsApp (Meta).
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const challenge = verificarAssinatura(new URL(request.url).searchParams, process.env.WHATSAPP_OFICIAL_VERIFICACAO);
  if (challenge === null) return new NextResponse("Proibido", { status: 403 });
  return new NextResponse(challenge, { status: 200, headers: { "content-type": "text/plain" } });
}

export async function POST(request: Request) {
  const texto = await request.text();
  if (!assinaturaValida(texto, request.headers.get("x-hub-signature-256"), process.env.WHATSAPP_OFICIAL_APP_SECRET)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  let corpo: unknown;
  try {
    corpo = JSON.parse(texto);
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  try {
    await processarWebhook(corpo, new Date());
  } catch (e) {
    // 200 mesmo assim: a Meta repetiria a entrega sem fim. Log sem telefone nem texto.
    console.error("[whatsapp-oficial] falha no webhook:", descreverErro(e));
  }
  return NextResponse.json({ ok: true });
}
