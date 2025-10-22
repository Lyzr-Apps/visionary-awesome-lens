'use client';

import { useState, useRef, useEffect } from 'react';
import { Send, MessageCircle, Loader, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import parseLLMJson from '@/utils/jsonParser';

interface Message {
  id: string;
  role: 'user' | 'bot';
  content: string;
  timestamp: Date;
  confidence?: number;
  sources?: Array<{ title?: string; url?: string; content?: string }>;
  metadata?: Record<string, unknown>;
  isError?: boolean;
}

interface AgentResponse {
  response?: string;
  confidence?: number;
  sources?: Array<{ title?: string; url?: string; content?: string }>;
  session_context?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

const AGENT_ID = '68f9277ca39d463331e00bb4';
const API_KEY = 'sk-default-obhGvAo6gG9YT9tu6ChjyXLqnw7TxSGY';
const API_ENDPOINT = 'https://agent-prod.studio.lyzr.ai/v3/inference/chat/';

function generateRandomId(): string {
  return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
}

function ChatBubble({ message }: { message: Message }) {
  const isUser = message.role === 'user';

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'} mb-4 animate-fade-in`}>
      <div
        className={`max-w-xs lg:max-w-md xl:max-w-lg px-4 py-3 rounded-lg ${
          isUser
            ? 'bg-blue-600 text-white rounded-br-none'
            : message.isError
              ? 'bg-red-50 text-red-900 border border-red-200 rounded-bl-none'
              : 'bg-gray-100 text-gray-900 rounded-bl-none'
        }`}
      >
        <p className="text-sm md:text-base break-words">{message.content}</p>

        {!isUser && message.confidence !== undefined && (
          <div className="mt-2 text-xs opacity-70">
            <p>Confidence: {(message.confidence * 100).toFixed(0)}%</p>
          </div>
        )}

        {!isUser && message.sources && message.sources.length > 0 && (
          <div className="mt-2 text-xs opacity-70 border-t border-current pt-2">
            <p className="font-semibold mb-1">Sources:</p>
            <ul className="space-y-1">
              {message.sources.map((source, idx) => (
                <li key={idx} className="truncate">
                  {source.title || source.url || 'Source ' + (idx + 1)}
                </li>
              ))}
            </ul>
          </div>
        )}

        <p className="text-xs opacity-60 mt-2">{message.timestamp.toLocaleTimeString()}</p>
      </div>
    </div>
  );
}

function LoadingBubble() {
  return (
    <div className="flex justify-start mb-4">
      <div className="max-w-xs lg:max-w-md xl:max-w-lg px-4 py-3 rounded-lg bg-gray-100 text-gray-900 rounded-bl-none flex items-center gap-2">
        <Loader className="w-4 h-4 animate-spin" />
        <span className="text-sm">Searching knowledge base...</span>
      </div>
    </div>
  );
}

function App() {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: generateRandomId(),
      role: 'bot',
      content: '👋 Welcome to Knowledge Chat! Ask me anything about our knowledge base.',
      timestamp: new Date(),
      confidence: 1,
    },
  ]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [sessionId] = useState(generateRandomId());
  const [userId] = useState(`user-${generateRandomId()}@kb.chat`);
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);

  // Auto-scroll to bottom
  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  async function callAgent(userMessage: string): Promise<AgentResponse | null> {
    try {
      const response = await fetch(API_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': API_KEY,
        },
        body: JSON.stringify({
          user_id: userId,
          agent_id: AGENT_ID,
          session_id: sessionId,
          message: userMessage,
        }),
      });

      if (!response.ok) {
        throw new Error(`Agent API error: ${response.statusText}`);
      }

      const data = await response.json();
      console.log('Agent response:', data);

      // Parse response - agent might wrap it in a response field
      if (data.response) {
        // If response is a string, try to parse it as JSON
        if (typeof data.response === 'string') {
          const parsed = parseLLMJson(data.response, { attemptFix: true, allowPartial: false });
          if (parsed && typeof parsed === 'object' && 'response' in parsed) {
            return parsed as AgentResponse;
          }
          // If it's just a string response, return it wrapped
          return {
            response: data.response,
            confidence: data.confidence ?? 0.5,
            sources: data.sources ?? [],
            metadata: data.metadata,
          };
        }
        // If response is already an object, use it
        if (typeof data.response === 'object') {
          return data.response as AgentResponse;
        }
      }

      return data as AgentResponse;
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Unknown error occurred';
      console.error('Agent call failed:', errorMsg);
      throw err;
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!inputValue.trim()) return;

    // Add user message
    const userMessage: Message = {
      id: generateRandomId(),
      role: 'user',
      content: inputValue,
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInputValue('');
    setIsLoading(true);
    setError(null);

    try {
      const agentResponse = await callAgent(inputValue);

      if (!agentResponse) {
        throw new Error('No response from agent');
      }

      const botMessage: Message = {
        id: generateRandomId(),
        role: 'bot',
        content:
          agentResponse.response || "Sorry, I couldn't find an answer to this question.",
        timestamp: new Date(),
        confidence: agentResponse.confidence ?? 0,
        sources: agentResponse.sources ?? [],
        metadata: agentResponse.metadata,
        isError: agentResponse.confidence === 0,
      };

      setMessages((prev) => [...prev, botMessage]);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to get response';
      setError(errorMsg);

      const errorMessage: Message = {
        id: generateRandomId(),
        role: 'bot',
        content: "Sorry, I couldn't find an answer to this question.",
        timestamp: new Date(),
        confidence: 0,
        isError: true,
      };

      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 p-4">
      <div className="max-w-2xl mx-auto h-screen flex flex-col">
        {/* Header */}
        <div className="bg-white rounded-t-lg border-b border-gray-200 p-4 md:p-6 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="bg-blue-600 rounded-full p-2">
              <MessageCircle className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-2xl md:text-3xl font-bold text-gray-900">
                Knowledge Chat
              </h1>
              <p className="text-xs md:text-sm text-gray-600">AI-powered knowledge base assistant</p>
            </div>
          </div>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="bg-white px-4 md:px-6 pt-4 md:pt-6">
            <Alert className="bg-red-50 border-red-200">
              <AlertCircle className="h-4 w-4 text-red-600" />
              <AlertDescription className="text-red-800 text-sm">{error}</AlertDescription>
            </Alert>
          </div>
        )}

        {/* Chat Area */}
        <div className="flex-1 bg-white overflow-y-auto p-4 md:p-6 space-y-4">
          {messages.map((message) => (
            <ChatBubble key={message.id} message={message} />
          ))}
          {isLoading && <LoadingBubble />}
          <div ref={scrollEndRef} />
        </div>

        {/* Input Area */}
        <div className="bg-white rounded-b-lg border-t border-gray-200 p-4 md:p-6 shadow-md">
          <form onSubmit={handleSubmit} className="flex gap-3">
            <Input
              type="text"
              placeholder="Ask me anything..."
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              disabled={isLoading}
              className="flex-1 text-sm md:text-base border-gray-300 focus:border-blue-500 focus:ring-blue-500"
              aria-label="Chat message input"
            />
            <Button
              type="submit"
              disabled={isLoading || !inputValue.trim()}
              className="bg-blue-600 hover:bg-blue-700 text-white rounded-full p-2 md:p-3 transition-all"
              aria-label="Send message"
            >
              <Send className="w-5 h-5" />
            </Button>
          </form>
        </div>
      </div>

      <style>{`
        @keyframes fade-in {
          from {
            opacity: 0;
            transform: translateY(10px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        .animate-fade-in {
          animation: fade-in 0.3s ease-out;
        }
      `}</style>
    </div>
  );
}

export default App;
