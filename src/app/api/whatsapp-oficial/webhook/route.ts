import { NextResponse } from "next/server";
import { descreverErro } from "@/modulos/nexu/servicos/descrever-erro";
import { assinaturaValida, ErroWebhook, processarWebhook, verificarAssinatura } from "@/modulos/whatsapp/oficial/webhook";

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
    // 500 para a Meta reentregar (os handlers são idempotentes). Log só com nome e códigos: sem telefone nem texto.
    const resumo = e instanceof ErroWebhook ? `${e.falhas} item(ns): ${descreverErro(e.primeiro)}` : descreverErro(e);
    console.error("[whatsapp-oficial] falha no webhook:", resumo);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
