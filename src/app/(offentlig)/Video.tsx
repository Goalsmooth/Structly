// Video i en rolig ramme. preload="none": intet hentes, før man trykker afspil, så siden åbner hurtigt.
export function Video({ navn, titel }: { navn: string; titel: string }) {
  return (
    <figure className="off-video">
      <video controls playsInline preload="none" poster={`/video/${navn}.jpg`} width={1280} height={720} aria-label={titel}>
        <source src={`/video/${navn}.mp4`} type="video/mp4" />
      </video>
    </figure>
  );
}
