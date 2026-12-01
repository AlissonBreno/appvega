import { scalePer100, sumMacros } from '@vega/domain';
import { Trash2 } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiRequestError, NetworkError } from '~/api/client';
import { useConfirmBatch, useIsConfirmingBatch } from '~/api/diary';
import { Button, buttonVariants } from '~/components/ui/shadcn/button';
import { Input } from '~/components/ui/shadcn/input';
import { useOnline } from '~/hooks/use-online';
import { formatGrams, formatKcal } from '~/lib/format';
import { dayHref } from '~/pages/home/dates';
import { useBatchActions, useBatchState, type BatchItem } from './batch-context';
import { useAllowExit } from './discard-guard';
import { FlowHeading, useFlow } from './flow-context';
import { PORTION_RANGE_MESSAGE, parsePortion, portionText } from './portion-input';

/** Erro da última confirmação: mensagem geral e, num 422, a mensagem de cada item (pela `key`). */
type ConfirmError = { message: string; items: Record<string, string> };

/** `items.<i>.foodId` → índice do item enviado. */
const itemIndex = (field: string): number | null => {
  const match = /^items\.(\d+)\./.exec(field);
  return match ? Number(match[1]) : null;
};

function describeError(error: unknown, sent: BatchItem[]): ConfirmError {
  if (error instanceof NetworkError) return { message: 'Sem conexão. Tente de novo.', items: {} };
  if (error instanceof ApiRequestError) {
    const items: Record<string, string> = {};
    for (const [field, message] of Object.entries(error.fields ?? {})) {
      const index = itemIndex(field);
      const item = index === null ? undefined : sent[index];
      if (item) items[item.key] = message;
    }
    return { message: error.message, items };
  }
  return { message: 'Não foi possível confirmar o lote. Tente de novo.', items: {} };
}

type RowProps = {
  item: BatchItem;
  text: string;
  error: string | undefined;
  onChange: (text: string) => void;
  onRemove: () => void;
  /** Confirmação em andamento: nada muda até a resposta. */
  locked: boolean;
};

