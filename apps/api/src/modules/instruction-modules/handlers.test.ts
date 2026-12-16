import {
  apiErrorResponseSchema,
  type InstructionBody,
  instructionModuleChoicesResponseSchema,
  instructionModuleListResponseSchema,
  instructionModuleResponseSchema,
  instructionModuleVersionResponseSchema,
  positionInstructionsResponseSchema,
  saveInstructionBodyResponseSchema,
  textHash,
} from '@ssm-usor/contracts';
import { documentText } from '@ssm-usor/document-engine';
import { describe, expect, it } from 'vitest';

import { apiRequest, testAccessToken } from '../../test/request';
import {
  callsTo,
  mockUpstream as mockSignedInUpstream,
  stubFetch,
  testEnv,
  testOrganizationId as organizationId,
  testUser as user,
  type UpstreamCall,
} from '../../test/upstream';

const env = testEnv({ CORS_ORIGINS: 'http://localhost:5173, https://app.ssmusor.ro' });

const clientId = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const welderId = '5d0f1a9e-2a6b-4c3d-8e7f-1a2b3c4d5e6f';
const fitterId = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const laddersId = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const officesId = '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e';
const weldingId = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f';
const hotWorkId = '6f7a8b9c-0d1e-4f2a-8b3c-4d5e6f7a8b9c';

const laddersBody: InstructionBody = {
  blocks: [
    { kind: 'heading', text: 'Înainte de începerea lucrului' },
    {
      kind: 'article',
      paragraphs: ['Înainte de urcare, lucrătorul verifică:', 'a) treptele;', 'b) tălpile.'],
    },
    { kind: 'article', paragraphs: ['Scara se sprijină pe o suprafață plană și stabilă.'] },
  ],
};
const laddersHash = await textHash(laddersBody);

const version = {
  id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
  number: 2,
  text_hash: laddersHash,
  article_count: 2,
  created_at: '2026-09-26T10:00:00+00:00',
};

const ladders = {
  id: laddersId,
  title: 'Scări metalice',
  module_group: 'work_equipment',
  domain: 'ssm',
  archived_at: null as string | null,
  created_at: '2026-09-26T09:00:00+00:00',
  updated_at: '2026-09-26T10:00:00+00:00',
  instruction_module_versions: [version],
};
const offices = {
  ...ladders,
  id: officesId,
  title: 'Birouri',
  module_group: 'work_activity',
  instruction_module_versions: [{ ...version, number: 1 }],
};
const welding = { ...ladders, id: weldingId, title: 'Sudură oxiacetilenică' };
const hotWork = {
  ...ladders,
  id: hotWorkId,
  title: 'Lucrul cu foc deschis',
  module_group: 'hazardous_work',
  domain: 'su',
};
const library = [ladders, offices, welding, hotWork];

function listRow(module: typeof ladders, appliedCount = 0, clientCount = appliedCount) {
  const {
    instruction_module_versions: [current],
    ...fields
  } = module;
  return {
    ...fields,
    version_id: current!.id,
    version_number: current!.number,
    version_text_hash: current!.text_hash,
    version_article_count: current!.article_count,
    version_created_at: current!.created_at,
    applied_count: appliedCount,
    position_count: appliedCount,
    client_count: clientCount,
  };
}

const organization = {
  legal_name: 'PREVENT CONSULT S.R.L.',
  legal_representative_name: 'Andrei MUNTEANU',
  legal_representative_role: 'Administrator',
  fire_safety_technician_name: 'Mihai STANCU',
};

const applied = (module: typeof ladders) => ({
  module_id: module.id,
  instruction_modules: {
    title: module.title,
    module_group: module.module_group,
    archived_at: module.archived_at,
  },
});

type Handler = (init: RequestInit | undefined, url: URL) => Response | undefined;

const isGet = (init: RequestInit | undefined) => (init?.method ?? 'GET') === 'GET';

