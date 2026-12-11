import { lookupQuotaCaption } from '@vega/domain';
import { useNutrientLookupQuota } from '~/api/foods';
import { Button } from '~/components/ui/shadcn/button';
import { ProfileOverlay } from './profile-overlay';

/** No celular o painel cobre a barra de abas, como o fluxo da refeição. */
export const handle = { coversShell: true };

const Abilities = () => {
  const quota = useNutrientLookupQuota();
  if (quota.data) {
    return (
      <div className="flex min-h-11 flex-col justify-center">
        <span className="text-base font-medium text-text">Preencher nutrientes</span>
        <span className="text-xs font-medium text-text-muted">
          {lookupQuotaCaption(quota.data, new Date())}
        </span>
      </div>
    );
  }
  if (quota.isPending) {
    return (
      <p role="status" className="text-text-muted">
        Carregando as habilidades…
      </p>
    );
  }
  return (
    <div role="alert" className="flex flex-col items-start gap-2">
      <p className="text-danger-text">Não foi possível carregar as habilidades.</p>
      <Button type="button" variant="outline" onClick={() => void quota.refetch()}>
        Tentar de novo
      </Button>
    </div>
  );
};

/** `/perfil/habilidades`: pesquisas de nutrientes usadas no dia. */
export const Component = () => (
  <ProfileOverlay title="Habilidades">
    <Abilities />
  </ProfileOverlay>
);
