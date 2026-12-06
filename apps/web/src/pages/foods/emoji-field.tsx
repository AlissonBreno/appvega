import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import type { EmojiSuggestion } from '@vega/domain';
import { useEffect, useRef } from 'react';
import type { UseFormRegisterReturn } from 'react-hook-form';
import { useEmojiSuggestion } from '~/api/foods';
import { Button } from '~/components/ui/shadcn/button';
import { Input } from '~/components/ui/shadcn/input';
import { Label } from '~/components/ui/shadcn/label';
import { queryKeys } from '~/query/keys';

const graphemes = new Intl.Segmenter('pt-BR', { granularity: 'grapheme' });
const PICTOGRAPHIC = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;

/** Um único emoji (um só grafema, pictográfico): "🍌" sim; "🍌🍎", "a" e ":)" não. */
export function isSingleEmoji(text: string): boolean {
  const value = text.trim();
  return [...graphemes.segment(value)].length === 1 && PICTOGRAPHIC.test(value);
}

type SuggestOptions = {
  /** Nome digitado no formulário. */
  name: string;
  /** O usuário ainda não escolheu um emoji (só então a sugestão entra sozinha). */
  canApply: () => boolean;
  apply: (emoji: string) => void;
  /** Aplica assim que a sugestão chegar, sem esperar o nome perder o foco (nome já preenchido). */
  applyInitially?: boolean;
};

/**
 * Sugestão de emoji para o nome (UC20): `suggested` mostra a sugestão do nome atual; quando o
 * campo do nome perde o foco, ela é aplicada se o usuário ainda não escolheu um emoji. Se a
 * resposta ainda não chegou (há a espera de 250 ms), aplica quando chegar.
 */
export function useEmojiSuggestionOnBlur({ name, canApply, apply, applyInitially = false }: SuggestOptions) {
  const client = useQueryClient();
  const { data } = useEmojiSuggestion(name);
  // Observa a chave exata do nome atual (sem buscar): a resposta com espera, quando chega para
  // este nome, re-renderiza com ela. Nunca a sugestão de um nome anterior.
  const { data: exact } = useQuery<EmojiSuggestion>({
    queryKey: queryKeys.emoji(name.trim()),
    queryFn: skipToken,
  });
  const pending = useRef(applyInitially);

  const suggestionFor = (value: string) =>
    client.getQueryData<EmojiSuggestion>(queryKeys.emoji(value.trim()))?.emoji;

  // A sugestão do nome chegou depois de ele perder o foco.
  useEffect(() => {
    if (!pending.current) return;
    const emoji = client.getQueryData<EmojiSuggestion>(queryKeys.emoji(name.trim()))?.emoji;
    if (!emoji) return;
    pending.current = false;
    if (canApply()) apply(emoji);
  }, [client, data, name, canApply, apply]);

  const onNameFocus = () => {
    pending.current = false;
  };

  const onNameBlur = () => {
    if (!canApply()) return;
    const emoji = suggestionFor(name);
    if (emoji) apply(emoji);
    else pending.current = true;
  };

  return { suggested: exact?.emoji, onNameFocus, onNameBlur };
}

type FieldProps = {
  id: string;
  registration: UseFormRegisterReturn<'emoji'>;
  error?: string;
  errorId: string;
  /** Emoji usado se o campo ficar vazio (sugestão do nome ou o padrão 🍽️). */
  placeholder: string;
  /** Sugestão para o nome atual, oferecida num botão quando difere do campo. */
  suggested?: string;
  current: string;
  onUseSuggestion: (emoji: string) => void;
};

/** Campo de um emoji, digitado pelo teclado do sistema, com a sugestão ao lado. */
export function EmojiField({
  id,
  registration,
  error,
  errorId,
  placeholder,
  suggested,
  current,
  onUseSuggestion,
}: FieldProps) {
  const hintId = `${id}-hint`;
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>Emoji</Label>
      <div className="flex items-center gap-2">
        <Input
          id={id}
          type="text"
          autoComplete="off"
          spellCheck={false}
          placeholder={placeholder}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${errorId} ${hintId}` : hintId}
          className="w-20 text-center text-2xl"
          {...registration}
        />
        {suggested && suggested !== current.trim() ? (
          <Button type="button" variant="outline" onClick={() => onUseSuggestion(suggested)}>
            Usar <span aria-hidden="true">{suggested}</span>
            <span className="sr-only">o emoji sugerido {suggested}</span>
          </Button>
        ) : null}
      </div>
      <p id={hintId} className="text-sm text-text-muted">
        Um emoji. Em branco, usamos {placeholder}.
      </p>
      {error ? (
        <p id={errorId} className="text-sm text-danger-text">
          {error}
        </p>
      ) : null}
    </div>
  );
}