function mockUpstream(
  handlers: {
    organizations?: Handler;
    modules?: Handler;
    list?: Handler;
    versions?: Handler;
    positions?: Handler;
    applied?: Handler;
    create?: Handler;
  } = {}
) {
  const custom = (handler: Handler | undefined, { method, url }: UpstreamCall) =>
    handler?.({ method }, url);
  mockSignedInUpstream({
    '/rest/v1/organizations': (call) =>
      custom(handlers.organizations, call) ?? Response.json(organization),
    '/rest/v1/rpc/create_instruction_module': (call) =>
      custom(handlers.create, call) ?? Response.json(weldingId),
    '/rest/v1/instruction_modules': (call) => {
      const answer = custom(handlers.modules, call);
      if (answer) return answer;
      if (call.method === 'POST') return Response.json({ id: weldingId }, { status: 201 });
      if (call.method === 'PATCH') return Response.json([{ id: laddersId }]);
      const wanted = call.url.searchParams.get('id')!.slice(4, -1).split(',');
      return Response.json(library.filter((module) => wanted.includes(module.id)));
    },
    '/rest/v1/instruction_module_list': (call) => {
      const answer = custom(handlers.list, call);
      if (answer) return answer;
      if (call.method === 'HEAD') {
        return new Response(null, { headers: { 'Content-Range': '*/64' } });
      }
      if (call.url.searchParams.get('id')) return Response.json([listRow(ladders, 2)]);
      return Response.json([listRow(offices), listRow(ladders, 2)], {
        headers: { 'Content-Range': '0-1/2' },
      });
    },
    '/rest/v1/instruction_module_versions': (call) => {
      const answer = custom(handlers.versions, call);
      if (answer) return answer;
      if (call.method === 'POST') return new Response(null, { status: 201 });
      if (call.url.searchParams.get('select')?.includes('body')) {
        return Response.json([{ ...version, body: laddersBody }]);
      }
      return Response.json([{ number: 2, text_hash: laddersHash }]);
    },
    '/rest/v1/job_position_instructions': (call) => {
      const answer = custom(handlers.applied, call);
      if (answer) return answer;
      if (call.method === 'POST') return new Response(null, { status: 201 });
      if (call.method === 'DELETE') return new Response(null, { status: 204 });
      return Response.json([applied(ladders)]);
    },
    '/rest/v1/job_positions': (call) =>
      custom(handlers.positions, call) ??
      Response.json([{ id: welderId, needs_protective_equipment: true }]),
  });
}

const request = (path: string, method = 'GET', body?: unknown) =>
  apiRequest(path, { method, body }, env);

const docxType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const officeBody: InstructionBody = {
  blocks: [
    { kind: 'heading', text: 'Domeniul de aplicare' },
    { kind: 'article', paragraphs: ['Instrucțiunea se aplică personalului din birouri.'] },
  ],
};

stubFetch();

const listQuery = (index = 0) =>
  callsTo('/rest/v1/instruction_module_list', 'GET')[index]!.url.searchParams;

