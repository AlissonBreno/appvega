import { ProfileOverlay } from './profile-overlay';
import { ChangePasswordForm } from './change-password-form';

/** No celular o painel cobre a barra de abas, como o fluxo da refeição. */
export const handle = { coversShell: true };

/** `/perfil/senha`: troca de senha num painel sobre o Perfil. */
export const Component = () => (
  <ProfileOverlay title="Trocar senha">
    <ChangePasswordForm />
  </ProfileOverlay>
);
