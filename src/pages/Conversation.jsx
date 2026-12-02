
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';
import { useData } from '../lib/data.jsx';
import {
  sendChatMessage,
  subscribeToConversation,
  subscribeToMessages
} from '../lib/chat.js';
import { friendlyError, useAction } from '../lib/errors.js';
import { Avatar, ErrorNote, formatWhen } from '../components/ui.jsx';
import { TopBar } from '../components/Layout.jsx';
import { MAX_CHAT_MESSAGE_LENGTH } from '../lib/chat-contract.js';

export default function Conversation() {
  const { conversationId } = useParams();
  const { user } = useAuth();
  const { nameOf } = useData();

  const [conversation, setConversation] = useState(undefined);
  const [messages, setMessages] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [draft, setDraft] = useState('');

  const [isListening, setIsListening] = useState(false);
  const [voiceError, setVoiceError] = useState('');

  const recognitionRef = useRef(null);
  const nativeListeningRef = useRef(false);
  const nativeResultPendingRef = useRef(false);
  const nativeTimerRef = useRef(null);

  const endRef = useRef(null);
  const { busy, error, run } = useAction();

  const appendTranscript = (transcript) => {
    if (!transcript.trim()) return;

    setDraft((previous) =>
      (
        previous.trimEnd() +
        (previous.trim() ? ' ' : '') +
        transcript.trim()
      ).slice(0, MAX_CHAT_MESSAGE_LENGTH)
    );
  };

  useEffect(() => {
    setConversation(undefined);
    setMessages(null);
    setLoadError('');

    const onError = (reason) => {
      console.error(reason);
      setLoadError(friendlyError(reason));
    };

    const stopConversation = subscribeToConversation(
      conversationId,
      setConversation,
      onError
    );

    const stopMessages = subscribeToMessages(
      conversationId,
      setMessages,
      onError
    );

    return () => {
      stopConversation();
      stopMessages();
    };
  }, [conversationId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'end'
    });
  }, [messages]);

  // Receive speech recognition events from Flutter.
  useEffect(() => {
    setIsListening(false);
    setVoiceError('');

    const finishNativeSpeech = () => {
      clearTimeout(nativeTimerRef.current);
      nativeListeningRef.current = false;
      nativeResultPendingRef.current = false;
      setIsListening(false);
    };

    const handleNativeSpeech = (event) => {
      const { type, value } = event.detail || {};

      if (
        !nativeListeningRef.current &&
        !nativeResultPendingRef.current
      ) {
        return;
      }

      if (type === 'final') {
        if (typeof value === 'string') {
          appendTranscript(value);
        }

        finishNativeSpeech();
      }

      if (type === 'status') {
        if (value === 'listening') {
          nativeListeningRef.current = true;
          setIsListening(true);
        }

        if (
          value === 'done' ||
          value === 'notListening'
        ) {
          nativeListeningRef.current = false;

          clearTimeout(nativeTimerRef.current);

          // Allow the final transcript to arrive.
          nativeTimerRef.current = setTimeout(() => {
            finishNativeSpeech();
          }, 1500);
        }
      }

      if (type === 'error') {
        finishNativeSpeech();

        const friendlyMessages = {
          error_no_match:
            'No speech was recognized. Please try again.',
          error_speech_timeout:
            'No speech was detected. Please try again.',
          error_audio:
            'Unable to access microphone audio.',
          error_network:
            'Speech recognition requires a working connection.',
          error_permission:
            'Please allow microphone access.',
          error_busy:
            'Speech recognition is busy. Please try again.'
        };

        setVoiceError(
          friendlyMessages[value] ||
          value ||
          'Voice recognition failed.'
        );
      }
    };

    window.addEventListener(
      'manyHandsSpeech',
      handleNativeSpeech
    );

    return () => {
      window.removeEventListener(
        'manyHandsSpeech',
        handleNativeSpeech
      );

      clearTimeout(nativeTimerRef.current);

      if (
        nativeListeningRef.current ||
        nativeResultPendingRef.current
      ) {
        window.NativeSpeech?.postMessage('cancel');
      }

      nativeListeningRef.current = false;
      nativeResultPendingRef.current = false;

      const recognition = recognitionRef.current;

      if (recognition) {
        recognitionRef.current = null;
        recognition.onresult = null;
        recognition.onerror = null;
        recognition.onend = null;
        recognition.abort();
      }
    };
  }, [conversationId]);

  // Start or stop voice-to-text.
  const toggleVoiceRecognition = () => {
    setVoiceError('');

    // Native Flutter speech recognition.
    if (
      window.NativeSpeech &&
      typeof window.NativeSpeech.postMessage === 'function'
    ) {
      try {
        if (
          nativeListeningRef.current ||
          nativeResultPendingRef.current
        ) {
          window.NativeSpeech.postMessage('stop');
          return;
        }

        nativeListeningRef.current = true;
        nativeResultPendingRef.current = true;
        setIsListening(true);

        // Recover if the native service never responds.
        clearTimeout(nativeTimerRef.current);

        nativeTimerRef.current = setTimeout(() => {
          window.NativeSpeech?.postMessage('cancel');
          nativeListeningRef.current = false;
          nativeResultPendingRef.current = false;
          setIsListening(false);
          setVoiceError(
            'Speech recognition timed out. Please try again.'
          );
        }, 60000);

        window.NativeSpeech.postMessage('start');
      } catch (err) {
        clearTimeout(nativeTimerRef.current);
        nativeListeningRef.current = false;
        nativeResultPendingRef.current = false;
        setIsListening(false);
        setVoiceError(
          'Unable to start native speech recognition.'
        );
      }

      return;
    }

    // Existing browser-based speech recognition.
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      return;
    }

    const SpeechRecognition =
      window.SpeechRecognition ||
      window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setVoiceError(
        'Voice-to-text is not supported by this browser.'
      );
      return;
    }

    const recognition = new SpeechRecognition();

    recognition.lang = 'en-US';
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onresult = (event) => {
      let transcript = '';

      for (
        let i = event.resultIndex;
        i < event.results.length;
        i++
      ) {
        if (event.results[i].isFinal) {
          transcript +=
            event.results[i][0].transcript + ' ';
        }
      }

      appendTranscript(transcript);
    };

    recognition.onerror = (event) => {
      setVoiceError(
        event.error === 'not-allowed'
          ? 'Please allow microphone access.'
          : 'Voice recognition error: ' + event.error
      );

      setIsListening(false);
      recognitionRef.current = null;
    };

    recognition.onend = () => {
      setIsListening(false);
      recognitionRef.current = null;
    };

    try {
      recognitionRef.current = recognition;
      recognition.start();
      setIsListening(true);
    } catch (err) {
      recognitionRef.current = null;
      setIsListening(false);
      setVoiceError(
        'Unable to start voice recognition.'
      );
    }
  };

  const otherId = conversation?.participantIds?.find(
    (id) => id !== user.uid
  );

  const otherName = otherId
    ? nameOf(otherId)
    : 'Community member';

  const post = (event) => {
    event.preventDefault();

    if (
      recognitionRef.current ||
      nativeListeningRef.current ||
      nativeResultPendingRef.current ||
      isListening
    ) {
      return;
    }

    run(async () => {
      await sendChatMessage(
        conversationId,
        user.uid,
        draft
      );

      setDraft('');
    });
  };

  if (loadError || conversation === null) {
    return (
      <>
        <TopBar>
          <Link
            to="/messages"
            className="topbar-back"
          >
            ‹ Messages
          </Link>
          Conversation
        </TopBar>

        <section className="hero">
          <h1 className="display-sm">
            This conversation isn’t available.
          </h1>

          <p className="muted">
            {loadError ||
              'It may have been removed or you may not be a participant.'}
          </p>

          <Link
            to="/messages"
            className="textlink"
          >
            Back to messages
          </Link>
        </section>
      </>
    );
  }

  return (
    <>
      <TopBar>
        <Link
          to="/messages"
          className="topbar-back"
        >
          ‹ Messages
        </Link>

        <span className="topbar-title">
          {conversation ? otherName : 'Conversation'}
        </span>
      </TopBar>

      <section
        className="band band-alt chat-band"
        aria-label={`Conversation with ${otherName}`}
      >
        <div className="band-inner chat-inner">
          {otherId && (
            <div className="chat-member">
              <Avatar
                id={otherId}
                name={otherName}
                size={40}
              />
              <strong>{otherName}</strong>
            </div>
          )}

          <div
            className="chat-log"
            role="log"
            aria-label="Chat history"
            aria-live="polite"
          >
            {messages === null ? (
              <p className="empty">
                Loading messages…
              </p>
            ) : messages.length ? (
              <ol className="chat-message-list">
                {messages.map((message) => {
                  const mine =
                    message.senderId === user.uid;

                  return (
                    <li
                      key={message.id}
                      className={`chat-message${mine ? ' mine' : ''}`}
                    >
                      <div className="chat-bubble">
                        <p>{message.text}</p>
                        <span>
                          {mine ? 'You' : otherName}
                          {' · '}
                          {formatWhen(message.createdAt)}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="empty">
                No messages yet. Send the first one.
              </p>
            )}

            <div ref={endRef} />
          </div>

          <form
            className="chat-compose"
            aria-label="Send a message"
            onSubmit={post}
          >
            <label
              className="sr-only"
              htmlFor="chat-draft"
            >
              Message
            </label>

            <textarea
              id="chat-draft"
              className="field"
              rows={2}
              required
              maxLength={MAX_CHAT_MESSAGE_LENGTH}
              placeholder={`Message ${otherName}`}
              value={draft}
              onChange={(event) =>
                setDraft(event.target.value)
              }
            />

            <button
              type="button"
              className="pill"
              onClick={toggleVoiceRecognition}
              disabled={busy || !conversation}
              aria-label={
                isListening
                  ? 'Stop listening'
                  : 'Start voice-to-text'
              }
              aria-pressed={isListening}
              title={
                isListening
                  ? 'Stop listening'
                  : 'Voice-to-text'
              }
              style={{
                backgroundColor: isListening
                  ? '#c0392b'
                  : undefined
              }}
            >
              {isListening ? '⏹ Stop' : '🎙️ Speak'}
            </button>

            <button
              type="submit"
              className="pill"
              disabled={
                busy ||
                isListening ||
                !conversation ||
                !draft.trim()
              }
            >
              Send
            </button>
          </form>

          {isListening && (
            <p
              role="status"
              style={{ color: '#16856a' }}
            >
              Listening... Speak your message.
            </p>
          )}

          <ErrorNote>{voiceError}</ErrorNote>
          <ErrorNote>{error}</ErrorNote>
        </div>
      </section>
    </>
  );
}
