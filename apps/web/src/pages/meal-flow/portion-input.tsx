import {
  parseDecimalBR,
  PORTION_MAX_G,
  PORTION_MIN_G,
  PORTION_SHORTCUTS_G,
  PORTION_STEP_G,
  round1,
} from '@vega/domain';
import { Minus, Plus } from 'lucide-react';
import { useId } from 'react';
import { Button } from '~/components/ui/shadcn/button';
import { Input } from '~/components/ui/shadcn/input';
import { Label } from '~/components/ui/shadcn/label';
import { formatGrams } from '~/lib/format';
import { cn } from '~/lib/utils';

/** "Informe entre 1 g e 5.000 g" */
export const PORTION_RANGE_MESSAGE = `Informe entre ${formatGrams(PORTION_MIN_G)} e ${formatGrams(PORTION_MAX_G)}`;

/** Gramas do texto digitado ("150,5"), com 1 casa; `null` fora de 1–5000 g ou inválido. */
export function parsePortion(text: string): number | null {
  const value = parseDecimalBR(text);
  if (value === null) return null;
  const grams = round1(value);
  return grams >= PORTION_MIN_G && grams <= PORTION_MAX_G ? grams : null;
}

/** `150.5` → `'150,5'` (o texto do campo). */
export const portionText = (grams: number): string => String(grams).replace('.', ',');

const clamp = (grams: number) => Math.min(PORTION_MAX_G, Math.max(PORTION_MIN_G, grams));

type Props = { value: string; onChange: (value: string) => void; disabled?: boolean };

/** Quantidade em gramas: campo decimal pt-BR, ±10 g e atalhos. Controlado pelo texto. */
export function PortionInput({ value, onChange, disabled = false }: Props) {
  const inputId = useId();
  const errorId = useId();
  const grams = parsePortion(value);
  const current = round1(parseDecimalBR(value) ?? 0);
  const step = (delta: number) => onChange(portionText(clamp(round1(current + delta))));

  return (
    <section className="flex flex-col gap-4">
      <Label htmlFor={inputId} className="text-base leading-[1.3] font-medium text-text">
        Quantidade em gramas
      </Label>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          disabled={disabled}
          aria-label={`Menos ${PORTION_STEP_G} g`}
          onClick={() => step(-PORTION_STEP_G)}
          className="rounded-xl bg-surface-nested text-text hover:bg-surface-nested/80"
        >
          <Minus aria-hidden="true" />
        </Button>
        <div className="relative flex-1">
          <Input
            id={inputId}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={value}
            disabled={disabled}
            onChange={(event) => onChange(event.target.value)}
            aria-invalid={grams === null}
            aria-describedby={errorId}
            className="rounded-xl border-border bg-surface pr-8 text-center text-base font-medium tabular-nums"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-text-muted"
          >
            g
          </span>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          disabled={disabled}
          aria-label={`Mais ${PORTION_STEP_G} g`}
          onClick={() => step(PORTION_STEP_G)}
          className="rounded-xl bg-surface-nested text-text hover:bg-surface-nested/80"
        >
          <Plus aria-hidden="true" />
        </Button>
      </div>
      <p id={errorId} aria-live="polite" className="text-sm text-danger-text empty:hidden">
        {grams === null ? PORTION_RANGE_MESSAGE : null}
      </p>
      <div
        role="group"
        aria-label="Atalhos de porção"
        className="flex items-center gap-2 overflow-x-auto pb-0.5"
      >
        {PORTION_SHORTCUTS_G.map((shortcut) => {
          const selected = grams === shortcut;
          return (
            <Button
              key={shortcut}
              type="button"
              variant="ghost"
              disabled={disabled}
              aria-pressed={selected}
              onClick={() => onChange(portionText(shortcut))}
              className={cn(
                'shrink-0 rounded-full px-4 font-medium',
                selected
                  ? 'bg-text text-background hover:bg-text/90 hover:text-background'
                  : 'bg-surface-nested text-text hover:bg-surface-nested/80',
              )}
            >
              {formatGrams(shortcut)}
            </Button>
          );
        })}
      </div>
    </section>
  );
}
