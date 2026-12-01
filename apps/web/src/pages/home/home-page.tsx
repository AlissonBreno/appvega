import { Outlet } from 'react-router';

// A task 19 substitui o conteúdo, mas deve manter o <Outlet />: o fluxo de refeição
// (/refeicao/:mealId/...) é rota filha do Início, que fica visível atrás do diálogo no desktop.
export function Component() {
  return (
    <>
      <h1 className="text-2xl font-bold">Início</h1>
      <Outlet />
    </>
  );
}
