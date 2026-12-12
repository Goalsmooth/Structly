// Fremdriftslinjen for sagens kontrol: Udarbejdelse › Til kontrol › Rettelser › Godkendt.
import { CheckCircle, Circle } from '@phosphor-icons/react/ssr';
import { TRIN } from '@/lib/kontrol-felles';

export function Fremdrift({ trin }: { trin: number }) {
  return (
    <ol className="fremdrift" aria-label="Fremdrift">
      {TRIN.map((t, i) => (
        <li key={t} className={i < trin ? 'gjort' : i === trin ? 'nu' : ''} aria-current={i === trin ? 'step' : undefined}>
          {i < trin ? <CheckCircle size={16} weight="fill" aria-hidden /> : <Circle size={16} weight={i === trin ? 'fill' : 'regular'} aria-hidden />}
          <span>{t}</span>
        </li>
      ))}
    </ol>
  );
}
