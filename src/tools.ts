import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import { defineTool } from '@deepseek-ai/dsh-tools'

import type { OdooClient } from './client.js'
import type { Locale } from './config.js'
import type { OdooMessages } from './locales.js'
import { odooMessages } from './locales.js'
import type { Patch } from './knowledge.js'
import { READ_MODELS, WRITE_MODELS } from './models.js'
import type { JsonObject, JsonValue } from './types.js'

const OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    data: { type: 'json', required: true },
    meta: { type: 'object', required: true, additionalProperties: true },
  },
} as const

const JSON_OUTPUT = {
  schema: OUTPUT_SCHEMA,
  render: (_args: unknown, value: JsonValue) => [
    { type: 'text' as const, text: JSON.stringify(value) },
  ],
} as const

/** Builds every tool exposed by dsh-odoo. */
export function createOdooTools(
  client: OdooClient,
  locale: Locale,
  allowWrite: boolean,
): ToolDefinition[] {
  const messages = odooMessages(locale)
  const tools = [
    serverInfoTool(client, messages),
    describeModelTool(client, messages),
    searchReadTool(client, messages),
    kbReadTool(client),
  ]
  if (allowWrite) {
    tools.push(kbPatchTool(client), kbCreateTool(client), prTaskTool(client))
    tools.push(createDraftTool(client, messages))
  }
  return tools
}

function serverInfoTool(client: OdooClient, messages: OdooMessages): ToolDefinition {
  return defineTool({
    name: 'odoo_server_info',
    description: messages.serverInfoDescription,
    parameters: {},
    output: JSON_OUTPUT,
    execute: (_args, exec) => client.serverInfo(exec.signal),
    isConcurrencySafe: () => true,
  })
}

function describeModelTool(client: OdooClient, messages: OdooMessages): ToolDefinition {
  return defineTool({
    name: 'odoo_describe_model',
    description: messages.describeModelDescription,
    parameters: {
      model: {
        type: 'string',
        required: true,
        enum: READ_MODELS,
        description: messages.describeModelParam,
      },
    },
    output: JSON_OUTPUT,
    execute: (args, exec) => client.describeModel(args.model, exec.signal),
    isConcurrencySafe: () => true,
  })
}

function searchReadTool(client: OdooClient, messages: OdooMessages): ToolDefinition {
  return defineTool({
    name: 'odoo_search_read',
    description: messages.searchReadDescription,
    parameters: {
      model: {
        type: 'string',
        required: true,
        enum: READ_MODELS,
        description: messages.modelParam,
      },
      domain: {
        type: 'array',
        items: { type: 'json' },
        description: messages.domainParam,
      },
      fields: {
        type: 'array',
        items: { type: 'string' },
        description: messages.fieldsParam,
      },
      limit: { type: 'integer', description: messages.limitParam },
      offset: { type: 'integer', description: messages.offsetParam },
      order: { type: 'string', description: messages.orderParam },
    },
    output: JSON_OUTPUT,
    execute: (args, exec) =>
      client.searchRead(
        {
          model: args.model,
          ...(args.domain === undefined ? {} : { domain: args.domain }),
          ...(args.fields === undefined ? {} : { fields: args.fields }),
          ...(args.limit === undefined ? {} : { limit: args.limit }),
          ...(args.offset === undefined ? {} : { offset: args.offset }),
          ...(args.order === undefined ? {} : { order: args.order }),
        },
        exec.signal,
      ),
    isConcurrencySafe: () => true,
  })
}

/** Turns the tool argument into validated [old, new] pairs. */
function toPatches(value: JsonValue): Patch[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error('patches must be a non-empty array of [old, new] string pairs')
  }
  return value.map(entry => {
    if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== 'string' || typeof entry[1] !== 'string') {
      throw new Error('every patch must be a [old, new] pair of strings')
    }
    return [entry[0], entry[1]] as const
  })
}

