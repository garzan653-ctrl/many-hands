export class ChatError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

const STATUS_CODES = {
  400: 'chat/invalid-request',
  401: 'chat/unauthorized',
  402: 'chat/provider-credit',
  403: 'chat/unauthorized',
  429: 'chat/rate-limited',
  500: 'chat/server-error',
  502: 'chat/upstream',
  503: 'chat/provider-unavailable',
  504: 'chat/timeout',
};

const IDLE_TIMEOUT_MS = 60000;

// Read complete SSE lines.
export function parseSSE(buffer, onRest) {
  const lines = buffer.split('\n');

  onRest(lines.pop());

  const events = [];

  for (const raw of lines) {
    const line = raw.trim();

    if (!line.startsWith('data:')) continue;

    const data = line.slice(5).trim();

    if (data === '[DONE]') break;

    let event;

    try {
      event = JSON.parse(data);
    } catch {
      continue;
    }

    if (event.error) {
      const code = Number(event.error.code);

      console.error(
        'AI streaming error code:',
        code || 'unknown'
      );

      if (code === 429) {
        throw new ChatError('chat/provider-limited');
      }

      if (code === 402) {
        throw new ChatError('chat/provider-credit');
      }

      if (code === 503) {
        throw new ChatError('chat/provider-unavailable');
      }

      throw new ChatError('chat/upstream');
    }

    const delta = event.choices?.[0]?.delta;

    if (delta) events.push(delta);
  }

  return events;
}

// Returns the assistant response and tool calls.
export async function streamChat({
  endpoint,
  token,
  messages,
  signal,
  onText
}) {
  const inner = new AbortController();

  let timedOut = false;
  let timer;

  const arm = () => {
    clearTimeout(timer);

    timer = setTimeout(() => {
      timedOut = true;
      inner.abort();
    }, IDLE_TIMEOUT_MS);
  };

  const forward = () => inner.abort();

  signal.addEventListener('abort', forward);

  if (signal.aborted) {
    inner.abort();
  }

  arm();

  let content = '';
  const calls = [];

  try {
    const response = await fetch(endpoint, {
      method: 'POST',

      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },

      body: JSON.stringify({ messages }),

      signal: inner.signal,
    });

    arm();

    if (!response.ok) {
      const details = await response.json()
        .catch(() => ({}));

      const reason =
        typeof details.error === 'string'
          ? details.error
          : '';

      console.error('AI HTTP error:', {
        status: response.status,
        retryAfter: response.headers.get('Retry-After'),
      });

      if (response.status === 429) {
        if (reason === 'Too many requests') {
          throw new ChatError('chat/rate-limited');
        }

        throw new ChatError('chat/provider-limited');
      }

      throw new ChatError(
        STATUS_CODES[response.status] ||
        'chat/unavailable'
      );
    }

    if (!response.body) {
      throw new ChatError('chat/unavailable');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    let buffer = '';

    const processBuffer = () => {
      const events = parseSSE(
        buffer,
        (rest) => {
          buffer = rest;
        }
      );

      for (const delta of events) {
        if (delta.content) {
          content += delta.content;
          onText(content);
        }

        for (const part of delta.tool_calls || []) {
          const i = part.index ?? calls.length;

          calls[i] ||= {
            id: '',
            name: '',
            arguments: ''
          };

          if (part.id) {
            calls[i].id = part.id;
          }

          if (part.function?.name) {
            calls[i].name += part.function.name;
          }

          if (part.function?.arguments) {
            calls[i].arguments +=
              part.function.arguments;
          }
        }
      }
    };

    try {
      for (;;) {
        const { done, value } = await reader.read();

        if (done) break;

        arm();

        buffer += decoder.decode(value, {
          stream: true
        });

        processBuffer();
      }

      // Process any remaining data.
      buffer += decoder.decode();

      if (buffer.trim()) {
        buffer += '\n';
        processBuffer();
      }
    } finally {
      reader.releaseLock();
    }

  } catch (error) {
    if (timedOut) {
      throw new ChatError('chat/timeout');
    }

    if (signal.aborted) {
      throw new ChatError('chat/stopped');
    }

    if (error instanceof ChatError) {
      throw error;
    }

    console.error(
      'AI connection failure:',
      error?.name || 'Unknown error'
    );

    throw new ChatError(
      navigator.onLine === false
        ? 'app/offline'
        : 'chat/unavailable'
    );

  } finally {
    inner.abort();

    clearTimeout(timer);

    signal.removeEventListener(
      'abort',
      forward
    );
  }

  const toolCalls = calls
    .filter(Boolean)
    .map((c, i) => ({
      ...c,
      id: c.id || `call_${Date.now()}_${i}`
    }));

  return {
    content,
    toolCalls
  };
}