function BatchRow({ item, text, error, onChange, onRemove, locked }: RowProps) {
  const rangeId = useId();
  const errorId = useId();
  const grams = parsePortion(text);
  const kcal = scalePer100(item.per100, grams ?? item.grams).kcal;
  return (
    <li className="flex flex-col gap-1 border-b border-border py-3 last:border-0">
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className="text-xl">
          {item.emoji}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-text">{item.name}</span>
          <span className="block text-xs text-text-muted tabular-nums">{formatKcal(kcal)}</span>
        </span>
        <div className="relative w-24 shrink-0">
          <Input
            aria-label={`Gramas de ${item.name}`}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={text}
            disabled={locked}
            onChange={(event) => onChange(event.target.value)}
            aria-invalid={grams === null || error !== undefined}
            aria-describedby={`${rangeId} ${errorId}`}
            className="pr-7 text-right tabular-nums"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-text-muted"
          >
            g
          </span>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Remover ${item.name}`}
          disabled={locked}
          onClick={onRemove}
        >
          <Trash2 aria-hidden="true" />
        </Button>
      </div>
      <p id={rangeId} aria-live="polite" className="text-sm text-danger-text empty:hidden">
        {grams === null ? PORTION_RANGE_MESSAGE : null}
      </p>
      <p id={errorId} className="text-sm text-danger-text empty:hidden">
        {error ?? null}
      </p>
    </li>
  );
}

/**
 * Revisão do lote: gramas editáveis, remoção, totais (prévia com `sumMacros`) e "Confirmar lote".
 * A confirmação reenvia sempre o mesmo `batchId` (idempotente); um clique a mais não repete o POST.
 */
export function Component() {
  const { date, mealId } = useFlow();
  const { batchId, items } = useBatchState();
  const { setGrams, remove, clear } = useBatchActions();
  const allowExit = useAllowExit();
  const navigate = useNavigate();
  const online = useOnline();
  // Sucesso no nível da mutação: libera a saída e limpa o lote mesmo se esta tela já tiver saído.
  const confirm = useConfirmBatch(date, () => {
    allowExit();
    clear();
  });
  const totalsId = useId();

  // Texto de cada campo enquanto o usuário digita (o lote só guarda gramas válidas).
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [error, setError] = useState<ConfirmError | null>(null);
  // O `disabled` só chega no próximo render: a ref barra o segundo clique do mesmo instante.
  const sending = useRef(false);

  const textOf = (item: BatchItem) => drafts[item.key] ?? portionText(item.grams);
  const invalid = items.some((item) => parsePortion(textOf(item)) === null);
  const totals = sumMacros(items.map((item) => scalePer100(item.per100, item.grams)));
  const confirming = useIsConfirmingBatch(date, batchId);
  const pending = confirm.isPending || confirming;

  const change = (item: BatchItem, text: string) => {
    setDrafts((current) => ({ ...current, [item.key]: text }));
    const grams = parsePortion(text);
    if (grams !== null) setGrams(item.key, grams);
  };

  const drop = (item: BatchItem) => {
    setDrafts((current) => {
      const next = { ...current };
      delete next[item.key];
      return next;
    });
    remove(item.key);
  };

  const submit = () => {
    if (sending.current || !batchId || items.length === 0 || invalid) return;
    sending.current = true;
    setError(null);
    const sent = items;
    confirm.mutate(
      {
        id: batchId,
        mealId,
        items: sent.map((item) => ({
          foodId: item.foodId,
          grams: item.grams,
          foodName: item.name,
          foodEmoji: item.emoji,
          per100: item.per100,
        })),
      },
      {
        onSuccess: () => void navigate(dayHref(date)),
        onError: (cause) => {
          sending.current = false;
          setError(describeError(cause, sent));
        },
      },
    );
  };

  const searchHref = `/refeicao/${mealId}/buscar?d=${date}`;

  return (
    <>
      <FlowHeading>Lote</FlowHeading>
      {items.length === 0 ? (
        <p className="text-text-muted">O lote está vazio.</p>
      ) : (
        <>
          <ul aria-label="Itens do lote" className="flex flex-col">
            {items.map((item) => (
              <BatchRow
                key={item.key}
                item={item}
                text={textOf(item)}
                error={error?.items[item.key]}
                onChange={(text) => change(item, text)}
                onRemove={() => drop(item)}
                locked={pending}
              />
            ))}
          </ul>
          <section aria-labelledby={totalsId} className="rounded-xl bg-surface-nested/60 p-4">
            <h3 id={totalsId} className="mb-2 text-sm font-semibold text-text-muted">
              Total do lote
            </h3>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
              {(
                [
                  ['Calorias', formatKcal(totals.kcal)],
                  ['Carboidratos', formatGrams(totals.carbG)],
                  ['Proteínas', formatGrams(totals.proteinG)],
                  ['Gorduras', formatGrams(totals.fatG)],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="flex flex-col">
                  <dt className="text-xs text-text-muted">{label}</dt>
                  <dd className="text-base font-semibold tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        </>
      )}
      {error ? (
        <p role="alert" className="text-sm text-danger-text">
          {error.message}
        </p>
      ) : null}
      {!online && items.length > 0 ? (
        <p className="text-sm text-text-muted">Sem conexão: confirme o lote quando estiver online.</p>
      ) : null}
      <Button
        type="button"
        size="lg"
        aria-busy={pending}
        disabled={pending || items.length === 0 || invalid || !online}
        onClick={submit}
      >
        Confirmar lote
      </Button>
      {pending ? (
        <Button type="button" variant="ghost" disabled className="self-start">
          Adicionar mais
        </Button>
      ) : (
        <Link
          to={searchHref}
          className={buttonVariants({ variant: 'ghost', className: 'self-start' })}
        >
          {items.length === 0 ? 'Buscar alimentos' : 'Adicionar mais'}
        </Link>
      )}
    </>
  );
}
