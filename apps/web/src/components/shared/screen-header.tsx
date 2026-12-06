import type { ReactNode } from 'react';
import { cn } from '~/lib/utils';

/** Mesmos traços do `Icon` do protótipo (`deprecated/web`). */
const GLYPHS = {
  'heart-rate': <path d="M3 12h3l2-5 3 10 2-5h5" />,
  'user-cog': (
    <>
      <circle cx="12" cy="8" r="3" />
      <path d="M5 19c1.5-3 3.8-4.5 7-4.5S17.5 16 19 19" />
    </>
  ),
} as const;

export type HeaderIcon = keyof typeof GLYPHS;

type ScreenHeaderProps = {
  icon: HeaderIcon;
  title: string;
  subtitle: ReactNode;
  /** `wide` alinha o conteúdo ao corpo largo (`lg:px-[150px]`, como a Home); `narrow` segue `max-w-2xl`. */
  align?: 'narrow' | 'wide';
};

const Glyph = ({ name }: { name: HeaderIcon }) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    className="text-primary size-8 shrink-0"
  >
    {GLYPHS[name] as ReactNode}
  </svg>
);

/** Faixa das abas: ícone da marca, título e subtítulo, como no protótipo. */
export const ScreenHeader = ({ icon, title, subtitle, align = 'narrow' }: ScreenHeaderProps) => (
  <header
    className={cn(
      'bg-surface -mx-4 -mt-4 mb-4 px-4 py-4',
      align === 'wide' && 'lg:px-[150px]',
    )}
  >
    <div
      className={cn(
        'grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2',
        align === 'narrow' && 'mx-auto max-w-2xl',
      )}
    >
      <Glyph name={icon} />
      <h1 className="text-text text-xl leading-6 font-bold">{title}</h1>
      {typeof subtitle === 'string' ? (
        <p className="text-text-muted col-span-2 text-sm leading-[21px]">{subtitle}</p>
      ) : (
        <div className="col-span-2">{subtitle}</div>
      )}
    </div>
  </header>
);
