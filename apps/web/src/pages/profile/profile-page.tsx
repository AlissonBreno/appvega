import { todayLocal } from '@vega/domain';
import { LogOut } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { useOutlet } from 'react-router';
import { useGoals, useMe, useSaveGoals } from '~/api/me';
import { useDesktop } from '~/hooks/use-desktop';
import { useAuth } from '~/auth/use-auth';
import { ScreenHeader } from '~/components/shared/screen-header';
import { Button } from '~/components/ui/shadcn/button';
import { AboutCard } from './about-card';
import { GoalsForm } from './goals-form';
import { ProfileSummary } from './profile-summary';
import { ToolsCard } from './tools-card';

/** "Sair da conta": logout do `AuthProvider` (servidor, dados locais e ida ao login). */
function LogoutButton() {
  const { logout } = useAuth();
  const [leaving, setLeaving] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      aria-busy={leaving || undefined}
      disabled={leaving}
      className="h-[60px] min-h-[60px] w-full gap-2 rounded-lg border-danger bg-transparent px-4 text-base leading-[21px] font-light text-danger opacity-100 transition-[background-color] duration-150 ease hover:bg-danger/12 hover:text-danger active:translate-y-0 disabled:opacity-100 dark:border-danger dark:bg-transparent dark:text-danger dark:hover:bg-danger/12 dark:hover:text-danger"
      onClick={() => {
        setLeaving(true);
        void logout();
      }}
    >
      <LogOut aria-hidden="true" className="size-4 text-danger" />
      Sair da conta
    </Button>
  );
}

function GoalsCard({ children }: { children: ReactNode }) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col rounded-2xl bg-surface p-6 ring-1 ring-foreground/10"
    >
      <h2 id={headingId} className="text-2xl leading-[21px] font-bold text-text">
        <span aria-hidden="true">🎯 </span>
        Metas Diárias
      </h2>
      {children}
    </section>
  );
}

function GoalsSection({ today, latestWeightKg }: { today: string; latestWeightKg: number | null }) {
  const { data: goals, isPending, refetch } = useGoals(today);
  const save = useSaveGoals();
  if (goals) {
    const key = `${goals.effectiveFrom}:${goals.kcal}:${goals.carbG}:${goals.proteinG}:${goals.fatG}`;
    return <GoalsForm key={key} save={save} goals={goals} latestWeightKg={latestWeightKg} />;
  }
  if (isPending) {
    return (
      <p role="status" className="text-text-muted">
        Carregando as metas…
      </p>
    );
  }
  return (
    <div role="alert" className="flex flex-col items-start gap-2">
      <p className="text-danger-text">Não foi possível carregar as metas.</p>
      <Button type="button" variant="outline" onClick={() => void refetch()}>
        Tentar de novo
      </Button>
    </div>
  );
}

/**
 * `/perfil`: no desktop, identidade e ferramentas à esquerda e metas à direita.
 * No celular a ordem é resumo, metas, ferramentas, sobre e sair.
 */
export function Component() {
  const today = todayLocal();
  const { data: me } = useMe();
  const { data: goals } = useGoals(today);
  // `/perfil/refeicoes`, `/perfil/dados`, `/perfil/habilidades` e `/perfil/senha` abrem sobre esta tela. No celular ela fica inerte.
  const overlay = useOutlet();
  const desktop = useDesktop();
  const covered = overlay !== null && !desktop;

  return (
    <>
      <div inert={covered}>
        <ScreenHeader
          icon="user-cog"
          title="Perfil & metas"
          subtitle="Configure suas metas nutricionais"
          align="wide"
        />
        <div className="-mx-4 -mt-4 flex flex-col gap-4 px-4 pt-8 pb-4 lg:grid lg:grid-cols-[minmax(280px,420px)_minmax(0,1fr)] lg:items-start lg:gap-6 lg:px-[150px]">
          <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-4">
            <div className="order-1 lg:order-none">
              {me ? (
                <ProfileSummary me={me} kcalGoal={goals?.kcal} />
              ) : (
                <p role="status" className="text-text-muted">
                  Carregando o perfil…
                </p>
              )}
            </div>
            {me ? (
              <div className="order-3 lg:order-none">
                <ToolsCard />
              </div>
            ) : null}
            <div className="order-4 lg:order-none">
              <AboutCard />
            </div>
            <div className="order-5 lg:order-none">
              <LogoutButton />
            </div>
          </div>
          <div className="contents lg:block lg:min-w-0">
            <div className="order-2 lg:order-none">
              {me ? (
                <GoalsCard>
                  <GoalsSection today={today} latestWeightKg={me.latestWeight?.weightKg ?? null} />
                </GoalsCard>
              ) : null}
            </div>
          </div>
        </div>
      </div>
      {overlay}
    </>
  );
}
