import type { Me } from '@vega/domain';
import { ChevronRight, Utensils } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router';
import { ChangePasswordForm } from './change-password-form';
import { ProfileSection } from './profile-fields';
import { ProfileForm } from './profile-form';
import { ThemeField } from './theme-field';
import { WeightForm } from './weight-form';

type ToolsCardProps = {
  me: Me;
};

/** Ferramentas: o interruptor de tema do protótipo e, abaixo, o que o protótipo não tinha. */
export const ToolsCard = ({ me }: ToolsCardProps) => {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-4 rounded-2xl bg-surface p-6 ring-1 ring-foreground/10"
    >
      <h2 id={headingId} className="text-2xl leading-[21px] font-bold text-text">
        <span aria-hidden="true">⚙️ </span>
        Ferramentas
      </h2>
      <ThemeField />
      <div className="flex flex-col gap-4 border-t border-border pt-4">
        <Link
          to="/perfil/refeicoes"
          className="flex min-h-11 items-center gap-3 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-border text-text">
            <Utensils aria-hidden="true" className="size-[18px]" />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-base font-medium text-text">Minhas refeições</span>
            <span className="text-xs font-medium text-text-muted">Nomes, emoji e ordem</span>
          </span>
          <ChevronRight aria-hidden="true" className="size-5 text-text-muted" />
        </Link>
        <ProfileSection bare title="Peso">
          <WeightForm />
        </ProfileSection>
        <ProfileSection bare title="Dados pessoais">
          <p className="text-sm text-text-muted">{me.email}</p>
          <ProfileForm key={me.id} me={me} />
        </ProfileSection>
        <ProfileSection bare title="Trocar senha">
          <ChangePasswordForm />
        </ProfileSection>
      </div>
    </section>
  );
};
