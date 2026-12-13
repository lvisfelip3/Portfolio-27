/**
 * Project records. One per product, each drawn as a stack of layers (design on
 * top, then front end, backend, data and integrations).
 *
 * Public-safe by construction: name systems by category ("payments", "erp"),
 * never by vendor, host, repo, key or client. Mark anything internal with
 * `redacted: true` and it renders as a hatched, unnamed box.
 */

import type { LogoId } from '../scripts/stack/logos';

export type LayerKind = 'design' | 'boxes' | 'stores' | 'ext';

export interface StackNode {
  n: string;
  redacted?: boolean;
}

/**
 * What a layer's card shows when it is pulled out of the stack on hover
 * (Work section, blueprint side). Drawn in blueprint tokens by stack/layer-art.ts.
 */
export type LayerArt =
  /** The project's first screen. */
  | { kind: 'shot' }
  /** One box feeding the ones under it. */
  | { kind: 'tree'; root: string; leaves: string[] }
  /** Sources on the left, an optional gate, one target. `live` animates data flowing in. */
  | { kind: 'flow'; sources: Array<{ name: string; logo?: LogoId; via?: string }>; gate?: string; into: string; live?: boolean }
  /** An entity-relationship sketch. Tables sit on a grid; a relation [one, many] joins two neighbours. */
  | { kind: 'er'; tables: Array<{ name: string; cols: string[]; at: [number, number] }>; rels: Array<[number, number]> }
  /** Machines with workloads on them. */
  | { kind: 'cluster'; machines: number; pods: number };

/**
 * The business decision behind a layer, for the served side of a build page: what was decided
 * for the people who run on the product, in their words, never the technology (that is the
 * blueprint side). Leave undefined and a [placeholder] renders.
 */
export interface Decision {
  /** Who it is for, lower case: "for suppliers", "for purchasing". */
  who: string;
  title: string;
  body: string;
  /** Index into the project's shots: the screen where a client sees it. Defaults to the first. */
  shot?: number;
}

export interface StackLayer {
  key: string;
  kind: LayerKind;
  /** Short label drawn next to the layer in 3D, e.g. "front · astro". */
  label: string;
  /** Step title on the build page. */
  title: string;
  body: string;
  chips: string[];
  nodes: StackNode[];
  /** Technology marks on the layer's card, the lead one first (ids from stack/logos.ts). */
  logos?: Array<{ id: LogoId; note?: string }>;
  /** The card's drawing. Leave undefined and the card lists the layer's nodes. */
  art?: LayerArt;
  /** Served side of the build page: the business decision this layer carries. */
  decision?: Decision;
}

/** [from layer key, node index, to layer key, node index] */
export type StackLink = [string, number, string, number];

/** A screen of the shipped product, shown on the served side. */
export interface Shot {
  /** Short name of the screen: "home", "checkout". Also the thumbnail's label. */
  label: string;
  /** Image path under public/, drawn at 16:10. Leave undefined for a hatched placeholder. */
  src?: string;
  /** What the screen shows, for screen readers. Required once src is set. */
  alt?: string;
}

/** One result the client can point to. Real numbers only: leave a [placeholder] until you have one. */
export interface Kpi {
  /** The figure itself: "38% faster", "$12k saved". */
  value: string;
  /** What it measures, and over what period. */
  label: string;
}

export interface Outcome {
  /** Before and after, in plain words. */
  text: string;
  /** A line the client actually said. Leave undefined and nothing is rendered. */
  quote?: string;
  by?: string;
}

export interface Project {
  slug: string;
  name: string;
  industry: string;
  year: string;
  line: string;
  /** Live site. Leave undefined and the "Visit the site" link is not rendered. */
  url?: string;
  /** Served side: screens of the product, the first one opens. */
  shots: Shot[];
  /** Served side: up to three results. The first one also shows on the project card. */
  kpis: Kpi[];
  outcome: Outcome;
  layers: StackLayer[];
  links: StackLink[];
}

const nodes =(...names: Array<string | StackNode>): StackNode[] =>
  names.map((n) => (typeof n === 'string' ? { n } : n));

const design = (tool = '[tool]'): StackLayer => ({
  key: 'design',
  kind: 'design',
  label: `design · ${tool}`,
  title: 'Designed as a system',
  body: 'One design file and one token set. The same tokens ship to the front end, so the build matches the file.',
  chips: [tool, 'tokens'],
  nodes: [],
});