describe('GET /instruction-modules', () => {
  it('lists a page of the library by title with the current version and where each is used', async () => {
    mockUpstream({
      list: () =>
        Response.json([listRow(offices), { ...listRow(ladders, 3, 2), position_count: 2 }], {
          headers: { 'Content-Range': '0-1/2' },
        }),
    });
    const response = await request('/instruction-modules');
    expect(response.status).toBe(200);
    const listed = instructionModuleListResponseSchema.parse(await response.json());
    expect(
      listed.items.map((item) => [
        item.title,
        item.group,
        item.version.number,
        item.version.articleCount,
        item.appliedCount,
        item.positionCount,
        item.clientCount,
      ])
    ).toEqual([
      ['Birouri', 'work_activity', 1, 2, 0, 0, 0],
      ['Scări metalice', 'work_equipment', 2, 2, 3, 2, 2],
    ]);
    expect(listed).toMatchObject({ page: 1, pageSize: 25, total: 2, unfilteredTotal: 2 });
    const query = listQuery();
    expect(query.get('archived_at')).toBe('is.null');
    expect(query.get('domain')).toBeNull();
    expect(query.get('search_text')).toBeNull();
    expect(query.get('order')).toBe('title.asc,id.asc');
    expect(query.get('offset')).toBe('0');
    expect(query.get('limit')).toBe('25');
    expect(callsTo('/rest/v1/instruction_module_list', 'HEAD')).toHaveLength(0);
  });

  it('lists only the archived ones when asked', async () => {
    mockUpstream();
    await request('/instruction-modules?status=archived');
    expect(listQuery().get('archived_at')).toBe('not.is.null');
  });

  it('lists the modules of one domain when asked', async () => {
    mockUpstream();
    await request('/instruction-modules?domain=su');
    expect(listQuery().get('domain')).toBe('eq.su');
    expect((await request('/instruction-modules?domain=other')).status).toBe(400);
  });

  it('searches the titles without diacritics, every term, within the tab', async () => {
    mockUpstream();
    const response = await request(
      `/instruction-modules?domain=ssm&q=${encodeURIComponent('Lucrul  la ÎNĂLȚIME!')}`
    );
    expect(response.status).toBe(200);
    expect(listQuery().getAll('search_text')).toEqual([
      'ilike.*lucrul*',
      'ilike.*la*',
      'ilike.*inaltime*',
    ]);
    expect(listQuery().get('domain')).toBe('eq.ssm');
  });

  it('filters by category and by the ones no active client uses, counting the whole tab apart', async () => {
    mockUpstream({
      list: (init) =>
        init?.method === 'HEAD'
          ? new Response(null, { headers: { 'Content-Range': '*/64' } })
          : Response.json([listRow(welding)], { headers: { 'Content-Range': '0-0/1' } }),
    });
    const response = await request(
      '/instruction-modules?domain=ssm&category=work_equipment&category=protective_equipment&usage=unused'
    );
    expect(response.status).toBe(200);
    expect(instructionModuleListResponseSchema.parse(await response.json())).toMatchObject({
      total: 1,
      unfilteredTotal: 64,
    });
    const query = listQuery();
    expect(query.get('module_group')).toBe('in.(work_equipment,protective_equipment)');
    expect(query.get('position_count')).toBe('eq.0');
    const [counted] = callsTo('/rest/v1/instruction_module_list', 'HEAD');
    const tab = counted!.url.searchParams;
    expect(tab.get('domain')).toBe('eq.ssm');
    expect(tab.get('archived_at')).toBe('is.null');
    expect(tab.get('module_group')).toBeNull();
    expect(tab.get('position_count')).toBeNull();
  });

  it('refuses a category or a usage it does not know', async () => {
    mockUpstream();
    expect((await request('/instruction-modules?category=other')).status).toBe(400);
    expect((await request('/instruction-modules?usage=used')).status).toBe(400);
    expect(callsTo('/rest/v1/instruction_module_list', 'GET')).toHaveLength(0);
  });

  it.each([
    ['group', 'asc', 'module_group.asc,title.asc,id.asc'],
    ['version', 'desc', 'version_created_at.desc,title.asc,id.asc'],
    ['appliedCount', 'desc', 'position_count.desc,client_count.desc,title.asc,id.asc'],
    ['title', 'desc', 'title.desc,id.asc'],
  ])('sorts by %s %s in the database', async (sort, order, expected) => {
    mockUpstream();
    const response = await request(`/instruction-modules?sort=${sort}&order=${order}`);
    expect(response.status).toBe(200);
    expect(listQuery().get('order')).toBe(expected);
  });

  it('asks the database for the page wanted', async () => {
    mockUpstream({
      list: () => Response.json([listRow(welding)], { headers: { 'Content-Range': '10-10/11' } }),
    });
    const listed = instructionModuleListResponseSchema.parse(
      await (await request('/instruction-modules?page=3&pageSize=5')).json()
    );
    expect(listed).toMatchObject({ page: 3, pageSize: 5, total: 11 });
    expect(listQuery().get('offset')).toBe('10');
    expect(listQuery().get('limit')).toBe('5');
  });

  it('answers a page past the end with no modules and the real totals', async () => {
    mockUpstream({
      list: (init, url) => {
        if (init?.method === 'HEAD') {
          const filtered = url.searchParams.get('position_count') !== null;
          return new Response(null, {
            headers: { 'Content-Range': filtered ? '*/3' : '*/64' },
          });
        }
        return Response.json(
          { code: 'PGRST103', message: 'Requested range not satisfiable' },
          { status: 416 }
        );
      },
    });
    const response = await request('/instruction-modules?page=2&usage=unused');
    expect(response.status).toBe(200);
    expect(instructionModuleListResponseSchema.parse(await response.json())).toEqual({
      items: [],
      page: 2,
      pageSize: 25,
      total: 3,
      unfilteredTotal: 64,
    });
  });

  it('reads the list and both counts as the caller, so the policies keep to their organization', async () => {
    mockUpstream();
    expect((await request('/instruction-modules?usage=unused')).status).toBe(200);
    const sent = [
      ...callsTo('/rest/v1/instruction_module_list', 'GET'),
      ...callsTo('/rest/v1/instruction_module_list', 'HEAD'),
    ];
    expect(sent).toHaveLength(2);
    for (const { headers } of sent) {
      expect(headers.get('Authorization')).toBe(`Bearer ${testAccessToken}`);
    }
  });

  it('refuses an unknown sort key or a page too large', async () => {
    mockUpstream();
    expect((await request('/instruction-modules?sort=updatedAt')).status).toBe(400);
    expect((await request('/instruction-modules?pageSize=101')).status).toBe(400);
    expect(callsTo('/rest/v1/instruction_module_list', 'GET')).toHaveLength(0);
  });
});

