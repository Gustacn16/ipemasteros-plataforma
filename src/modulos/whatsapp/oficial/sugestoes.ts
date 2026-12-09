import type { EntradaModelo } from "./regras";

const NAO_QUERO_RECEBER = [{ tipo: "resposta" as const, texto: "Não quero receber" }];

/** Os 4 modelos sugeridos, criados como rascunho na primeira abertura da tela. */
export const SUGESTOES: EntradaModelo[] = [
  {
    nome: "boas_vindas_onboarding",
    categoria: "utilidade",
    cabecalho: "video",
    cabecalhoTexto: null,
    corpo:
      "Olá, {{1}}! Seja bem-vindo(a) à IPEMaster. 🎉 Preparamos um vídeo rápido explicando os seus primeiros passos na {{2}}. Qualquer dúvida, é só responder esta mensagem.",
    exemplos: ["Maria", "plataforma"],
    rodape: null,
    botoes: [],
  },
  {
    nome: "aviso_formatura",
    categoria: "utilidade",
    cabecalho: "nenhum",
    cabecalhoTexto: null,
    corpo: "Olá, {{1}}! A formatura da {{2}} será em {{3}}. Em breve enviaremos os detalhes. Parabéns pela conquista! 🎓",
    exemplos: ["Maria", "Turma 12", "20/12/2026"],
    rodape: null,
    botoes: [],
  },
  {
    nome: "follow_up_lead",
    categoria: "marketing",
    cabecalho: "nenhum",
    cabecalhoTexto: null,
    corpo: "Oi, {{1}}! Vi que você se interessou pelos nossos cursos. Posso te ajudar a escolher a melhor opção?",
    exemplos: ["Maria"],
    rodape: null,
    botoes: NAO_QUERO_RECEBER,
  },
  {
    nome: "fim_de_ano",
    categoria: "marketing",
    cabecalho: "nenhum",
    cabecalhoTexto: null,
    corpo: "{{1}}, toda a equipe IPEMaster deseja a você um ótimo fim de ano! Obrigado por fazer parte da nossa história. ✨",
    exemplos: ["Maria"],
    rodape: null,
    botoes: NAO_QUERO_RECEBER,
  },
];