const shots = (...labels: string[]): Shot[] => labels.map((label) => ({ label }));

const kpis = (): Kpi[] => [
  { value: '[n% faster]', label: '[what got faster, before and after]' },
  { value: '[$n saved]', label: '[per month or year, and on what]' },
  { value: '[+n%]', label: '[what grew: orders online, sign-ups]' },
];

export const projects: Project[] = [
  {
    slug: 'smart-order',
    name: 'Smart Order',
    industry: 'food service · b2b saas',
    year: '[year] · ongoing',
    line: 'Purchasing, stock and production for restaurant groups, plus a portal where suppliers manage what they sell to each client.',
    url: 'https://smart-order.io/',
    shots: [
      {
        label: 'dashboard',
        src: '/work/smart-order/dashboard.jpg',
        alt: 'Smart Order dashboard: spend this month, active purchase orders, average approval time, and charts of purchase orders and requests.',
      },
      {
        label: 'purchasing',
        src: '/work/smart-order/purchasing.jpg',
        alt: 'Purchasing screen: requests grouped by stage (needs action, negotiating, central purchasing, to receive, closed) above a table of requests with supplier, documents and status.',
      },
      {
        label: 'stock',
        src: '/work/smart-order/inventory.jpg',
        alt: 'Stock by warehouse: total stock value, items in debt or below minimum, and a product table with daily use, coverage and a stock health bar.',
      },
      {
        label: 'production',
        src: '/work/smart-order/production.jpg',
        alt: 'Production list: batches started automatically from sales, each with its product, progress and start time.',
      },
    ],
    kpis: [
      { value: '5 clients', label: 'in production today, one of them a whole restaurant group' },
      { value: '100%', label: 'of stock moves logged with user, date and branch' },
    ],
    outcome: {
      text: 'Huerto Sur, Fuente Suiza and the restaurants of Grupo Mil Sabores (Tanta, Dulce Luna and more) used to buy and count stock on paper and in spreadsheets. Now requests, quotes and purchase orders go through one approval flow, every sale deducts its ingredients by recipe, and suppliers keep their own products and prices up to date.',
    },
    layers: [
      {
        key: 'design', kind: 'design', label: 'design · own ui kit',
        title: 'Its own component library',
        body: 'Every screen is built from a component library made for the product, so the ERP and the supplier portal share the same parts and the same tokens.',
        chips: ['own ui kit', 'tokens'],
        nodes: [],
        art: { kind: 'shot' },
        decision: {
          who: 'for both sides of the deal',
          title: 'One product for buyers and suppliers',
          body: 'The restaurant’s team and its suppliers work in two apps built from the same parts, so an order, a price or a status reads the same on both sides.',
          shot: 0,
        },
      },
      {
        key: 'front', kind: 'boxes', label: 'front · angular 21',
        title: 'Two apps, one set of parts',
        body: 'The ERP for the client’s team and the portal for suppliers, both on Angular 21 with standalone components and state held in signals. Tested with Vitest.',
        chips: ['angular 21', 'signals', 'standalone', 'vitest'],
        nodes: nodes('erp', 'supplier portal', 'ui kit'),
        logos: [{ id: 'angular', note: 'angular 21' }, { id: 'vitest', note: 'tests' }],
        art: { kind: 'tree', root: 'ui kit', leaves: ['erp', 'supplier portal'] },
        decision: {
          who: 'for suppliers',
          title: 'Suppliers keep their own prices',
          body: 'Each supplier has a portal where it manages the products and prices it sells to each client. Purchasing stops retyping price lists, and the catalogue stays current without anyone chasing it.',
          shot: 1,
        },
      },
      {
        key: 'back', kind: 'boxes', label: 'backend · go',
        title: 'One API, for people and for agents',
        body: 'A Go API on Gin serves both apps, integrations with their own API keys, and an MCP server, so an AI agent can work with the same operations a user can. Writes from an agent go in two steps: a dry run, then a confirmed write.',
        chips: ['go 1.27', 'gin', 'rest', 'mcp'],
        nodes: nodes('api', 'auth', 'mcp', 'webhooks'),
        logos: [{ id: 'go', note: 'go 1.27' }, { id: 'gin', note: 'http' }, { id: 'mcp', note: 'agents' }],
        art: {
          kind: 'flow',
          sources: [{ name: 'erp', via: 'rest' }, { name: 'supplier portal', via: 'rest' }, { name: 'ai agents', logo: 'mcp', via: 'mcp' }],
          gate: 'auth',
          into: 'api',
        },
        decision: {
          who: 'for purchasing',
          title: 'Every purchase follows one approval flow',
          body: 'Requests, quotes and purchase orders move through the same stages, from needs action to closed, whether a person or an AI agent starts them. A change an agent suggests is shown first and only saved once it is confirmed.',
          shot: 1,
        },
      },
      {
        key: 'data', kind: 'stores', label: 'data · postgres',
        title: 'Where it is saved, and how it travels',
        body: 'Postgres holds the business: companies, stores, warehouses, products, recipes, orders and stock. Mongo keeps the history of bulk loads, the API key registry and webhook records. Events go out through RabbitMQ.',
        chips: ['postgres', 'mongo', 'rabbitmq'],
        nodes: nodes('postgres', 'mongo', 'rabbitmq'),
        logos: [{ id: 'postgresql', note: 'business data' }, { id: 'mongodb', note: 'history · keys' }, { id: 'rabbitmq', note: 'events' }],
        art: {
          kind: 'er',
          tables: [
            { name: 'company', cols: ['id', 'name'], at: [0, 0] },
            { name: 'store', cols: ['id', 'company_id'], at: [0, 1] },
            { name: 'warehouse', cols: ['id', 'store_id'], at: [0, 2] },
            { name: 'supplier', cols: ['id', 'name'], at: [1, 0] },
            { name: 'purchase_order', cols: ['id', 'supplier_id'], at: [1, 1] },
            { name: 'stock', cols: ['warehouse_id', 'product_id'], at: [1, 2] },
            { name: 'recipe', cols: ['product_id', 'input_id'], at: [2, 1] },
            { name: 'product', cols: ['id', 'sku'], at: [2, 2] },
          ],
          rels: [[0, 1], [1, 2], [1, 4], [3, 4], [2, 5], [7, 5], [7, 6]],
        },
        decision: {
          who: 'for owners',
          title: 'Every stock move has a name on it',
          body: 'Each change to stock is saved with who made it, when and at which branch. When a count is off, the question is where it went, not whether anyone will ever know.',
          shot: 2,
        },
      },
      {
        key: 'int', kind: 'ext', label: 'integrations · 4',
        title: 'What it talks to',
        body: 'Named by category. Each sale at a point of sale comes in through the API and deducts its ingredients by recipe. Client systems subscribe to webhooks, agents connect over MCP, and spreadsheets come in as bulk loads.',
        chips: ['point of sale', 'webhooks', 'ai agents', 'excel'],
        nodes: nodes('point of sale', 'client systems', 'ai agents', 'excel'),
        art: {
          kind: 'flow',
          sources: [
            { name: 'anthropic', logo: 'anthropic', via: 'mcp' },
            { name: 'openai', logo: 'openai', via: 'mcp' },
            { name: 'excel', logo: 'excel', via: 'bulk load' },
            { name: 'point of sale', via: 'api' },
          ],
          into: 'smart order',
          live: true,
        },
        decision: {
          who: 'for the kitchen',
          title: 'Sales count the stock',
          body: 'Each sale at the point of sale deducts its ingredients by recipe, and production batches start from what sold. Teams that still work in spreadsheets bring them in as bulk loads instead of starting over.',
          shot: 3,
        },
      },
      {
        key: 'infra', kind: 'boxes', label: 'infra · kubernetes',
        title: 'Runs on Kubernetes',
        body: 'Every service ships as a container to a Kubernetes cluster on Huawei Cloud.',
        chips: ['kubernetes', 'huawei cloud'],
        nodes: nodes('cluster'),
        logos: [{ id: 'kubernetes', note: 'kubernetes' }, { id: 'huawei', note: 'huawei cloud' }],
        art: { kind: 'cluster', machines: 3, pods: 3 },
        decision: {
          who: 'for every client',
          title: 'One product, every client',
          body: 'Five clients, one of them a whole restaurant group, run on the same platform, so an improvement reaches all of them at once instead of one installation at a time.',
          shot: 0,
        },
      },
    ],
    links: [
      ['design', 0, 'front', 2],
      ['front', 0, 'back', 0],
      ['front', 1, 'back', 0],
      ['back', 0, 'data', 0],
      ['back', 3, 'data', 2],
      ['back', 0, 'int', 0],
      ['back', 3, 'int', 1],
      ['back', 2, 'int', 2],
    ],
  },
  {
    slug: 'project-two',
    name: '[Project two]',
    industry: '[industry]',
    year: '[year]',
    line: '[One sentence: what it does and who relies on it.]',
    shots: shots('home', '[screen]', '[screen]', 'mobile'),
    kpis: kpis(),
    outcome: { text: '[Before: how people did the job.] [After: what they do now.]' },
    layers: [
      design(),
      {
        key: 'front', kind: 'boxes', label: 'front · [framework]',
        title: '[Front end title]', body: '[Front end summary.]',
        chips: ['[framework]'], nodes: nodes('shell', '[feature]'),
      },
      {
        key: 'back', kind: 'boxes', label: 'backend · [runtime]',
        title: '[Backend title]', body: '[Backend summary.]',
        chips: ['[runtime]'], nodes: nodes('api', '[worker]'),
      },
      {
        key: 'data', kind: 'stores', label: 'data · [db]',
        title: '[Data title]', body: '[Data summary.]',
        chips: ['[db]'], nodes: nodes('[db]'),
      },
      {
        key: 'int', kind: 'ext', label: 'integrations · 1',
        title: '[Integrations title]', body: '[Integrations summary.]',
        chips: ['[category]'], nodes: nodes('[category]'),
      },
    ],
    links: [['front', 0, 'back', 0], ['back', 0, 'data', 0], ['back', 1, 'int', 0]],
  },
  {
    slug: 'project-three',
    name: '[Project three]',
    industry: '[industry]',
    year: '[year]',
    line: '[One sentence: what it does and who relies on it.]',
    shots: shots('home', '[screen]', '[screen]', 'mobile'),
    kpis: kpis(),
    outcome: { text: '[Before: how people did the job.] [After: what they do now.]' },
    layers: [
      design(),
      {
        key: 'front', kind: 'boxes', label: 'front · [framework]',
        title: '[Front end title]', body: '[Front end summary.]',
        chips: ['[framework]'], nodes: nodes('shell', '[feature]', '[feature]', '[feature]', '[feature]', 'store'),
      },
      {
        key: 'back', kind: 'boxes', label: 'backend · [runtime]',
        title: '[Backend title]', body: '[Backend summary.]',
        chips: ['[runtime]'], nodes: nodes('gateway', '[service]', { n: 'internal', redacted: true }),
      },
      {
        key: 'data', kind: 'stores', label: 'data · [db]',
        title: '[Data title]', body: '[Data summary.]',
        chips: ['[db]', 'queue'], nodes: nodes('[db]', 'queue'),
      },
      {
        key: 'int', kind: 'ext', label: 'integrations · 4',
        title: '[Integrations title]', body: '[Integrations summary.]',
        chips: ['identity', 'payments', 'erp', 'analytics'], nodes: nodes('identity', 'payments', 'erp', 'analytics'),
      },
    ],
    links: [['front', 0, 'back', 0], ['back', 1, 'data', 0], ['back', 0, 'int', 0], ['back', 1, 'int', 2]],
  },
];

