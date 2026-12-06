import { useId } from 'react';
import { useMe } from '~/api/me';
import { ProfileOverlay } from './profile-overlay';
import { ProfileForm } from './profile-form';
import { WeightForm } from './weight-form';

/** No celular o painel cobre a barra de abas, como o fluxo da refeição. */
export const handle = { coversShell: true };

/** `/perfil/dados`: nome, medidas e peso num único painel sobre o Perfil. */
export const Component = () => {
  const { data: me } = useMe();
  const weightTitleId = useId();

  return (
    <ProfileOverlay title="Dados pessoais" subtitle={me?.email}>
      {me ? (
        <div className="flex flex-col gap-6">
          <ProfileForm key={me.id} me={me} />
          <section aria-labelledby={weightTitleId} className="flex flex-col gap-3 border-t border-border pt-6">
            <h2 id={weightTitleId} className="text-base font-semibold text-text">
              Peso
            </h2>
            <WeightForm />
          </section>
        </div>
      ) : (
        <p role="status" className="text-text-muted">
          Carregando o perfil…
        </p>
      )}
    </ProfileOverlay>
  );
};