describe('GET /instruction-modules/choices', () => {
  it('lists every module in use, unpaged, by domain, category and title', async () => {
    mockUpstream({
      list: () =>
        Response.json(
          [ladders, hotWork].map(({ id, title, module_group, domain }) => ({
            id,
            title,
            module_group,
            domain,
          }))
        ),
    });
    const response = await request('/instruction-modules/choices');
    expect(response.status).toBe(200);
    expect(instructionModuleChoicesResponseSchema.parse(await response.json()).items).toEqual([
      { id: laddersId, title: 'Scări metalice', group: 'work_equipment', domain: 'ssm' },
      { id: hotWorkId, title: 'Lucrul cu foc deschis', group: 'hazardous_work', domain: 'su' },
    ]);
    const query = listQuery();
    expect(query.get('archived_at')).toBe('is.null');
    expect(query.get('order')).toBe('domain.asc,module_group.asc,title.asc,id.asc');
    expect(query.get('limit')).toBeNull();
    expect(query.get('domain')).toBeNull();
  });

  it('lists the modules of one domain when asked', async () => {
    mockUpstream({ list: () => Response.json([]) });
    await request('/instruction-modules/choices?domain=su');
    expect(listQuery().get('domain')).toBe('eq.su');
  });
});

describe('POST /instruction-modules', () => {
  it('creates a module with its body as version 1, in one transaction', async () => {
    mockUpstream({
      list: () => Response.json([listRow(welding)]),
    });
    const response = await request('/instruction-modules', 'POST', {
      title: 'Sudură oxiacetilenică',
      group: 'work_equipment',
      body: laddersBody,
    });
    expect(response.status).toBe(201);
    const created = instructionModuleResponseSchema.parse(await response.json());
    expect(created.module.title).toBe('Sudură oxiacetilenică');
    expect(created.body).toEqual(laddersBody);
    expect(callsTo('/rest/v1/rpc/create_instruction_module', 'POST')[0]!.body).toEqual({
      p_title: 'Sudură oxiacetilenică',
      p_group: 'work_equipment',
      p_domain: 'ssm',
      p_body: laddersBody,
      p_text_hash: laddersHash,
    });
    expect(callsTo('/rest/v1/instruction_modules', 'POST')).toHaveLength(0);
    expect(callsTo('/rest/v1/instruction_module_versions', 'POST')).toHaveLength(0);
  });

  it('creates a fire-safety module with a fire-safety category', async () => {
    mockUpstream({
      list: () => Response.json([listRow(hotWork)]),
    });
    const response = await request('/instruction-modules', 'POST', {
      title: 'Lucrul cu foc deschis',
      group: 'hazardous_work',
      domain: 'su',
      body: laddersBody,
    });
    expect(response.status).toBe(201);
    expect(instructionModuleResponseSchema.parse(await response.json()).module.domain).toBe('su');
    expect(callsTo('/rest/v1/rpc/create_instruction_module', 'POST')[0]!.body).toMatchObject({
      p_domain: 'su',
      p_group: 'hazardous_work',
    });
  });

  it('refuses a category of the other domain', async () => {
    mockUpstream();
    const response = await request('/instruction-modules', 'POST', {
      title: 'Lucrul cu foc deschis',
      group: 'work_activity',
      domain: 'su',
      body: laddersBody,
    });
    expect(response.status).toBe(400);
    expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe(
      'instruction_module_category_domain'
    );
    expect(callsTo('/rest/v1/rpc/create_instruction_module', 'POST')).toHaveLength(0);
  });

  it('refuses a body without an article, or with a character the database cannot hold', async () => {
    mockUpstream();
    for (const body of [
      { blocks: [{ kind: 'heading', text: 'Domeniul de aplicare' }] },
      { blocks: [{ kind: 'article', paragraphs: ['Scara\u0000 se verifică.'] }] },
      { blocks: [{ kind: 'article', paragraphs: ['Scara \ud800se verifică.'] }] },
    ]) {
      const response = await request('/instruction-modules', 'POST', {
        title: 'Birouri noi',
        group: 'work_activity',
        body,
      });
      expect(response.status).toBe(400);
    }
    expect(callsTo('/rest/v1/rpc/create_instruction_module', 'POST')).toHaveLength(0);
  });

  it('refuses a title the library already has', async () => {
    mockUpstream({
      create: () => Response.json({ code: '23505', message: 'duplicate' }, { status: 409 }),
    });
    const response = await request('/instruction-modules', 'POST', {
      title: 'Birouri',
      group: 'work_activity',
      body: officeBody,
    });
    expect(response.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe(
      'instruction_module_title_taken'
    );
  });
});

describe('GET /instruction-modules/{moduleId}', () => {
  it('reads the module with its current body', async () => {
    mockUpstream();
    const response = await request(`/instruction-modules/${laddersId}`);
    expect(response.status).toBe(200);
    const read = instructionModuleResponseSchema.parse(await response.json());
    expect(read.module.version).toEqual({
      id: version.id,
      number: 2,
      textHash: laddersHash,
      articleCount: 2,
      createdAt: '2026-09-26T10:00:00+00:00',
    });
    expect(read.body).toEqual(laddersBody);
    const versionRead = new URL(
      String(callsTo('/rest/v1/instruction_module_versions', 'GET')[0]!.url)
    );
    expect(versionRead.searchParams.get('id')).toBe(`eq.${version.id}`);
  });
});

describe('PATCH /instruction-modules/{moduleId}', () => {
  it('archives a module nobody applies', async () => {
    mockUpstream();
    const response = await request(`/instruction-modules/${laddersId}`, 'PATCH', {
      archived: true,
    });
    expect(response.status).toBe(200);
    const patched = callsTo('/rest/v1/instruction_modules', 'PATCH')[0]!.body as Record<
      string,
      unknown
    >;
    expect(typeof patched.archived_at).toBe('string');
  });

  it('refuses to archive a module a position applies', async () => {
    mockUpstream({
      modules: (init) =>
        init?.method === 'PATCH'
          ? Response.json({ code: 'INS04', message: 'applied' }, { status: 409 })
          : undefined,
    });
    const response = await request(`/instruction-modules/${laddersId}`, 'PATCH', {
      archived: true,
    });
    expect(response.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe(
      'instruction_module_applied'
    );
  });

  it('moves a module nobody applies to the other domain with a category of it', async () => {
    mockUpstream();
    const response = await request(`/instruction-modules/${laddersId}`, 'PATCH', {
      domain: 'su',
      group: 'installation_equipment',
    });
    expect(response.status).toBe(200);
    expect(callsTo('/rest/v1/instruction_modules', 'PATCH')[0]!.body).toEqual({
      domain: 'su',
      module_group: 'installation_equipment',
    });
  });

  it('refuses a move that keeps a category of the other domain', async () => {
    mockUpstream();
    const response = await request(`/instruction-modules/${laddersId}`, 'PATCH', {
      domain: 'su',
    });
    expect(response.status).toBe(400);
    expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe(
      'instruction_module_category_domain'
    );
    expect(callsTo('/rest/v1/instruction_modules', 'PATCH')).toHaveLength(0);
  });

  it('refuses to move a module a position applies to the other domain, and says why', async () => {
    mockUpstream({
      modules: (init) =>
        init?.method === 'PATCH'
          ? Response.json({ code: 'INS07', message: 'applied' }, { status: 409 })
          : undefined,
    });
    const response = await request(`/instruction-modules/${laddersId}`, 'PATCH', {
      domain: 'su',
      group: 'installation_equipment',
    });
    expect(response.status).toBe(409);
    const error = apiErrorResponseSchema.parse(await response.json());
    expect(error.reason).toBe('instruction_module_domain_applied');
    expect(error.message).toMatch(/applies this module/);
  });

  it('answers 404 for a module of another organization', async () => {
    mockUpstream({
      modules: (init) => (init?.method === 'PATCH' ? Response.json([]) : undefined),
    });
    const response = await request(`/instruction-modules/${laddersId}`, 'PATCH', {
      title: 'Scări',
    });
    expect(response.status).toBe(404);
  });
});

describe('PUT /instruction-modules/{moduleId}/body', () => {
  it('stores a changed text as the next version', async () => {
    mockUpstream();
    const response = await request(`/instruction-modules/${laddersId}/body`, 'PUT', officeBody);
    expect(response.status).toBe(200);
    expect(saveInstructionBodyResponseSchema.parse(await response.json()).changed).toBe(true);
    expect(callsTo('/rest/v1/instruction_module_versions', 'POST')[0]!.body).toMatchObject({
      module_id: laddersId,
      number: 3,
      body: officeBody,
      text_hash: await textHash(officeBody),
    });
  });

  it('stores nothing when only the whitespace moved, and answers the current version', async () => {
    mockUpstream();
    const respaced: InstructionBody = {
      blocks: laddersBody.blocks.map((block) =>
        block.kind === 'heading'
          ? { ...block, text: block.text.replace(/ /g, '\t ') }
          : { ...block, paragraphs: block.paragraphs.map((text) => text.replace(/ /g, '  ')) }
      ),
    };
    const response = await request(`/instruction-modules/${laddersId}/body`, 'PUT', respaced);
    expect(response.status).toBe(200);
    const saved = saveInstructionBodyResponseSchema.parse(await response.json());
    expect(saved.changed).toBe(false);
    expect(saved.module.version.number).toBe(2);
    expect(saved.body).toEqual(laddersBody);
    expect(callsTo('/rest/v1/instruction_module_versions', 'POST')).toHaveLength(0);
  });

  it('stores a text that only puts back diacritics, changes case or turns a symbol, spaced', async () => {
    mockUpstream({
      versions: (init, url) =>
        isGet(init) && !url.searchParams.get('id')
          ? Response.json([{ number: 2, body: withoutDiacritics }])
          : undefined,
    });
    const withoutDiacritics: InstructionBody = {
      blocks: [{ kind: 'article', paragraphs: ['Tensiunea > 50 V pune in pericol sanatatea.'] }],
    };
    const corrected: InstructionBody = {
      blocks: [
        { kind: 'article', paragraphs: ['Tensiunea  < 50 V nu pune în pericol SĂNĂTATEA.'] },
      ],
    };
    const response = await request(`/instruction-modules/${laddersId}/body`, 'PUT', corrected);
    expect(response.status).toBe(200);
    expect(saveInstructionBodyResponseSchema.parse(await response.json()).changed).toBe(true);
    expect(callsTo('/rest/v1/instruction_module_versions', 'POST')[0]!.body).toMatchObject({
      number: 3,
      body: {
        blocks: [
          { kind: 'article', paragraphs: ['Tensiunea < 50 V nu pune în pericol SĂNĂTATEA.'] },
        ],
      },
    });
  });

  it('answers the current version when the same text landed first', async () => {
    mockUpstream({
      versions: (init) =>
        init?.method === 'POST'
          ? Response.json({ code: 'INS08', message: 'unchanged' }, { status: 400 })
          : undefined,
    });
    const response = await request(`/instruction-modules/${laddersId}/body`, 'PUT', officeBody);
    expect(response.status).toBe(200);
    expect(saveInstructionBodyResponseSchema.parse(await response.json()).changed).toBe(false);
  });

  it('refuses a body that is not one', async () => {
    mockUpstream();
    const response = await request(`/instruction-modules/${laddersId}/body`, 'PUT', {
      blocks: [{ kind: 'article', paragraphs: ['Rândul unu\nrândul doi'] }],
    });
    expect(response.status).toBe(400);
    expect(callsTo('/rest/v1/instruction_module_versions', 'POST')).toHaveLength(0);
  });

  it('refuses a text on an archived module', async () => {
    mockUpstream({
      list: () =>
        Response.json([listRow({ ...ladders, archived_at: '2026-09-26T11:00:00+00:00' })]),
    });
    const response = await request(`/instruction-modules/${laddersId}/body`, 'PUT', officeBody);
    expect(response.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe(
      'instruction_module_archived'
    );
  });
});

describe('GET /instruction-modules/{moduleId}/versions/{versionId}', () => {
  it('reads a version a document annexed with its body', async () => {
    mockUpstream();
    const response = await request(`/instruction-modules/${laddersId}/versions/${version.id}`);
    expect(response.status).toBe(200);
    const read = instructionModuleVersionResponseSchema.parse(await response.json());
    expect(read.version.number).toBe(2);
    expect(read.body).toEqual(laddersBody);
    const versionRead = new URL(
      String(callsTo('/rest/v1/instruction_module_versions', 'GET')[0]!.url)
    );
    expect(versionRead.searchParams.get('module_id')).toBe(`eq.${laddersId}`);
  });

  it('answers 404 for a version of another module', async () => {
    mockUpstream({ versions: () => Response.json([]) });
    const response = await request(`/instruction-modules/${laddersId}/versions/${version.id}`);
    expect(response.status).toBe(404);
  });
});

describe('GET /instruction-modules/{moduleId}/download', () => {
  it('renders the current version as the annex it prints, named after the module', async () => {
    mockUpstream();
    const response = await request(`/instruction-modules/${laddersId}/download`);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe(docxType);
    expect(response.headers.get('Content-Disposition')).toContain(
      "filename*=UTF-8''Sc%C4%83ri%20metalice.docx"
    );
    const text = documentText(new Uint8Array(await response.arrayBuffer()));
    expect(text).toContain('ANEXA 1');
    expect(text).toContain('I.P.S.S.M. Scări metalice');
    expect(text).toContain('versiunea din 26.09.2026');
    expect(text).toContain('PREVENT CONSULT\u00a0S.R.L.');
    expect(text).toContain('Numele clientului');
    expect(text).toMatch(/Art\. 2\.\s*Scara se sprijină/);
  });

  it.each([true, false])(
    'carries the SSM Ușor line as the organization says: %s',
    async (prints) => {
      mockUpstream({
        organizations: () => Response.json({ ...organization, prints_branding: prints }),
      });
      const response = await request(`/instruction-modules/${laddersId}/download`);
      const text = documentText(new Uint8Array(await response.arrayBuffer()));
      expect(text.includes('Document generat cu SSM Ușor')).toBe(prints);
    }
  );

  it('renders an earlier version with its number in the name', async () => {
    mockUpstream();
    const response = await request(
      `/instruction-modules/${laddersId}/download?versionId=${version.id}`
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Disposition')).toContain('versiunea%202.docx');
  });
});

describe('POST /instruction-modules/preview', () => {
  it('renders a body not saved yet as the annex it would print', async () => {
    mockUpstream();
    const response = await request('/instruction-modules/preview', 'POST', {
      title: 'Lucrul cu foc deschis',
      domain: 'su',
      body: officeBody,
    });
    expect(response.status).toBe(200);
    const text = documentText(new Uint8Array(await response.arrayBuffer()));
    expect(text).toContain('I.P.S.U. Lucrul cu foc deschis');
    expect(text).toContain('Mihai STANCU');
    expect(text).toMatch(/Art\. 1\.\s*Instrucțiunea se aplică personalului din birouri\./);
    expect(callsTo('/rest/v1/instruction_module_versions', 'POST')).toHaveLength(0);
  });

  it('refuses a body that is not one', async () => {
    mockUpstream();
    const response = await request('/instruction-modules/preview', 'POST', {
      title: 'Birouri',
      body: { blocks: [] },
    });
    expect(response.status).toBe(400);
  });
});

const instructionsPath = `/clients/${clientId}/job-positions/${welderId}/instructions`;

describe('GET …/instructions', () => {
  it('lists the applied modules', async () => {
    mockUpstream();
    const response = await request(instructionsPath);
    expect(response.status).toBe(200);
    const body = positionInstructionsResponseSchema.parse(await response.json());
    expect(body.domain).toBe('ssm');
    expect(body.items.map((item) => item.title)).toEqual(['Scări metalice']);
    const listed = callsTo('/rest/v1/job_position_instructions', 'GET')[0]!.url;
    expect(new URL(String(listed)).searchParams.get('domain')).toBe('eq.ssm');
  });

  it('lists the fire-safety modules apart', async () => {
    mockUpstream({ applied: (init) => (isGet(init) ? Response.json([]) : undefined) });
    const response = await request(`${instructionsPath}?domain=su`);
    const body = positionInstructionsResponseSchema.parse(await response.json());
    expect([body.domain, body.items]).toEqual(['su', []]);
    const listed = callsTo('/rest/v1/job_position_instructions', 'GET')[0]!.url;
    expect(new URL(String(listed)).searchParams.get('domain')).toBe('eq.su');
  });

  it('answers 404 for a position of another client', async () => {
    mockUpstream({ positions: (init) => (isGet(init) ? Response.json([]) : undefined) });
    expect(
      (await request(`/clients/${clientId}/job-positions/${fitterId}/instructions`)).status
    ).toBe(404);
  });
});

describe('PUT …/instructions', () => {
  it('adds what is new and removes what was left out', async () => {
    mockUpstream();
    const response = await request(instructionsPath, 'PUT', { moduleIds: [officesId] });
    expect(response.status).toBe(200);
    expect(callsTo('/rest/v1/job_position_instructions', 'POST')[0]!.body).toEqual([
      {
        organization_id: organizationId,
        client_id: clientId,
        job_position_id: welderId,
        module_id: officesId,
        domain: 'ssm',
        created_by: user.id,
      },
    ]);
    const removed = callsTo('/rest/v1/job_position_instructions', 'DELETE')[0]!.url;
    expect(removed.searchParams.get('module_id')).toBe(`in.(${laddersId})`);
    expect(removed.searchParams.get('domain')).toBe('eq.ssm');
  });

  it('applies fire-safety modules, leaving the other domain alone', async () => {
    mockUpstream({ applied: (init) => (isGet(init) ? Response.json([]) : undefined) });
    const response = await request(instructionsPath, 'PUT', {
      domain: 'su',
      moduleIds: [hotWorkId],
    });
    expect(response.status).toBe(200);
    const body = positionInstructionsResponseSchema.parse(await response.json());
    expect(body.domain).toBe('su');
    expect(callsTo('/rest/v1/job_position_instructions', 'POST')[0]!.body).toEqual([
      expect.objectContaining({ module_id: hotWorkId, domain: 'su' }),
    ]);
    expect(callsTo('/rest/v1/job_position_instructions', 'DELETE')).toHaveLength(0);
  });

  it('refuses a module of the other domain by its title', async () => {
    mockUpstream({ applied: (init) => (isGet(init) ? Response.json([]) : undefined) });
    const response = await request(instructionsPath, 'PUT', {
      domain: 'su',
      moduleIds: [hotWorkId, laddersId],
    });
    expect(response.status).toBe(400);
    const error = apiErrorResponseSchema.parse(await response.json());
    expect(error.reason).toBe('instruction_module_other_domain');
    expect(error.message).toContain('"Scări metalice"');
    expect(error.message).not.toContain('Lucrul cu foc deschis');
    expect(callsTo('/rest/v1/job_position_instructions', 'POST')).toHaveLength(0);
  });

  it('refuses a module that is not in the library', async () => {
    mockUpstream();
    const response = await request(instructionsPath, 'PUT', {
      moduleIds: ['0e0e0e0e-0000-4000-8000-000000000001'],
    });
    expect(response.status).toBe(400);
    expect(callsTo('/rest/v1/job_position_instructions', 'POST')).toHaveLength(0);
  });

  it('refuses an archived module', async () => {
    mockUpstream({
      applied: (init) =>
        init?.method === 'POST'
          ? Response.json({ code: 'INS03', message: 'archived' }, { status: 409 })
          : undefined,
    });
    const response = await request(instructionsPath, 'PUT', { moduleIds: [laddersId, officesId] });
    expect(response.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe(
      'instruction_module_archived'
    );
  });
});

describe('POST …/instructions/copy', () => {
  it("adds the other position's modules it does not have yet", async () => {
    mockUpstream({
      applied: (init, url) =>
        isGet(init) && url.searchParams.get('job_position_id') === `eq.${fitterId}`
          ? Response.json([applied(ladders), applied(offices)])
          : undefined,
    });
    const response = await request(`${instructionsPath}/copy`, 'POST', {
      fromJobPositionId: fitterId,
    });
    expect(response.status).toBe(200);
    expect(callsTo('/rest/v1/job_position_instructions', 'POST')[0]!.body).toEqual([
      expect.objectContaining({ module_id: officesId }),
    ]);
  });

  it('refuses copying from the position itself', async () => {
    mockUpstream();
    const response = await request(`${instructionsPath}/copy`, 'POST', {
      fromJobPositionId: welderId,
    });
    expect(response.status).toBe(400);
  });
});