export const projectMeta = (p: Project, i: number) =>
  `${String(i + 1).padStart(2, '0')} · ${p.industry} · ${p.year}`;

export const buildHref = (p: Project) => `/build/${p.slug}/`;

/** A layer's business decision, or a [placeholder] until it is written. */
export const decisionOf = (l: StackLayer): Decision =>
  l.decision ?? {
    who: '[who it is for]',
    title: '[The business decision]',
    body: '[What was decided for the people who use it, and what it changed for them.]',
  };

/** The address shown in the served browser frame. */
export const siteHost = (p: Project) => (p.url ? new URL(p.url).host : `[${p.slug}.com]`);

/** Served card line: the lead result. */
export const leadKpi = (p: Project) => (p.kpis[0] ? `${p.kpis[0].value} · ${p.kpis[0].label}` : '');

/** Blueprint card line: what the stack is made of, counted from the data. */
export const stackCounts = (p: Project) => {
  const nodes = p.layers.reduce((n, l) => n + l.nodes.length, 0);
  const redacted = p.layers.reduce((n, l) => n + l.nodes.filter((x) => x.redacted).length, 0);
  return [`layers ${p.layers.length}`, `nodes ${nodes}`, `links ${p.links.length}`, redacted ? `redacted ${redacted}` : '']
    .filter(Boolean)
    .join(' · ');
};
