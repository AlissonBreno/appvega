import { scalePer100, sumMacros } from '@vega/domain';
import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiRequestError, NetworkError } from '~/api/client';
import { useConfirmBatch, useIsConfirmingBatch } from '~/api/diary';
import { Button, buttonVariants } from '~/components/ui/shadcn/button';
import { useOnline } from '~/hooks/use-online';
import { formatGrams, formatKcal, formatKcalNumber } from '~/lib/format';
import { cn } from '~/lib/utils';
import { dayHref } from '~/pages/home/dates';
import { useBatchActions, useBatchState, type BatchItem } from './batch-context';
import { useAllowExit } from './discard-guard';
import { useFlow } from './flow-context';
import { FlowScreen } from './flow-frame';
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
    <li className="flex flex-col gap-1.5 rounded-2xl border border-border bg-surface px-4 py-3">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="shrink-0 text-[28px] leading-[1.15]">
          {item.emoji}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-base leading-[1.3] font-medium text-text">{item.name}</p>
          <p className="text-sm leading-[1.5] text-text-muted tabular-nums">{formatKcal(kcal)}</p>
        </div>
        <div className="inline-flex h-11 shrink-0 items-center gap-1 rounded-xl bg-surface-nested px-3 focus-within:ring-2 focus-within:ring-ring">
          <input
            aria-label={`Gramas de ${item.name}`}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={text}
            disabled={locked}
            onChange={(event) => onChange(event.target.value)}
            aria-invalid={grams === null || error !== undefined}
            aria-describedby={`${rangeId} ${errorId}`}
            className="w-14 border-0 bg-transparent text-right text-sm font-medium text-text tabular-nums outline-none disabled:opacity-50"
          />
          <span aria-hidden="true" className="text-sm text-text-muted">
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
          className="rounded-xl bg-surface-nested text-text-muted hover:bg-surface-nested/80 hover:text-text"
        >
          <Trash2 aria-hidden="true" className="size-4" />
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
 * Lote vazio (aberto direto ou após remover o último item) volta para a busca.
 */
export function Component() {
  const { date, mealId, mealEmoji, subtitle, close } = useFlow();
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

  // Lote aberto vazio: volta para a busca sem confundir com o clear() do sucesso ou do descarte.
  const [startedEmpty] = useState(() => items.length === 0);
  // Texto de cada campo enquanto o usuário digita (o lote só guarda gramas válidas).
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [error, setError] = useState<ConfirmError | null>(null);
  // Erro de rede: o lote pode já existir. Os campos ficam travados até um reenvio com resposta.
  const [held, setHeld] = useState(false);
  // O `disabled` só chega no próximo render: a ref barra o segundo clique do mesmo instante.
  const sending = useRef(false);

  const searchHref = `/refeicao/${mealId}/buscar?d=${date}`;

  useEffect(() => {
    if (startedEmpty) {
      void navigate(searchHref, { replace: true });
    }
  }, [startedEmpty, navigate, searchHref]);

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
    const removedLast = items.length === 1 && items[0]?.key === item.key;
    setDrafts((current) => {
      const next = { ...current };
      delete next[item.key];
      return next;
    });
    remove(item.key);
    if (removedLast) {
      void navigate(searchHref, { replace: true });
    }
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
          // Sem resposta, o lote pode já ter sido gravado. Os campos ficam travados para o
          // reenvio repetir o mesmo corpo no mesmo id, sem trocar as gramas por baixo.
          setHeld(cause instanceof NetworkError);
          setError(describeError(cause, sent));
        },
      },
    );
  };

  if (items.length === 0) {
    return null;
  }

  const summary = [
    { label: 'kcal', value: formatKcalNumber(totals.kcal), colorClass: 'text-text' },
    { label: 'Carboidratos', value: formatGrams(totals.carbG), colorClass: 'text-carb' },
    { label: 'Proteínas', value: formatGrams(totals.proteinG), colorClass: 'text-protein' },
    { label: 'Gorduras', value: formatGrams(totals.fatG), colorClass: 'text-fat' },
  ] as const;

  return (
    <FlowScreen
      title="Confirmar lote"
      subtitle={
        <>
          {mealEmoji ? <span aria-hidden="true">{mealEmoji} </span> : null}
          {subtitle}
        </>
      }
      onBack={close}
      onClose={close}
      bodyClassName="flex flex-col gap-6"
      footer={
        <div className="flex flex-col gap-2">
          {error ? (
            <p role="alert" className="text-sm text-danger-text">
              {error.message}
            </p>
          ) : null}
          {!online ? (
            <p className="text-sm text-text-muted">
              Sem conexão: confirme o lote quando estiver online.
            </p>
          ) : null}
          <Button
            type="button"
            size="lg"
            aria-busy={pending}
            disabled={pending || invalid || !online}
            onClick={submit}
            className="w-full rounded-xl bg-text font-semibold text-background hover:bg-text/90"
          >
            Confirmar lote
          </Button>
        </div>
      }
    >
      <section
        aria-label="Totais do lote"
        className="grid grid-cols-4 gap-2 rounded-2xl border border-border bg-surface-nested p-4"
      >
        {summary.map(({ label, value, colorClass }) => (
          <div key={label} className="min-w-0 text-center">
            <p
              className={cn(
                'text-lg leading-[1.25] font-bold tabular-nums sm:text-xl',
                colorClass,
              )}
            >
              {value}
            </p>
            <p className="truncate text-xs leading-[1.4] font-medium text-text-muted">{label}</p>
          </div>
        ))}
      </section>

      <ul aria-label="Itens do lote" className="flex flex-col gap-2">
        {items.map((item) => (
          <BatchRow
            key={item.key}
            item={item}
            text={textOf(item)}
            error={error?.items[item.key]}
            onChange={(text) => change(item, text)}
            onRemove={() => drop(item)}
            locked={pending || held}
          />
        ))}
      </ul>

      {pending || held ? (
        <Button
          type="button"
          variant="outline"
          size="lg"
          disabled
          className="w-full rounded-xl border-border bg-surface-nested text-text"
        >
          <Plus aria-hidden="true" className="size-4" />
          Adicionar mais alimentos
        </Button>
      ) : (
        <Link
          to={searchHref}
          replace
          className={cn(
            buttonVariants({ variant: 'outline', size: 'lg' }),
            'w-full rounded-xl border-border bg-surface-nested text-text hover:bg-surface-nested/80',
          )}
        >
          <Plus aria-hidden="true" className="size-4" />
          Adicionar mais alimentos
        </Link>
      )}
    </FlowScreen>
  );
}
