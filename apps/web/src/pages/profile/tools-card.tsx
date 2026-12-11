import { ChevronRight, KeyRound, Sparkles, UserRound, Utensils, type LucideIcon } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router';
import { ThemeField } from './theme-field';

const ToolLink = ({
  to,
  icon: Icon,
  title,
  caption,
}: {
  to: string;
  icon: LucideIcon;
  title: string;
  caption: string;
}) => (
  <Link
    to={to}
    className="flex min-h-11 items-center gap-3 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring"
  >
    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-border text-text">
      <Icon aria-hidden="true" className="size-[18px]" />
    </span>
    <span className="flex min-w-0 flex-1 flex-col">
      <span className="text-base font-medium text-text">{title}</span>
      <span className="text-xs font-medium text-text-muted">{caption}</span>
    </span>
    <ChevronRight aria-hidden="true" className="size-5 text-text-muted" />
  </Link>
);

/** Ferramentas: o interruptor de tema e os painéis que abrem sobre o Perfil. */
export const ToolsCard = () => {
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
        <ToolLink
          to="/perfil/refeicoes"
          icon={Utensils}
          title="Minhas refeições"
          caption="Nomes, emoji e ordem"
        />
        <ToolLink
          to="/perfil/dados"
          icon={UserRound}
          title="Dados pessoais"
          caption="Nome, peso e medidas"
        />
        <ToolLink
          to="/perfil/habilidades"
          icon={Sparkles}
          title="Habilidades"
          caption="Pesquisas e usos"
        />
      </div>
      <div className="border-t border-border pt-4">
        <ToolLink
          to="/perfil/senha"
          icon={KeyRound}
          title="Trocar senha"
          caption="Senha atual e nova"
        />
      </div>
    </section>
  );
};
