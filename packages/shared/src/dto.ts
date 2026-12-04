// API request/response schemas, shared by route handlers, pages and tests.
import { z } from "zod";

export const SourceSchema = z.object({
  repo: z.string(),
  path: z.string(),
  line: z.number().int().nullable(),
});
export type SourceDto = z.infer<typeof SourceSchema>;

export const ServicesQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  owner: z.string().trim().max(200).optional(),
  language: z.string().trim().max(50).optional(),
  /** A CI badge, or "none" for services without one (spec 06). */
  ci: z.enum(["passing", "failing", "running", "none"]).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});
export type ServicesQuery = z.infer<typeof ServicesQuerySchema>;

/** The badge on a catalog row: see `ciBadge` (spec 05). */
export const CiBadgeSchema = z.enum(["passing", "failing", "running"]);

/** One GitHub Actions workflow covering a service, with its latest default-branch run. */
export const CiWorkflowSchema = z.object({
  name: z.string(),
  path: z.string(),
  triggers: z.array(z.string()),
  jobs: z.array(z.string()),
  source: SourceSchema,
  /** null until a GitHub sync has seen a run (always null for seeded orgs). */
  run: z
    .object({
      state: z.enum(["passing", "failing", "running", "other"]),
      status: z.string(),
      conclusion: z.string().nullable(),
      url: z.url({ protocol: /^https$/ }).nullable(),
      runNumber: z.number().int(),
      headSha: z.string(),
      updatedAt: z.iso.datetime(),
    })
    .nullable(),
});
export type CiWorkflow = z.infer<typeof CiWorkflowSchema>;

export const ServiceListItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  repo: z.string(),
  language: z.string().nullable(),
  framework: z.string().nullable(),
  owners: z.array(z.string()),
  ci: CiBadgeSchema.nullable(),
});
export type ServiceListItem = z.infer<typeof ServiceListItemSchema>;

export const ServiceListSchema = z.object({
  items: z.array(ServiceListItemSchema),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
});
export type ServiceList = z.infer<typeof ServiceListSchema>;

export const FacetsSchema = z.object({
  owners: z.array(z.string()),
  languages: z.array(z.string()),
});
export type Facets = z.infer<typeof FacetsSchema>;

const ServiceRefSchema = z.object({ id: z.string(), name: z.string() });

export const ServiceDetailSchema = z.object({
  id: z.string(),
  orgId: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  repo: z.string(),
  root: z.string(),
  language: z.string().nullable(),
  framework: z.string().nullable(),
  owners: z.array(
    z.object({
      handle: z.string(),
      type: z.string(),
      confidence: z.enum(["high", "low"]),
      source: SourceSchema,
    }),
  ),
  dependencies: z.array(
    z.object({
      name: z.string(),
      version: z.string().nullable(),
      ecosystem: z.string(),
      scope: z.string(),
      internal: z.boolean(),
      service: ServiceRefSchema.nullable(),
      source: SourceSchema,
    }),
  ),
  dependents: z.array(ServiceRefSchema.extend({ dependency: z.string(), source: SourceSchema })),
  /** Every service that depends on this one, directly or through others (spec 06). */
  blastRadius: z.array(
    ServiceRefSchema.extend({
      depth: z.number().int().positive(),
      via: ServiceRefSchema.nullable(),
    }),
  ),
  docs: z.array(
    z.object({ title: z.string(), path: z.string(), excerpt: z.string(), source: SourceSchema }),
  ),
  ci: z.array(CiWorkflowSchema),
  /** Files the analyzers couldn't read (malformed manifests, bad CODEOWNERS lines). */
  warnings: z.array(z.object({ message: z.string(), source: SourceSchema })),
  /** Every file a fact on this page came from. */
  sources: z.array(SourceSchema),
});
export type ServiceDetail = z.infer<typeof ServiceDetailSchema>;

export const HealthSchema = z.object({ status: z.enum(["ok", "unavailable"]) });
export type Health = z.infer<typeof HealthSchema>;

export const GraphQuerySchema = z.object({
  focus: z.string().trim().min(1).max(200).optional(),
  depth: z.coerce.number().int().min(1).max(5).default(1),
});
export type GraphQuery = z.infer<typeof GraphQuerySchema>;

export const GraphNodeSchema = z.object({
  id: z.string(),
  name: z.string(),
  language: z.string().nullable(),
  owners: z.array(z.string()),
});
export const GraphEdgeSchema = z.object({
  id: z.string(),
  source: z.string(),
  target: z.string(),
});
export const GraphSchema = z.object({
  nodes: z.array(GraphNodeSchema),
  edges: z.array(GraphEdgeSchema),
});
export type GraphNode = z.infer<typeof GraphNodeSchema>;
export type GraphEdge = z.infer<typeof GraphEdgeSchema>;
export type Graph = z.infer<typeof GraphSchema>;

/** POST /api/orgs/:orgId/sync (202). */
export const SyncQueuedSchema = z.object({ jobId: z.string(), alreadyQueued: z.boolean() });
export type SyncQueued = z.infer<typeof SyncQueuedSchema>;

/** The fields Catalog reads from GitHub webhook payloads (push, installation*). */
export const GitHubWebhookPayloadSchema = z.object({
  action: z.string().optional(),
  ref: z.string().optional(),
  installation: z.object({ id: z.number().int().positive() }).optional(),
  repository: z.object({ default_branch: z.string() }).optional(),
});
export type GitHubWebhookPayload = z.infer<typeof GitHubWebhookPayloadSchema>;

/** POST /api/github/webhook (200 ignored, 202 queued). */
export const WebhookResultSchema = z.object({
  queued: z.boolean(),
  disconnected: z.boolean().optional(),
});
