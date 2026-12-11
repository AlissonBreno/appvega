import { createBrowserRouter, type RouteObject } from 'react-router';
import { RequireAuth } from '~/auth/require-auth';
import { RootLayout } from '~/components/layout/root-layout';
import { ShellLayout } from '~/components/layout/shell-layout';

/** Cada módulo exporta `Component`; as tasks 18 a 24 trocam o conteúdo, não este arquivo. */
export const routes: RouteObject[] = [
  {
    Component: RootLayout,
    children: [
      { path: 'login', lazy: () => import('./pages/login/login-page') },
      {
        // Telas autenticadas: sem sessão, o RequireAuth leva ao login.
        Component: RequireAuth,
        children: [
          {
            Component: ShellLayout,
            children: [
              {
                path: '/',
                lazy: () => import('./pages/home/home-page'),
                // Filha do Início: no desktop o fluxo abre como diálogo sobre a Home.
                children: [
                  {
                    path: 'refeicao/:mealId',
                    lazy: () => import('./pages/meal-flow/meal-flow-layout'),
                    children: [
                      { path: 'buscar', lazy: () => import('./pages/meal-flow/search-page') },
                      { path: 'alimento/:foodId', lazy: () => import('./pages/meal-flow/portion-page') },
                      { path: 'lote', lazy: () => import('./pages/meal-flow/batch-page') },
                      { path: 'novo-alimento', lazy: () => import('./pages/foods/food-form-page') },
                      {
                        path: 'editar-alimento/:foodId',
                        lazy: () => import('./pages/foods/food-form-page'),
                      },
                    ],
                  },
                  { path: 'registro/:entryId', lazy: () => import('./pages/entry/edit-entry-page') },
                ],
              },
              {
                path: 'perfil',
                lazy: () => import('./pages/profile/profile-page'),
                // Filhas do Perfil: no desktop abrem como diálogo; no celular, em tela cheia.
                children: [
                  { path: 'refeicoes', lazy: () => import('./pages/profile/meals/my-meals-page') },
                  { path: 'dados', lazy: () => import('./pages/profile/personal-data-page') },
                  { path: 'habilidades', lazy: () => import('./pages/profile/abilities-page') },
                  { path: 'senha', lazy: () => import('./pages/profile/password-page') },
                ],
              },
            ],
          },
          { path: 'alimentos/novo', lazy: () => import('./pages/foods/food-form-page') },
          { path: 'alimentos/:id', lazy: () => import('./pages/foods/food-form-page') },
        ],
      },
    ],
  },
];

export const createAppRouter = () => createBrowserRouter(routes);
