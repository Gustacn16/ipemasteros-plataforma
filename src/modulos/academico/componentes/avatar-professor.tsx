import { cn } from "@/lib/utils";

const iniciais = (nome: string) =>
  nome
    .replace(/^(dra?\.?)\s+/i, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");

/** Foto redonda do professor, ou as iniciais quando ainda não tem foto. */
export function AvatarProfessor({
  id,
  nome,
  fotoAtualizadaEm,
  className,
}: {
  id: string;
  nome: string;
  fotoAtualizadaEm: Date | null;
  className?: string;
}) {
  return (
    <span className={cn("bg-muted text-muted-foreground inline-flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full border text-sm font-medium", className)}>
      {fotoAtualizadaEm ? (
        // eslint-disable-next-line @next/next/no-img-element -- foto privada servida pela API, fora do otimizador
        <img src={`/api/professores/${id}/foto?v=${fotoAtualizadaEm.getTime()}`} alt={`Foto de ${nome}`} className="size-full object-cover" />
      ) : (
        <span aria-hidden>{iniciais(nome)}</span>
      )}
    </span>
  );
}