/** Reads one knowledge-base page. */
function kbReadTool(client: OdooClient): ToolDefinition {
  return defineTool({
    name: 'odoo_kb_read',
    description:
      'Read one Odoo knowledge-base page (document.page) by id, including its HTML content. Returns name, parent, write_date, the content and its length.',
    parameters: {
      id: {
        type: 'integer',
        required: true,
        description: 'document.page id',
      },
    },
    output: JSON_OUTPUT,
    execute: (args, exec) => client.readPage(args.id, exec.signal),
    isConcurrencySafe: () => true,
  })
}

/** Applies exact-anchor replacements to one knowledge page. */
function kbPatchTool(client: OdooClient): ToolDefinition {
  return defineTool({
    name: 'odoo_kb_patch',
    description:
      'Patch one knowledge-base page with exact-anchor replacements. Every anchor must match exactly once, otherwise nothing is written. Pass patches as an array of [old, new] string pairs.',
    parameters: {
      id: { type: 'integer', required: true, description: 'document.page id' },
      patches: {
        type: 'array',
        required: true,
        items: { type: 'json' },
        description: 'Array of [old, new] string pairs; each old must occur exactly once',
      },
    },
    output: JSON_OUTPUT,
    execute: (args, exec) => client.patchPage(args.id, toPatches(args.patches), exec.signal),
    isConcurrencySafe: () => false,
  })
}

/** Creates one knowledge page under an existing category. */
function kbCreateTool(client: OdooClient): ToolDefinition {
  return defineTool({
    name: 'odoo_kb_create',
    description:
      'Create one knowledge-base page (document.page) under an existing parent page. The page is the deliverable: write the finished HTML content here, not to a file.',
    parameters: {
      name: { type: 'string', required: true, description: 'Page title, 1-200 characters' },
      parentId: { type: 'integer', required: true, description: 'Parent document.page id (the project category)' },
      content: { type: 'string', required: true, description: 'Full HTML content of the page' },
    },
    output: JSON_OUTPUT,
    execute: (args, exec) =>
      client.createPage({ name: args.name, parentId: args.parentId, content: args.content }, exec.signal),
    isConcurrencySafe: () => false,
  })
}

/** Creates or updates the single PR task identified by its pr_uri. */
function prTaskTool(client: OdooClient): ToolDefinition {
  return defineTool({
    name: 'odoo_pr_task',
    description:
      'Create or update the single project-development task that carries one pull request, keyed by pr_uri. Never creates a duplicate: an existing task with the same pr_uri is updated.',
    parameters: {
      name: { type: 'string', required: true, description: 'Task name' },
      prUri: { type: 'string', required: true, description: 'Pull request URL, the task key' },
      prState: {
        type: 'string',
        description: 'open, merged or closed',
      },
      userId: { type: 'integer', description: 'Odoo user id to assign (Benoît)' },
    },
    output: JSON_OUTPUT,
    execute: (args, exec) =>
      client.upsertPrTask(
        {
          name: args.name,
          prUri: args.prUri,
          ...(args.prState === undefined ? {} : { prState: args.prState }),
          ...(args.userId === undefined ? {} : { userId: args.userId }),
        },
        exec.signal,
      ),
    isConcurrencySafe: () => false,
  })
}

function createDraftTool(client: OdooClient, messages: OdooMessages): ToolDefinition {
  return defineTool({
    name: 'odoo_create_draft',
    description: messages.createDraftDescription,
    parameters: {
      model: {
        type: 'string',
        required: true,
        enum: WRITE_MODELS,
        description: messages.writeModelParam,
      },
      values: {
        type: 'object',
        required: true,
        additionalProperties: true,
        description: messages.valuesParam,
      },
    },
    output: JSON_OUTPUT,
    execute: (args, exec) =>
      client.createDraft({ model: args.model, values: args.values as JsonObject }, exec.signal),
    isConcurrencySafe: () => true,
    presentCall: () => ({ card: 'generic', title: messages.createDraftTitle, kind: 'edit' }),
  })
}
