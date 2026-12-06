import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { scalePer100, type Day, type FoodDetail } from '@vega/domain';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { formatGrams, formatKcalNumber } from '~/lib/format';
import { arrozDetail, DATE, day, FOOD_ID, MEAL_ID } from '~/test/fixtures';
import { renderWithSession } from '~/test/render-with-session';
import { server } from '~/test/server';

const per100 = { kcal: 128, carbG: 28.1, proteinG: 2.5, fatG: 0.2 };
const PATH = `/refeicao/${MEAL_ID}/alimento/${FOOD_ID}?d=${DATE}`;

function serve(food: FoodDetail = arrozDetail) {
  server.use(
    http.get('*/api/v1/days/marks', () => HttpResponse.json([])),
    http.get('*/api/v1/days/:date', ({ params }) =>
      HttpResponse.json({ ...day, date: String(params.date) } satisfies Day),
    ),
    http.get('*/api/v1/foods/:id', () => HttpResponse.json(food)),
  );
}

const gramsInput = () => screen.getByLabelText('Quantidade em gramas') as HTMLInputElement;
const addButton = () => screen.getByRole('button', { name: 'ADICIONAR' }) as HTMLButtonElement;

describe('Porção (adicionar)', () => {
  it('"150,5" mostra os macros de scalePer100(per100, 150.5)', async () => {
    serve();
    renderWithSession(PATH);
    await screen.findByRole('heading', { level: 2, name: 'Adicionando em' });
    expect(await screen.findByRole('heading', { level: 3, name: /Arroz branco cozido/ })).toBeTruthy();

    fireEvent.change(gramsInput(), { target: { value: '150,5' } });
    const expected = scalePer100(per100, 150.5);
    const macros = screen.getByRole('region', { name: 'Na porção' });
    expect(within(macros).getByText(formatKcalNumber(expected.kcal))).toBeTruthy();
    expect(within(macros).getByText(formatGrams(expected.carbG))).toBeTruthy();
    expect(within(macros).getByText(formatGrams(expected.proteinG))).toBeTruthy();
    expect(within(macros).getByText(formatGrams(expected.fatG))).toBeTruthy();
    expect(addButton().disabled).toBe(false);
  });

  it('"0" e "6000" desabilitam "ADICIONAR" e mostram a faixa permitida', async () => {
    serve();
    renderWithSession(PATH);
    await screen.findByRole('heading', { level: 3, name: /Arroz branco cozido/ });

    for (const value of ['0', '6000']) {
      fireEvent.change(gramsInput(), { target: { value } });
      expect(addButton().disabled).toBe(true);
      expect(screen.getByText('Informe entre 1 g e 5.000 g')).toBeTruthy();
      expect(gramsInput().getAttribute('aria-invalid')).toBe('true');
    }
    fireEvent.change(gramsInput(), { target: { value: '5000' } });
    expect(addButton().disabled).toBe(false);
    expect(screen.queryByText('Informe entre 1 g e 5.000 g')).toBeNull();
  });

  it('+10 a partir de 100 vai para 110', async () => {
    serve();
    renderWithSession(PATH);
    await screen.findByRole('heading', { level: 3, name: /Arroz branco cozido/ });

    expect(gramsInput().value).toBe('100');
    fireEvent.click(screen.getByRole('button', { name: 'Mais 10 g' }));
    expect(gramsInput().value).toBe('110');
    fireEvent.click(screen.getByRole('button', { name: 'Menos 10 g' }));
    fireEvent.click(screen.getByRole('button', { name: 'Menos 10 g' }));
    expect(gramsInput().value).toBe('90');
    fireEvent.click(screen.getByRole('button', { name: '250 g' }));
    expect(gramsInput().value).toBe('250');
  });

  it('um alimento da TACO mostra "Fonte: TACO (NEPA/UNICAMP)" e "Tabela Nutricional" recolhida com os 6 itens do padrão', async () => {
    serve({
      ...arrozDetail,
      fiberG: 2.7,
      nutrients: {
        moisture: 70.1,
        ash: 0.5,
        calcium: 5,
        magnesium: 59,
        iron: 0.3,
        sodium: 1,
      },
    });
    renderWithSession(PATH);
    expect(await screen.findByText('Fonte: TACO (NEPA/UNICAMP)')).toBeTruthy();
    expect(screen.queryByRole('table', { name: 'Tabela Nutricional' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Tabela Nutricional' }));
    const table = await screen.findByRole('table', { name: 'Tabela Nutricional' });
    const headers = within(table)
      .getAllByRole('rowheader')
      .map((cell) => cell.textContent);
    expect(headers).toEqual([
      'Umidade',
      'Colesterol',
      'Fibra alimentar',
      'Cinzas',
      'Cálcio',
      'Magnésio',
    ]);
    expect(within(table).getByText('70,1 %')).toBeTruthy();
    expect(within(table).getByText('NA mg')).toBeTruthy();
    expect(within(table).getByText('2,7 g')).toBeTruthy();
    expect(within(table).getByText('0,5 g')).toBeTruthy();
    expect(within(table).getByText('5 mg')).toBeTruthy();
    expect(within(table).getByText('59 mg')).toBeTruthy();

    // Alterar gramas escala os nutrientes, mas Umidade (%) permanece constante.
    fireEvent.change(gramsInput(), { target: { value: '200' } });
    expect(within(table).getByText('70,1 %')).toBeTruthy();
    expect(within(table).getByText('5,4 g')).toBeTruthy();
    expect(within(table).getByText('118 mg')).toBeTruthy();
  });

  it('alimento próprio sem crédito da TACO e com aviso de plausibilidade', async () => {
    serve({
      ...arrozDetail,
      isOwn: true,
      source: 'user',
      kcal: 139,
      carbG: 68,
      proteinG: 8,
      fatG: 19,
    });
    renderWithSession(PATH);
    await screen.findByRole('heading', { level: 3, name: /Arroz branco cozido/ });
    expect(screen.queryByText('Fonte: TACO (NEPA/UNICAMP)')).toBeNull();
    expect(screen.getByText(/calorias não batem com os macronutrientes/)).toBeTruthy();
  });

  it('"ADICIONAR" põe no lote e navega direto para a tela do lote', async () => {
    serve();
    const { router } = renderWithSession(PATH);
    await screen.findByRole('heading', { level: 3, name: /Arroz branco cozido/ });

    fireEvent.change(gramsInput(), { target: { value: '150,5' } });
    fireEvent.click(addButton());

    await waitFor(() => expect(router.state.location.pathname).toBe(`/refeicao/${MEAL_ID}/lote`));
    expect(router.state.location.search).toBe(`?d=${DATE}`);
    const saved = JSON.parse(localStorage.getItem(`vega:batch:${DATE}:${MEAL_ID}`)!);
    expect(saved.items).toMatchObject([
      { foodId: FOOD_ID, grams: 150.5, per100, source: 'taco', name: 'Arroz branco cozido' },
    ]);
    expect(await screen.findByRole('heading', { level: 2, name: 'Confirmar lote' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Lote:/ })).toBeNull();
  });
});
