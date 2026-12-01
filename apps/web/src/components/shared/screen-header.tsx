import type { LucideIcon } from 'lucide-react';

type ScreenHeaderProps = {
  icon: LucideIcon;
  title: string;
  subtitle: string;
};

/** Faixa das abas: ícone da marca, título e subtítulo, como no protótipo. */
export const ScreenHeader = ({ icon: Icon, title, subtitle }: ScreenHeaderProps) => (
  <header className="bg-surface -mx-4 -mt-4 mb-4 px-4 py-4">
    <div className="mx-auto grid max-w-2xl grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2">
      <Icon aria-hidden="true" className="text-primary size-8" />
      <h1 className="text-text text-xl leading-6 font-bold">{title}</h1>
      <p className="text-text-muted col-span-2 text-sm leading-[21px]">{subtitle}</p>
    </div>
  </header>
);
