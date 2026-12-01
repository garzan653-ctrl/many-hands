
// Tools offered to the AI model.
// Read-only tools search accessible community data.
// Write tools still require member confirmation.

const taskId = {
  type: 'string',
  description: 'The task id from the community data.',
};

const pagination = {
  offset: {
    type: 'integer',
    minimum: 0,
    description: 'Starting position. Default is 0.',
  },
  limit: {
    type: 'integer',
    minimum: 1,
    maximum: 15,
    description: 'Maximum results per page. Default is 15.',
  },
};

export const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'find_tasks',
      description:
        'Search all accessible tasks. Returns the exact matching count and paginated results. Read-only.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Text to match in task title, description, or issue title.',
          },
          scope: {
            type: 'string',
            enum: ['needs_someone', 'mine', 'all'],
            description:
              'needs_someone = unassigned unfinished tasks; mine = tasks held by the signed-in member.',
          },
          status: {
            type: 'string',
            enum: ['todo', 'doing', 'done'],
          },
          assignee: {
            type: 'string',
            description: 'Full or partial name of the assigned member.',
          },
          issue: {
            type: 'string',
            description: 'Full or partial issue title.',
          },
          ...pagination,
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'find_members',
      description:
        'Search all accessible community members by name. Includes task and issue counts. Read-only.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Full or partial member name.',
          },
          starts_with: {
            type: 'string',
            description: 'Letters that the member name begins with.',
          },
          ...pagination,
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'find_issues',
      description:
        'Search all accessible issues, including resolved issues. Returns matching counts, owners, and task statistics. Read-only.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Text to match in issue title or description.',
          },
          status: {
            type: 'string',
            enum: ['open', 'in_progress', 'resolved', 'all'],
          },
          owner: {
            type: 'string',
            description: 'Full or partial name of the issue owner.',
          },
          ...pagination,
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_community_stats',
      description:
        'Return exact totals for accessible community members, issues, and tasks, including status counts and unassigned unfinished tasks. Read-only.',
      parameters: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'take_task',
      description:
        'Assign a task nobody holds to the member. The member confirms first.',
      parameters: {
        type: 'object',
        properties: {
          task_id: taskId,
        },
        required: ['task_id'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_my_task_status',
      description:
        'Change the status of a task the member holds. The member confirms first.',
      parameters: {
        type: 'object',
        properties: {
          task_id: taskId,
          status: {
            type: 'string',
            enum: ['todo', 'doing', 'done'],
          },
        },
        required: ['task_id', 'status'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_comment',
      description:
        'Post a comment on any task as the member. The member confirms first.',
      parameters: {
        type: 'object',
        properties: {
          task_id: taskId,
          text: {
            type: 'string',
            maxLength: 2000,
          },
        },
        required: ['task_id', 'text'],
        additionalProperties: false,
      },
    },
  },
];

export const TOOL_NAMES = new Set(
  TOOLS.map((t) => t.function.name)
);
