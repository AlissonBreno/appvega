import { daysBetween, todayLocal, type Me } from '@vega/domain';

type ProfileSummaryProps = {
  me: Me;
  /** Meta de kcal em vigor hoje; `undefined` enquanto carrega. */
  kcalGoal: number | undefined;
};

const ageYears = (birthDate: string, today: string): number => {
  const [year = 0, month = 1, day = 1] = birthDate.split('-').map(Number);
  const [todayYear = 0, todayMonth = 1, todayDay = 1] = today.split('-').map(Number);
  let age = todayYear - year;
  if (todayMonth < month || (todayMonth === month && todayDay < day)) age -= 1;
  return age;
};

const weightStat = (kg: number): string => {
  const rounded = Math.round(kg * 10) / 10;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return `${text}kg`;
};

const firstLetter = (word: string): string => word.charAt(0).toLocaleUpperCase('pt-BR');

/** Iniciais do avatar: primeira letra do primeiro nome e do último. "Alisson Goulart" → "AG". */
export const nameInitials = (name: string): string => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0];
  if (!first) return '';
  const last = parts[parts.length - 1];
  if (!last || parts.length === 1) return firstLetter(first);
  return `${firstLetter(first)}${firstLetter(last)}`;
};

/** “Rastreando há N dias”, pelo dia local da criação da conta. */
export const trackingCaption = (createdAt: string, now: Date = new Date()): string => {
  const created = new Date(createdAt);
  if (Number.isNaN(created.getTime())) return 'Rastreando 🔥';
  const days = daysBetween(todayLocal(created), todayLocal(now));
  if (days <= 0) return 'Rastreando desde hoje 🔥';
  if (days === 1) return 'Rastreando há 1 dia 🔥';
  return `Rastreando há ${days} dias 🔥`;
};

/** Identidade do Perfil: avatar, nome, tempo de uso e os três números (kcal, idade, peso). */
export function ProfileSummary({ me, kcalGoal }: ProfileSummaryProps) {
  const today = todayLocal();
  const age = me.birthDate === null ? null : ageYears(me.birthDate, today);
  const stats = [
    {
      value: kcalGoal === undefined ? '—' : String(kcalGoal),
      label: 'meta kcal',
      tone: 'text-secondary',
    },
    {
      value: age === null || age < 0 ? '—' : String(age),
      label: 'idade',
      tone: 'text-text',
    },
    {
      value: me.latestWeight ? weightStat(me.latestWeight.weightKg) : '—',
      label: 'kilos',
      tone: 'text-primary',
    },
  ];

  return (
    <div className="flex flex-col gap-4 rounded-2xl bg-surface p-6 ring-1 ring-foreground/10">
      <div className="flex flex-col items-center gap-4 py-4">
        <div className="rounded-full shadow-[0_0_12px_color-mix(in_srgb,var(--secondary)_25%,transparent)]">
          <div
            aria-hidden="true"
            className="flex size-20 items-center justify-center rounded-full bg-gradient-to-br from-secondary to-primary text-3xl leading-none font-bold tracking-wide text-text"
          >
            {nameInitials(me.name)}
          </div>
        </div>
        <div className="flex flex-col items-center gap-1">
          <h2 className="text-center text-2xl leading-[29px] font-bold text-text">{me.name}</h2>
          <p className="text-center text-sm leading-[21px] text-text-muted">{trackingCaption(me.createdAt)}</p>
        </div>
      </div>
      <div className="flex gap-2">
        {stats.map((stat) => (
          <div key={stat.label} className="flex flex-1 flex-col items-center gap-1 px-2 py-3">
            <p className={`text-lg leading-[21px] font-medium tabular-nums ${stat.tone}`}>{stat.value}</p>
            <p className="text-center text-sm leading-[17px] text-text-muted">{stat.label}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
