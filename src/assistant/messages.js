import { friendlyError } from '../lib/errors.js';

const CHAT_MESSAGES = {
  'chat/unauthorized':
    'Your sign-in expired. Try again, or log out and back in.',

  'chat/rate-limited':
    'You have reached the application request limit. Please try again later.',

  'chat/provider-limited':
    'The AI provider is busy or has reached its usage limit. Please try again later.',

  'chat/provider-credit':
    'The AI provider has insufficient available credits.',

  'chat/provider-unavailable':
    'The AI model is temporarily unavailable. Please try again later.',

  'chat/invalid-request':
    'The AI request could not be processed. Try starting a new chat.',

  'chat/server-error':
    'The AI server encountered an internal error. Please try again later.',

  'chat/timeout':
    'The assistant took too long to respond. Please try again.',

  'chat/unavailable':
    'The assistant could not connect to its server. Check your connection and try again.',

  'chat/upstream':
    'The AI provider encountered an error while processing your request.',

  'app/offline':
    'You are offline. Reconnect to the internet to use the assistant.',
};

export const chatError = (error) =>
  CHAT_MESSAGES[error?.code] || friendlyError(error);