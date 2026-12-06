import { createRouter } from '../../router';
import {
  archiveClient,
  createClient,
  deleteClient,
  getClient,
  getClientOwnerNotes,
  listClients,
  promoteLead,
  restoreClient,
  saveClientOwnerNotes,
  updateClient,
} from './handlers';
import { getClientOverview } from './overview';
import {
  archiveClientRoute,
  createClientRoute,
  deleteClientRoute,
  getClientOverviewRoute,
  getClientOwnerNotesRoute,
  getClientRoute,
  listClientsRoute,
  promoteLeadRoute,
  restoreClientRoute,
  saveClientOwnerNotesRoute,
  updateClientRoute,
} from './routes';

export const clientsRouter = createRouter()
  .openapi(listClientsRoute, listClients)
  .openapi(createClientRoute, createClient)
  .openapi(getClientRoute, getClient)
  .openapi(getClientOverviewRoute, getClientOverview)
  .openapi(updateClientRoute, updateClient)
  .openapi(deleteClientRoute, deleteClient)
  .openapi(archiveClientRoute, archiveClient)
  .openapi(restoreClientRoute, restoreClient)
  .openapi(promoteLeadRoute, promoteLead)
  .openapi(getClientOwnerNotesRoute, getClientOwnerNotes)
  .openapi(saveClientOwnerNotesRoute, saveClientOwnerNotes);
