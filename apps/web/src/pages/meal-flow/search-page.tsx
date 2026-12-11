import { useQueryClient } from '@tanstack/react-query';
import { normalizeText, type FoodListItem } from '@vega/domain';
import { Check, Plus, Star } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import {
  prefetchFood,
  SEARCH_DEBOUNCE_MS,
  SEARCH_MIN_CHARS,
  useFoodSearchNow,
  useToggleFavorite,
} from '~/api/foods';
import { Badge } from '~/components/ui/shadcn/badge';
import { Button, buttonVariants } from '~/components/ui/shadcn/button';
import { Input } from '~/components/ui/shadcn/input';
import { Label } from '~/components/ui/shadcn/label';
import { useDebouncedValue } from '~/hooks/use-debounced-value';
import { useOnline } from '~/hooks/use-online';
import { formatKcal } from '~/lib/format';
import { cn } from '~/lib/utils';
import { useBatchState } from './batch-context';
import { useFlow } from './flow-context';
import { FlowScreen } from './flow-frame';

const FAVORITES = 'favoritos';

type ItemProps = {
  food: FoodListItem;
  href: string;
  online: boolean;
  onPrefetch: (id: string) => void;
  onToggleFavorite: (food: FoodListItem) => void;
};

function FoodRow({ food, href, online, onPrefetch, onToggleFavorite }: ItemProps) {
  const prefetch = () => onPrefetch(food.id);
  return (
    <li className="flex items-center gap-1 border-b border-border last:border-0">
      <Link
        to={href}
        onFocus={prefetch}
        onPointerDown={prefetch}
        className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span aria-hidden="true" className="text-2xl">
          {food.emoji}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-medium text-text">{food.name}</span>
          <span className="text-sm text-text-muted">{formatKcal(food.kcal)} / 100 g</span>
        </span>
        {food.isOwn ? <Badge variant="secondary">Meu</Badge> : null}
      </Link>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        disabled={!online}
        aria-label={
          food.isFavorite ? `Remover dos favoritos: ${food.name}` : `Favoritar ${food.name}`
        }
        onClick={() => onToggleFavorite(food)}
      >
        <Star aria-hidden="true" className={cn(food.isFavorite && 'fill-current text-primary-text')} />
      </Button>
    </li>
  );
}

