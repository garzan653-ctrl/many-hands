import { runReadTool } from './tools.js';
import { interpretIntent } from './intent.js';

function normalize(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[?.!,;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function contains(text, value) {
  const term = normalize(value);

  if (!term) return false;

  const escaped = term.replace(
    /[.*+?^${}()|[\]\\]/g,
    '\\$&'
  );

  return new RegExp(
    `(?:^|\\W)${escaped}(?:$|\\W)`,
    'i'
  ).test(text);
}

function formatResults(rows, label, formatter, countOnly = false) {
  if (countOnly) {
    return `**Local search:** ${rows.length} matching ${label}.`;
  }

  if (!rows.length) {
    return `**Local search:** No matching ${label} found.`;
  }

  return [
    `**Local search: ${rows.length} matching ${label}**`,
    '',
    ...rows.map(row => `- ${formatter(row)}`)
  ].join('\n');
}

function communityStats(ctx) {
  const stats = runReadTool(
    'get_community_stats',
    {},
    ctx
  );

  return [
    '**Community statistics**',
    '',
    `- Total members: ${stats.total_members}`,
    `- Total issues: ${stats.total_issues}`,
    `- Total tasks: ${stats.total_tasks}`,
    '',
    '**Issues**',
    `- Open: ${stats.open_issues}`,
    `- In progress: ${stats.in_progress_issues}`,
    `- Resolved: ${stats.resolved_issues}`,
    '',
    '**Tasks**',
    `- To do: ${stats.todo_tasks}`,
    `- In progress: ${stats.in_progress_tasks}`,
    `- Completed: ${stats.completed_tasks}`,
    `- Unassigned and unfinished: ${stats.unassigned_tasks}`
  ].join('\n');
}

function findMembers(text, members) {
  const full = members.filter(member =>
    contains(text, member.name)
  );

  if (full.length) return full;

  return members.filter(member =>
    normalize(member.name)
      .split(' ')
      .some(part =>
        part.length >= 3 &&
        contains(text, part)
      )
  );
}

function findRecords(text, records) {
  return records.filter(record =>
    contains(text, record.title)
  );
}

function matchesStatus(record, filters, type) {
  if (type === 'tasks') {
    if (filters.unfinished) {
      return record.status !== 'done';
    }

    if (filters.completed) {
      return record.status === 'done';
    }

    if (filters.inProgress) {
      return record.status === 'doing';
    }

    if (filters.todo) {
      return record.status === 'todo';
    }

    if (filters.open) {
      return record.status !== 'done';
    }
  }

  if (type === 'issues') {
    if (filters.unfinished) {
      return record.status !== 'resolved';
    }

    if (filters.resolved || filters.completed) {
      return record.status === 'resolved';
    }

    if (filters.inProgress) {
      return record.status === 'in_progress';
    }

    if (filters.open) {
      return record.status === 'open';
    }
  }

  return true;
}

function memberSummary(member, tasks, issues) {
  const assigned = tasks.filter(task =>
    task.assigneeId === member.id
  );

  const completed = assigned.filter(task =>
    task.status === 'done'
  ).length;

  return {
    name: member.name,
    id: member.id,
    total: assigned.length,
    completed,
    unfinished: assigned.length - completed,
    doing: assigned.filter(task =>
      task.status === 'doing'
    ).length,
    owned: issues.filter(issue =>
      issue.ownerId === member.id
    ).length
  };
}

function formatMember(member) {
  return (
    `${member.name} — ` +
    `${member.total} assigned tasks, ` +
    `${member.completed} completed, ` +
    `${member.unfinished} unfinished, ` +
    `${member.owned} owned issues`
  );
}

export function localSearch(input, ctx) {
  if (
    !ctx?.uid ||
    !Array.isArray(ctx.members) ||
    !Array.isArray(ctx.issues) ||
    !Array.isArray(ctx.tasks)
  ) {
    return null;
  }

  const text = normalize(input);

  if (!text) return null;

  // Basic conversation.
  if (
    /^(hello|hi|hey|good morning|good afternoon|good evening)( there| assistant)?$/.test(text)
  ) {
    return (
      'Hello! I am your Many Hands assistant. ' +
      'I can help you search members, issues, ' +
      'tasks, assignments, and community statistics. ' +
      'What would you like to know?'
    );
  }

  if (
    /^(thanks|thank you|thank you very much|great|awesome)$/.test(text)
  ) {
    return "You're welcome!";
  }

  if (
    /^(help|what can you do|how can you help me|what can i ask you)$/.test(text)
  ) {
    return [
      '**I can help you with:**',
      '',
      '- Searching community members.',
      '- Finding tasks and assignments.',
      '- Searching issues and their owners.',
      '- Finding completed or unfinished work.',
      '- Counting database records.',
      '- Ranking member workloads.',
      '- Finding tasks that need volunteers.',
      '',
      'Task modifications and comments use the online AI and require confirmation.'
    ].join('\n');
  }

  // Interpret the natural-language request.
  const interpretation = interpretIntent(input);

  const {
    intent,
    entities,
    filters
  } = interpretation;

  // Local search never modifies the database.
  if (intent === 'modify') {
    return null;
  }

  // Defer unsupported logical conditions.
  if (
    /\b(except|unless|between|before|after|yesterday|tomorrow|last week|next week|at least|at most|more than|less than|not assigned to|not owned by|compare|recommend|predict|why|at risk)\b/.test(text)
  ) {
    return null;
  }

  const wantsMembers = entities.includes('members');
  const wantsTasks = entities.includes('tasks');
  const wantsIssues = entities.includes('issues');

  const countOnly = intent === 'count';

  const wantsUnassigned =
    filters.unassigned ||
    /\b(needs? (a |some )?volunteers?|available tasks|without an assignee|needs help)\b/.test(text);

  const wantsMine =
    filters.mine ||
    /\b(do i have|am i assigned|belong to me)\b/.test(text);

  const issueById = new Map(
    ctx.issues.map(issue => [issue.id, issue])
  );

  const allTasks = ctx.tasks.filter(task =>
    issueById.has(task.issueId)
  );

  const mentionedMembers = findMembers(
    text,
    ctx.members
  );

  const mentionedIssues = findRecords(
    text,
    ctx.issues
  );

  const mentionedTasks = findRecords(
    text,
    allTasks
  );

  // Clarify ambiguous member names.
  if (mentionedMembers.length > 1) {
    return [
      'I found multiple matching members:',
      '',
      ...mentionedMembers.map(
        member => `- ${member.name}`
      ),
      '',
      'Please specify the full name.'
    ].join('\n');
  }

  const memberId = wantsMine
    ? ctx.uid
    : mentionedMembers[0]?.id;

  const district = text.match(
    /\b(north|south|east|west|central) district\b/
  )?.[0];

  const keyword = text.match(
    /\b(?:containing|about|related to|called|named|with the keyword)\s+(.+)$/
  )?.[1];

  const prefix = text.match(
    /\b(?:start(?:s|ing)? with|begin(?:s|ning)? with|first letter is|initial is)(?: the letter)? ([a-z])\b/
  )?.[1];

  const summaries = ctx.members.map(member =>
    memberSummary(member, allTasks, ctx.issues)
  );

  // Community statistics.
  if (
    /\b(community statistics|community stats|community overview|database totals|community totals|community summary)\b/.test(text) ||
    (
      wantsMembers &&
      wantsTasks &&
      wantsIssues &&
      !memberId &&
      !district &&
      !keyword &&
      !mentionedIssues.length &&
      !mentionedTasks.length &&
      !filters.completed &&
      !filters.unfinished &&
      !filters.inProgress &&
      !filters.open &&
      !filters.resolved &&
      !filters.todo &&
      !wantsUnassigned
    )
  ) {
    return communityStats(ctx);
  }

  // Do not guess the meaning of unknown requests.
  if (
    !['list', 'count', 'rank'].includes(intent)
  ) {
    return null;
  }

  // Member workload rankings.
  if (
    intent === 'rank' &&
    wantsTasks &&
    /\b(who|member|members|person|people|volunteer|volunteers)\b/.test(text)
  ) {
    if (memberId || district || keyword ||
        mentionedIssues.length || mentionedTasks.length) {
      return null;
    }

    let rows = [...summaries];

    const metric = filters.completed
      ? 'completed'
      : filters.unfinished
        ? 'unfinished'
        : filters.inProgress
          ? 'doing'
          : 'total';

    const ascending =
      /\b(least|fewest|lowest|smallest)\b/.test(text);

    rows.sort((a, b) =>
      ascending
        ? a[metric] - b[metric]
        : b[metric] - a[metric]
    );

    if (rows.length) {
      const best = rows[0][metric];

      rows = rows.filter(row =>
        row[metric] === best
      );
    }

    return formatResults(
      rows,
      'members',
      formatMember
    );
  }

  if (intent === 'rank') {
    return null;
  }

  // Members with completed or unfinished work.
  if (
    wantsTasks &&
    /\b(who|members|people|volunteers)\b/.test(text) &&
    /\b(completed|finished|done)\b/.test(text) &&
    !memberId &&
    !district &&
    !keyword &&
    !mentionedIssues.length &&
    !mentionedTasks.length
  ) {
    const none =
      /\b(no|zero|none|not|haven't|hasn't|never)\b/.test(text);

    const rows = summaries.filter(member =>
      none
        ? member.completed === 0
        : member.completed > 0
    );

    return formatResults(
      rows,
      'members',
      formatMember,
      countOnly
    );
  }

  // Member name prefixes.
  if (wantsMembers && prefix && !wantsTasks && !wantsIssues) {
    const rows = summaries.filter(member =>
      normalize(member.name).startsWith(prefix)
    );

    return formatResults(
      rows,
      'members',
      formatMember,
      countOnly
    );
  }

  // Determine whether a question concerns tasks.
  const taskIntent =
    wantsTasks ||
    wantsUnassigned ||
    mentionedTasks.length > 0 ||
    (
      memberId &&
      /\b(working on|responsible for|assigned|workload|responsibilities)\b/.test(text)
    );

  // Check for unknown named assignees.
  if (
    taskIntent &&
    !memberId &&
    /\b(assigned to|belonging to)\b/.test(text)
  ) {
    return null;
  }

  // Search tasks.
  if (taskIntent) {
    let rows = [...allTasks];

    if (memberId) {
      rows = rows.filter(task =>
        task.assigneeId === memberId
      );
    }

    if (wantsUnassigned) {
      rows = rows.filter(task =>
        !task.assigneeId &&
        task.status !== 'done'
      );
    }

    rows = rows.filter(task =>
      matchesStatus(task, filters, 'tasks')
    );

    if (mentionedIssues.length) {
      const ids = new Set(
        mentionedIssues.map(issue => issue.id)
      );

      rows = rows.filter(task =>
        ids.has(task.issueId)
      );
    }

    if (mentionedTasks.length) {
      const ids = new Set(
        mentionedTasks.map(task => task.id)
      );

      rows = rows.filter(task =>
        ids.has(task.id)
      );
    }

    if (district) {
      rows = rows.filter(task => {
        const issue = issueById.get(task.issueId);

        return normalize(
          `${issue?.title || ''} ${issue?.description || ''}`
        ).includes(district);
      });
    }

    if (keyword && !mentionedTasks.length) {
      rows = rows.filter(task =>
        normalize(
          `${task.title} ${task.description || ''}`
        ).includes(keyword)
      );
    }

    // Unrecognized conditions should use the online AI.
    if (
      /\b(due|overdue|deadline|priority|urgent|without|except|not|only)\b/.test(text) &&
      !filters.unfinished &&
      !wantsUnassigned
    ) {
      return null;
    }

    const labels = {
      todo: 'To do',
      doing: 'Doing',
      done: 'Done'
    };

    return formatResults(
      rows,
      'tasks',
      task => {
        const issue = issueById.get(task.issueId);

        const assignee = task.assigneeId
          ? ctx.nameOf(task.assigneeId)
          : 'Unassigned';

        return (
          `${task.title} — ` +
          `${issue?.title || 'Unknown issue'} | ` +
          `${labels[task.status] || task.status} | ` +
          `Assigned to: ${assignee}`
        );
      },
      countOnly
    );
  }

  // Search issues.
  if (wantsIssues || mentionedIssues.length) {
    let rows = [...ctx.issues];

    if (
      !memberId &&
      /\b(owned by|owner is|belonging to)\b/.test(text)
    ) {
      return null;
    }

    if (memberId) {
      rows = rows.filter(issue =>
        issue.ownerId === memberId
      );
    }

    rows = rows.filter(issue =>
      matchesStatus(issue, filters, 'issues')
    );

    if (mentionedIssues.length) {
      const ids = new Set(
        mentionedIssues.map(issue => issue.id)
      );

      rows = rows.filter(issue =>
        ids.has(issue.id)
      );
    }

    if (district) {
      rows = rows.filter(issue =>
        normalize(
          `${issue.title} ${issue.description || ''}`
        ).includes(district)
      );
    }

    if (keyword && !mentionedIssues.length) {
      rows = rows.filter(issue =>
        normalize(
          `${issue.title} ${issue.description || ''}`
        ).includes(keyword)
      );
    }

    return formatResults(
      rows,
      'issues',
      issue => {
        const tasks = allTasks.filter(task =>
          task.issueId === issue.id
        );

        const completed = tasks.filter(task =>
          task.status === 'done'
        ).length;

        const owner = issue.ownerId
          ? ctx.nameOf(issue.ownerId)
          : 'Unassigned';

        return (
          `${issue.title} — ${issue.status} | ` +
          `Owner: ${owner} | ` +
          `${tasks.length} tasks, ` +
          `${completed} completed`
        );
      },
      countOnly
    );
  }

  // Search members.
  if (
    wantsMembers ||
    memberId ||
    /\b(who is in our community|who belongs to our community)\b/.test(text)
  ) {
    let rows = [...summaries];

    if (memberId) {
      rows = rows.filter(member =>
        member.id === memberId
      );
    }

    if (keyword && !memberId) {
      rows = rows.filter(member =>
        normalize(member.name).includes(keyword)
      );
    }

    if (prefix) {
      rows = rows.filter(member =>
        normalize(member.name).startsWith(prefix)
      );
    }

    return formatResults(
      rows,
      'members',
      formatMember,
      countOnly
    );
  }

  // Unsupported requests continue to online AI.
  return null;
}