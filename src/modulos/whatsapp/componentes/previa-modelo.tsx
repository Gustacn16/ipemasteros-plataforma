import { variaveisDoTexto, type BotaoModelo } from "../oficial/regras";

export type DadosPrevia = {
  cabecalho: "nenhum" | "texto" | "imagem" | "video";
  cabecalhoTexto: string | null;
  midiaNome: string | null;
  corpo: string;
  exemplos: string[];
  rodape: string | null;
  botoes: BotaoModelo[];
};

/** Troca {{n}} pelo exemplo da variável (ou deixa o marcador se ainda não há exemplo). */
export function textoComExemplos(texto: string, exemplos: string[]): string {
  return texto.replace(/\{\{(\d+)\}\}/g, (marcador, n: string) => exemplos[Number(n) - 1]?.trim() || marcador);
}

/** Prévia do modelo em balão de WhatsApp, com os exemplos no lugar das variáveis. */
export function PreviaModelo({ dados }: { dados: DadosPrevia }) {
  const url = dados.midiaNome ? `/api/whatsapp-oficial/midia/${dados.midiaNome}` : null;
  const temVariaveis = variaveisDoTexto(dados.corpo).length > 0;
  return (
    <div className="rounded-lg bg-[#e5ddd5] p-4" aria-label="Prévia da mensagem">
      <div className="max-w-xs rounded-lg rounded-tl-none bg-white p-2 text-sm shadow">
        {dados.cabecalho === "texto" && dados.cabecalhoTexto && <p className="mb-1 font-semibold">{dados.cabecalhoTexto}</p>}
        {dados.cabecalho === "imagem" &&
          (url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt="Imagem do cabeçalho" className="mb-1 max-h-48 w-full rounded object-cover" />
          ) : (
            <div className="text-muted-foreground mb-1 grid h-24 place-items-center rounded bg-neutral-100 text-xs">Imagem do cabeçalho</div>
          ))}
        {dados.cabecalho === "video" &&
          (url ? (
            <video src={url} controls className="mb-1 max-h-48 w-full rounded" />
          ) : (
            <div className="text-muted-foreground mb-1 grid h-24 place-items-center rounded bg-neutral-100 text-xs">Vídeo do cabeçalho</div>
          ))}
        <p className="whitespace-pre-wrap">{textoComExemplos(dados.corpo, dados.exemplos) || "O texto da mensagem aparece aqui."}</p>
        {dados.rodape && <p className="mt-1 text-xs text-neutral-500">{dados.rodape}</p>}
      </div>
      {dados.botoes.map((b, i) => (
        <div key={i} className="mt-1 max-w-xs rounded-lg bg-white p-2 text-center text-sm font-medium text-sky-700 shadow">
          {b.texto || "Botão"}
        </div>
      ))}
      {temVariaveis && <p className="mt-2 text-xs text-neutral-600">Os exemplos entram no lugar das variáveis.</p>}
    </div>
  );
}
