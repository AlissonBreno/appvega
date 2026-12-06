import { todayLocal } from '@vega/domain';
import { useId } from 'react';
import { Outlet, useNavigate, useParams, useSearchParams } from 'react-router';
import { useDay } from '~/api/diary';
import { useDesktop } from '~/hooks/use-desktop';
import { dayHref, isIsoDay, longDate } from '~/pages/home/dates';
import { BatchProvider } from './batch-context';
import { DiscardGuard } from './discard-guard';
import { FlowContext } from './flow-context';
import { FlowContainer } from './flow-frame';

/** Lido pelo `AppShell`: enquanto o fluxo está aberto, a barra de abas do celular some. */
export const handle = { coversShell: true };

/**
 * Rota pai de `/refeicao/:mealId/*`, filha da Home: diálogo sobre a Home no desktop, tela cheia
 * no celular. Guarda o lote da (data, refeição) enquanto o fluxo está aberto; cada tela desenha
 * seu próprio cabeçalho, corpo rolável e rodapé fixo.
 */
export function Component() {
  const { mealId = '' } = useParams();
  const [params] = useSearchParams();
  const requested = params.get('d');
  const date = requested && isIsoDay(requested) ? requested : todayLocal();
  const desktop = useDesktop();
  const navigate = useNavigate();
  const headingId = useId();
  const { data: day } = useDay(date);
  const meal = day?.meals.find((item) => item.id === mealId) ?? null;

  const home = dayHref(date);
  const subtitle = meal ? `${meal.name} · ${longDate(date)}` : longDate(date);
  const close = () => void navigate(home);
  const flow = {
    date,
    mealId,
    mealName: meal?.name ?? null,
    mealEmoji: meal?.emoji ?? null,
    subtitle,
    goals: day?.goals ?? null,
    close,
    dialog: desktop,
    headingId,
  };

  return (
    <BatchProvider key={`${date}:${mealId}`} date={date} mealId={mealId}>
      <FlowContainer desktop={desktop} headingId={headingId} onClose={close}>
        <FlowContext value={flow}>
          {/* Fechar, Esc e qualquer saída do fluxo navegam: com itens no lote, o guarda pergunta. */}
          <DiscardGuard>
            <Outlet />
          </DiscardGuard>
        </FlowContext>
      </FlowContainer>
    </BatchProvider>
  );
}
