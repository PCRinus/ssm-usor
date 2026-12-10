import { createRouter } from '../../router';
import { search } from './handlers';
import { searchRoute } from './routes';

export const searchRouter = createRouter().openapi(searchRoute, search);
