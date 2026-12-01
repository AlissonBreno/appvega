import baseConfig from '@vega/config/eslint';
import tseslint from 'typescript-eslint';

// e2e/ não é pacote do workspace: o `pnpm lint` da raiz roda o ESLint aqui com esta config.
export default tseslint.config(...baseConfig, ...tseslint.configs.recommended);
