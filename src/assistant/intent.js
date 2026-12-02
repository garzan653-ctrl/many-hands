import nlp from 'compromise';

const ENTITY_WORDS = {
  members: [
    'member', 'person', 'people', 'user',
    'volunteer', 'participant', 'individual',
    'community member', 'everybody', 'everyone'
  ],

  tasks: [
    'task', 'assignment', 'job', 'work',
    'duty', 'responsibility', 'activity',
    'chore', 'obligation', 'workload'
  ],

  issues: [
    'issue', 'project', 'initiative',
    'event', 'problem', 'concern'
  ]
};

const LIST_WORDS = [
  'show', 'list', 'display', 'name',
  'give', 'find', 'retrieve', 'provide',
  'present', 'see', 'view', 'get',
  'tell', 'identify', 'search'
];

const COUNT_WORDS = [
  'count', 'number', 'total', 'quantity'
];

const MODIFY_WORDS = [
  'delete', 'remove', 'create', 'update',
  'change', 'assign', 'reassign', 'mark',
  'edit', 'cancel', 'undo', 'take',
  'claim', 'add', 'comment', 'complete',
  'finish', 'resolve'
];

const RANK_WORDS = [
  'most', 'least', 'fewest', 'highest',
  'lowest', 'busiest', 'largest',
  'smallest'
];

function normalize(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[?.!,;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function singularize(word) {
  if (word === 'people') return 'person';
  if (word === 'persons') return 'person';

  if (word.endsWith('ies')) {
    return word.slice(0, -3) + 'y';
  }

  if (word.endsWith('s') && word.length > 3) {
    return word.slice(0, -1);
  }

  return word;
}

function containsPhrase(text, phrase) {
  return ` ${text} `.includes(` ${phrase} `);
}

export function interpretIntent(input) {
  const text = normalize(input);

  const nouns = normalize(
    nlp(text).nouns().toSingular().out('text')
  );

  const verbs = normalize(
    nlp(text).verbs().toInfinitive().out('text')
  );

  const words = text.split(' ').filter(Boolean);

  const normalizedWords = words.map(
    singularize
  );

  const combined = [
    text,
    nouns,
    normalizedWords.join(' ')
  ].join(' ');

  const entities = Object.entries(ENTITY_WORDS)
    .filter(([entity, aliases]) =>
      aliases.some((alias) =>
        containsPhrase(combined, alias)
      )
    )
    .map(([entity]) => entity);

  const commandText = text
    .replace(
      /^(please|can you|could you|would you|will you|i want you to|i need you to)\s+/,
      ''
    )
    .replace(/^please\s+/, '');

  const firstWord = commandText.split(' ')[0];

  const hasModificationWord =
    MODIFY_WORDS.some((word) =>
      containsPhrase(text, word)
    );

  const isQuestion =
    /^(who|what|which|where|when|how|does|do|did|is|are|has|have)\b/.test(commandText);

  let intent = 'unknown';

  if (MODIFY_WORDS.includes(firstWord)) {
    intent = 'modify';
  } else if (
    hasModificationWord &&
    !isQuestion &&
    !LIST_WORDS.includes(firstWord)
  ) {
    intent = 'unknown';
  } else if (
    RANK_WORDS.some((word) =>
      containsPhrase(text, word)
    )
  ) {
    intent = 'rank';
  } else if (
    containsPhrase(text, 'how many') ||
    COUNT_WORDS.some((word) =>
      containsPhrase(text, word)
    )
  ) {
    intent = 'count';
  } else if (
    LIST_WORDS.includes(firstWord) ||
    isQuestion
  ) {
    intent = 'list';
  }

  const unfinished =
    /\b(unfinished|incomplete|remaining|pending|not completed|not finished|not done|haven't completed|hasn't completed|outstanding)\b/.test(text);

  const filters = {
    all:
      /\b(all|every|everyone|everybody|each|entire)\b/.test(text),

    mine:
      /\b(my|mine|myself|assigned to me)\b/.test(text),

    unassigned:
      /\b(unassigned|unclaimed|needs someone|no one assigned|nobody assigned|needs volunteers)\b/.test(text),

    unfinished,

    completed:
      !unfinished &&
      /\b(completed|finished|done)\b/.test(text),

    inProgress:
      /\b(in progress|doing|underway)\b/.test(text),

    todo:
      /\b(to do|todo|not started)\b/.test(text),

    open:
      /\bopen\b/.test(text),

    resolved:
      /\b(resolved|closed)\b/.test(text)
  };

  return {
    text,
    nouns,
    verbs,
    normalizedWords,
    intent,
    entities,
    filters
  };
}