/** Busca de alimentos do fluxo: Todos/Favoritos, estrela e atalho para criar um alimento. */
export function Component() {
  const { date, mealId, mealEmoji, subtitle, close } = useFlow();
  const { items } = useBatchState();
  const navigate = useNavigate();
  const inputId = useId();
  const [params, setParams] = useSearchParams();
  // O campo é estado local; a URL só guarda o termo já assentado (ver o efeito abaixo).
  const [q, setQ] = useState(() => params.get('q') ?? '');
  // Termo que a busca de fato usa. O atalho de criar alimento usa o que está no campo, na hora.
  const searched = useDebouncedValue(q, SEARCH_DEBOUNCE_MS);
  const favorites = params.get('filtro') === FAVORITES;
  const online = useOnline();
  const client = useQueryClient();
  const toggle = useToggleFavorite();
  const { data, isError, isPlaceholderData, fetchStatus, refetch } = useFoodSearchNow({
    q: searched,
    favorites,
  });

  // Termo e filtro ficam na URL (com `replace`): voltar da porção mantém a busca e o filtro.
  const setParam = (name: string, value: string | null) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(name, value);
        else next.delete(name);
        return next;
      },
      { replace: true },
    );

  // Só o termo assentado vai para a URL: uma navegação por tecla renderizaria a Home e o fluxo
  // a cada letra. A URL é um sistema externo; o efeito só a sincroniza.
  const urlTerm = params.get('q') ?? '';
  useEffect(() => {
    if (searched === urlTerm) return;
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (searched) next.set('q', searched);
        else next.delete('q');
        return next;
      },
      { replace: true },
    );
  }, [searched, urlTerm, setParams]);

  const tooShort = !favorites && normalizeText(q).length < SEARCH_MIN_CHARS;
  // A lista vazia vale para `searched`; enquanto o campo muda ou a busca nova carrega, não vale.
  const settled = !isPlaceholderData && searched === q;
  const term = searched.trim();
  const typedName = q.trim();
  const createHref = `/refeicao/${mealId}/novo-alimento?${new URLSearchParams({
    ...(typedName ? { nome: typedName } : {}),
    d: date,
  })}`;

  let results;
  if (tooShort) {
    results = (
      <p className="text-sm text-text-muted">
        Digite pelo menos {SEARCH_MIN_CHARS} letras ou veja os seus favoritos.
      </p>
    );
  } else if (data && data.length > 0) {
    results = (
      <ul aria-label="Resultados" className="flex flex-col">
        {data.map((food) => (
          <FoodRow
            key={food.id}
            food={food}
            href={`/refeicao/${mealId}/alimento/${food.id}?d=${date}`}
            online={online}
            onPrefetch={(id) => void prefetchFood(id, client)}
            onToggleFavorite={({ id, isFavorite }) => toggle.mutate({ id, favorite: !isFavorite })}
          />
        ))}
      </ul>
    );
  } else if (data && settled) {
    results = (
      <p className="text-sm text-text-muted">
        {favorites && !term ? 'Você ainda não tem favoritos.' : 'Nenhum alimento encontrado.'}
      </p>
    );
  } else if (isError) {
    results = (
      <div role="alert" className="flex flex-col items-start gap-2">
        <p className="text-danger-text">Não foi possível buscar.</p>
        <Button type="button" variant="outline" onClick={() => void refetch()}>
          Tentar de novo
        </Button>
      </div>
    );
  } else if (fetchStatus === 'paused') {
    results = (
      <p className="text-sm text-text-muted">
        Sem conexão: só aparecem as buscas já feitas neste aparelho.
      </p>
    );
  } else {
    results = <p className="text-sm text-text-muted">Buscando…</p>;
  }

  const batchHref = `/refeicao/${mealId}/lote?d=${date}`;
  const hasBatch = items.length > 0;

  return (
    <FlowScreen
      title="Adicionar alimento"
      subtitle={
        <>
          {mealEmoji ? <span aria-hidden="true">{mealEmoji} </span> : null}
          {subtitle}
        </>
      }
      onBack={hasBatch ? () => void navigate(batchHref, { replace: true }) : undefined}
      backLabel="Voltar ao lote"
      onClose={close}
      bodyClassName="flex flex-col gap-4"
      footer={
        <Link
          to={createHref}
          className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'w-full rounded-xl')}
        >
          <Plus aria-hidden="true" className="size-4" />
          Criar novo alimento
        </Link>
      }
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor={inputId}>Buscar alimento</Label>
        <Input
          id={inputId}
          type="text"
          enterKeyHint="search"
          autoComplete="off"
          value={q}
          onChange={(event) => setQ(event.target.value)}
        />
      </div>
      <div role="group" aria-label="Filtro" className="flex gap-2">
        {[
          { label: 'Todos', active: !favorites, value: null },
          { label: 'Favoritos', active: favorites, value: FAVORITES },
        ].map(({ label, active, value }) => (
          <Button
            key={label}
            type="button"
            variant={active ? 'secondary' : 'outline'}
            aria-pressed={active}
            onClick={() => setParam('filtro', value)}
          >
            {active ? <Check aria-hidden="true" /> : null}
            {label}
          </Button>
        ))}
      </div>
      {results}
      <p role="status" className="sr-only">
        {tooShort || !data || !settled
          ? ''
          : data.length === 1
            ? '1 alimento encontrado'
            : `${data.length} alimentos encontrados`}
      </p>
    </FlowScreen>
  );
}
