import { todayLocal } from '@vega/domain';
import { ChevronRight, UserCog } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useGoals, useMe, useSaveGoals } from '~/api/me';
import { useAuth } from '~/auth/use-auth';
import { ScreenHeader } from '~/components/shared/screen-header';
import { Button } from '~/components/ui/shadcn/button';
import { AboutCard } from './about-card';
import { ChangePasswordForm } from './change-password-form';
import { GoalsForm } from './goals-form';
import { ProfileSection } from './profile-fields';
import { ProfileForm } from './profile-form';
import { ProfileSummary } from './profile-summary';
import { ThemeField } from './theme-field';
import { WeightForm } from './weight-form';

/** "Sair": usa o logout do `AuthProvider` (servidor, dados locais e ida ao login, nessa ordem). */
function LogoutButton() {
  const { logout } = useAuth();
  const [leaving, setLeaving] = useState(false);
  return (
    <Button
      type="button"
      variant="destructive"
      className="self-start"
      aria-busy={leaving || undefined}
      disabled={leaving}
      onClick={() => {
        setLeaving(true);
        void logout();
      }}
    >
      Sair
    </Button>
  );
}

function GoalsSection({ today, latestWeightKg }: { today: string; latestWeightKg: number | null }) {
  const { data: goals, isPending, refetch } = useGoals(today);
  const save = useSaveGoals();
  if (goals) {
    // A chave recria o formulário quando as metas em vigor mudam (outra versão ou outro aparelho).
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

/** `/perfil` (carregado sob demanda): resumo, dados, metas, peso, tema, senha, sair e sobre. */
export function Component() {
  const today = todayLocal();
  const { data: me } = useMe();
  const { data: goals } = useGoals(today);

  return (
    <>
      <ScreenHeader
        icon={UserCog}
        title="Perfil & metas"
        subtitle="Configure suas metas nutricionais"
      />
      <div className="mx-auto flex max-w-2xl flex-col gap-4">
      {me ? (
        <>
          <ProfileSection title="Resumo">
            <ProfileSummary me={me} kcalGoal={goals?.kcal} />
          </ProfileSection>

          <Link
            to="/perfil/refeicoes"
            className="flex min-h-11 items-center justify-between rounded-xl bg-surface px-4 py-3 font-semibold text-text ring-1 ring-foreground/10 outline-none hover:bg-surface-nested/60 focus-visible:ring-3 focus-visible:ring-ring"
          >
            Minhas refeições
            <ChevronRight aria-hidden="true" className="size-5 text-text-muted" />
          </Link>

          <ProfileSection title="Metas">
            <GoalsSection today={today} latestWeightKg={me.latestWeight?.weightKg ?? null} />
          </ProfileSection>

          <ProfileSection title="Peso">
            <WeightForm />
          </ProfileSection>

          <ProfileSection title="Dados pessoais">
            <ProfileForm key={me.id} me={me} />
          </ProfileSection>

          <ProfileSection title="Tema">
            <ThemeField />
          </ProfileSection>

          <ProfileSection title="Trocar senha">
            <ChangePasswordForm />
          </ProfileSection>
        </>
      ) : (
        <p role="status" className="text-text-muted">
          Carregando o perfil…
        </p>
      )}

      <LogoutButton />

      <ProfileSection title="Sobre">
        <AboutCard />
      </ProfileSection>
    </div>
    </>
  );
}
