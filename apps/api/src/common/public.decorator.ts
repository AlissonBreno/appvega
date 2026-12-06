import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'vega:isPublic';

/** Libera a rota (ou o controller inteiro) da guarda JWT global. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
