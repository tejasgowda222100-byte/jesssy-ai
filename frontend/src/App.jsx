import React, { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { supabase } from "./supabaseClient";
import "./App.css";

const API_URL = (
  import.meta.env.VITE_API_URL || "https://jesssy-ai.onrender.com"
).replace(/\/+$/, "");

const CHAT_STREAM_URL = `${API_URL}/api/chat/stream`;
const MAX_HISTORY_MESSAGES = 10;
const MARKDOWN_PLUGINS = [remarkGfm];

const GUEST_STORAGE_KEY = "jessy_ai_guest_chats_v1";
const GUEST_MODE_KEY = "jessy_ai_guest_mode_v1";

function makeId() {
  return crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function CodeBlock({ language, children }) {
  const [copied, setCopied] = useState(false);
  const code = String(children).replace(/\n$/, "");

  async function handleCopy() {
    const success = await copyText(code);
    if (success) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    }
  }

  return (
    <div className="code-card">
      <div className="code-toolbar">
        <span>{language || "CODE"}</span>
        <button type="button" onClick={handleCopy}>
          {copied ? "Copied!" : "Copy code"}
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}

function FormattedMessage({ content }) {
  return (
    <ReactMarkdown
      remarkPlugins={MARKDOWN_PLUGINS}
      components={{
        pre({ children }) {
          return <>{children}</>;
        },
        code({ className, children, ...props }) {
          const match = /language-([\w-]+)/.exec(className || "");

          if (match) {
            return (
              <CodeBlock language={match[1]}>
                {children}
              </CodeBlock>
            );
          }

          return (
            <code className={className} {...props}>
              {children}
            </code>
          );
        },
      }}
    >
      {content || ""}
    </ReactMarkdown>
  );
}

function AuthScreen({ onGuest }) {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function handleAuth(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    setLoading(true);

    try {
      const cleanEmail = email.trim();

      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
        });

        if (error) throw error;

        setNotice(
          data.session
            ? "Your account has been created."
            : "Account created. Check your email to confirm your account."
        );
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });

        if (error) throw error;
      }
    } catch (err) {
      setError(err.message || "Authentication failed.");
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleSignIn() {
    setError("");
    setNotice("");
    setLoading(true);

    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: window.location.origin,
          queryParams: { prompt: "select_account" },
        },
      });

      if (error) throw error;
    } catch (err) {
      setError(err.message || "Google sign-in failed.");
      setLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="brand-orb auth-orb">
          <span>J</span>
        </div>

        <h1>JESSY AI</h1>
        <p className="auth-subtitle">UBINTZE TECHNOLOGIES</p>

        <h2>{mode === "login" ? "Welcome back" : "Create your account"}</h2>
        <p className="auth-description">
          {mode === "login"
            ? "Sign in to continue to your AI assistant."
            : "Create an account to start using JESSY AI."}
        </p>

        {error && <p className="auth-error">{error}</p>}
        {notice && <p className="auth-notice">{notice}</p>}

        <button
          type="button"
          className="google-signin-button"
          onClick={handleGoogleSignIn}
          disabled={loading}
        >
          {loading ? "Please wait..." : "Continue with Google"}
        </button>

        <div className="auth-divider"><span>OR</span></div>

        <form onSubmit={handleAuth} className="auth-form">
          <label htmlFor="auth-email">Email address</label>
          <input
            id="auth-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            required
          />

          <label htmlFor="auth-password">Password</label>
          <input
            id="auth-password"
            type="password"
            autoComplete={
              mode === "login" ? "current-password" : "new-password"
            }
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="At least 6 characters"
            minLength={6}
            required
          />

          <button type="submit" disabled={loading}>
            {loading
              ? "Please wait..."
              : mode === "login"
                ? "Sign In"
                : "Create Account"}
          </button>
        </form>

        <p className="auth-switch">
          {mode === "login"
            ? "Don't have an account?"
            : "Already have an account?"}{" "}
          <button
            type="button"
            onClick={() => {
              setMode(mode === "login" ? "signup" : "login");
              setError("");
              setNotice("");
            }}
          >
            {mode === "login" ? "Sign up" : "Sign in"}
          </button>
        </p>

        <button
          type="button"
          className="guest-mode-button"
          onClick={onGuest}
          disabled={loading}
        >
          Continue as Guest
        </button>

        <p className="auth-description guest-note">
          Guest conversations are saved only in this browser.
        </p>

        <footer>JESSY AI by UBINTZE TECHNOLOGIES</footer>
      </section>
    </main>
  );
}

export default function App() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [guestMode, setGuestMode] = useState(false);

  const [chats, setChats] = useState([]);
  const [activeChatId, setActiveChatId] = useState(null);
  const [input, setInput] = useState("");

  const [loading, setLoading] = useState(false);
  const [chatLoading, setChatLoading] = useState(false);
  const [cloudError, setCloudError] = useState("");
  const [streamingText, setStreamingText] = useState("");

  const [searchQuery, setSearchQuery] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [copiedMessage, setCopiedMessage] = useState(null);

  const authEventReceived = useRef(false);
  const userIdRef = useRef(null);
  const recognitionRef = useRef(null);
  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);

  const user = session?.user;

  // Restore Supabase authentication.
  useEffect(() => {
    let mounted = true;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      authEventReceived.current = true;

      if (mounted) {
        setSession(newSession);

        if (newSession) {
          setGuestMode(false);
          localStorage.removeItem(GUEST_MODE_KEY);
        }
      }
    });

    async function restoreSession() {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;

        if (mounted && !authEventReceived.current) {
          const restoredSession = data?.session ?? null;
          setSession(restoredSession);

          if (!restoredSession) {
            setGuestMode(
              localStorage.getItem(GUEST_MODE_KEY) === "true"
            );
          }
        }
      } catch (error) {
        console.error("JESSY session restoration error:", error);

        if (mounted) {
          setSession(null);
          setGuestMode(
            localStorage.getItem(GUEST_MODE_KEY) === "true"
          );
        }
      } finally {
        if (mounted) setAuthLoading(false);
      }
    }

    restoreSession();

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // Reset private state when the account changes.
  useEffect(() => {
    const currentUserId = user?.id ?? null;

    if (userIdRef.current !== currentUserId) {
      userIdRef.current = currentUserId;
      setChats([]);
      setActiveChatId(null);
      setInput("");
      setStreamingText("");
      setCloudError("");
    }
  }, [user?.id]);

  // Load signed-in user's conversations.
  useEffect(() => {
    if (!user?.id) {
      setChatLoading(false);
      return;
    }

    let cancelled = false;

    async function loadCloudChats() {
      setChatLoading(true);
      setCloudError("");

      try {
        const { data, error } = await supabase
          .from("chats")
          .select("id, user_id, title, messages, created_at, updated_at")
          .eq("user_id", user.id)
          .order("updated_at", { ascending: false });

        if (error) throw error;
        if (cancelled) return;

        const formattedChats = (data || []).map((chat) => ({
          ...chat,
          messages: Array.isArray(chat.messages) ? chat.messages : [],
        }));

        setChats(formattedChats);
        setActiveChatId((currentId) => {
          const existing = formattedChats.find(
            (chat) => chat.id === currentId
          );
          return existing?.id ?? formattedChats[0]?.id ?? null;
        });
      } catch (error) {
        if (!cancelled) {
          console.error("Cloud chat loading error:", error);
          setCloudError(
            "Unable to load cloud chat history: " + error.message
          );
        }
      } finally {
        if (!cancelled) setChatLoading(false);
      }
    }

    loadCloudChats();

    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  // Load guest conversations.
  useEffect(() => {
    if (!guestMode || user) return;

    try {
      const stored = localStorage.getItem(GUEST_STORAGE_KEY);
      const parsed = stored ? JSON.parse(stored) : [];
      const guestChats = Array.isArray(parsed) ? parsed : [];

      setChats(guestChats);
      setActiveChatId(guestChats[0]?.id ?? null);
    } catch (error) {
      console.error("Guest history loading error:", error);
      setChats([]);
      setActiveChatId(null);
    }
  }, [guestMode, user?.id]);

  // Save guest conversations locally.
  useEffect(() => {
    if (!guestMode || user) return;

    try {
      localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(chats));
    } catch (error) {
      console.error("Guest history save error:", error);
      setCloudError("Unable to save guest history in this browser.");
    }
  }, [chats, guestMode, user?.id]);

  const activeChat = useMemo(
    () => chats.find((chat) => chat.id === activeChatId) ?? null,
    [chats, activeChatId]
  );

  const messages = activeChat?.messages ?? [];

  const filteredChats = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return chats;

    return chats.filter((chat) => {
      const titleMatch = (chat.title || "").toLowerCase().includes(query);
      const messageMatch = (chat.messages || []).some((message) =>
        (message.content || "").toLowerCase().includes(query)
      );
      return titleMatch || messageMatch;
    });
  }, [chats, searchQuery]);

  // Keep the latest response visible.
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingText]);

  function enterGuestMode() {
    setSession(null);
    setGuestMode(true);
    localStorage.setItem(GUEST_MODE_KEY, "true");
    setCloudError("");
    setInput("");
  }

  async function saveCloudChat(chat) {
    if (!user?.id) throw new Error("You must sign in first.");

    const row = {
      id: chat.id,
      user_id: user.id,
      title: chat.title,
      messages: chat.messages,
      updated_at: new Date().toISOString(),
    };

    const { error } = await supabase
      .from("chats")
      .upsert(row, { onConflict: "id" });

    if (error) throw error;
  }

  function newChat() {
    if (loading || chatLoading) return;

    setActiveChatId(null);
    setInput("");
    setStreamingText("");
    setCloudError("");
    setSidebarOpen(false);
    textareaRef.current?.focus();
  }

  function openChat(id) {
    if (loading) return;

    setActiveChatId(id);
    setInput("");
    setStreamingText("");
    setCloudError("");
    setSidebarOpen(false);
  }

  function updateChat(id, newMessages) {
    setChats((previous) =>
      previous.map((chat) =>
        chat.id === id
          ? {
              ...chat,
              messages: newMessages,
              updated_at: new Date().toISOString(),
            }
          : chat
      )
    );
  }

  async function sendMessage() {
    if (
      !input.trim() ||
      loading ||
      (!user && !guestMode) ||
      chatLoading
    ) {
      return;
    }

    const text = input.trim();
    const userMessage = { role: "user", content: text };
    const previousMessages = [...messages];
    const updatedMessages = [...previousMessages, userMessage];

    let chatId = activeChatId;
    let chat;

    if (!chatId) {
      chatId = makeId();

      chat = {
        id: chatId,
        user_id: user?.id ?? null,
        title: text.length > 38 ? `${text.slice(0, 38)}...` : text,
        messages: updatedMessages,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      setChats((previous) => [chat, ...previous]);
      setActiveChatId(chatId);
    } else {
      chat = { ...activeChat, messages: updatedMessages };
      updateChat(chatId, updatedMessages);
    }

    setInput("");
    setLoading(true);
    setStreamingText("");
    setCloudError("");

    let aiReply = "";

    try {
      if (user) {
        await saveCloudChat(chat);
      }

      const response = await fetch(CHAT_STREAM_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/plain",
        },
        body: JSON.stringify({
          message: text,
          history: previousMessages
            .slice(-MAX_HISTORY_MESSAGES)
            .map((message) => ({
              role: message.role,
              content: message.content,
            })),
        }),
      });

      if (!response.ok) {
        const detail = await response.text();
        throw new Error(
          detail || `Server returned HTTP ${response.status}`
        );
      }

      if (!response.body) {
        throw new Error("Streaming is not supported by this response.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        aiReply += decoder.decode(value, { stream: true });
        setStreamingText(aiReply);
      }

      aiReply += decoder.decode();

      if (!aiReply.trim()) {
        throw new Error("JESSY returned an empty response.");
      }

      const finalMessages = [
        ...updatedMessages,
        { role: "assistant", content: aiReply.trim() },
      ];

      updateChat(chatId, finalMessages);
      setStreamingText("");

      if (user) {
        await saveCloudChat({ ...chat, messages: finalMessages });
      }
    } catch (error) {
      console.error("JESSY AI chat error:", error);

      const errorText = aiReply
        ? `${aiReply}\n\n*Connection interrupted. Please try again.*`
        : `Unable to complete your request. ${error.message}`;

      const finalMessages = [
        ...updatedMessages,
        { role: "assistant", content: errorText },
      ];

      updateChat(chatId, finalMessages);
      setStreamingText("");

      if (user) {
        try {
          await saveCloudChat({ ...chat, messages: finalMessages });
        } catch (saveError) {
          setCloudError(
            "Cloud save failed: " + saveError.message
          );
        }
      }
    } finally {
      setLoading(false);
      setStreamingText("");
    }
  }

  async function renameChat(id) {
    if (loading) return;

    const chat = chats.find((item) => item.id === id);
    if (!chat) return;

    const nextTitle = window.prompt("Enter a new conversation name:", chat.title);
    if (nextTitle === null) return;

    const cleanTitle = nextTitle.trim();
    if (!cleanTitle) return;

    const updatedChat = { ...chat, title: cleanTitle };

    setChats((previous) =>
      previous.map((item) => item.id === id ? updatedChat : item)
    );

    if (user?.id) {
      try {
        const { error } = await supabase
          .from("chats")
          .update({
            title: cleanTitle,
            updated_at: new Date().toISOString(),
          })
          .eq("id", id)
          .eq("user_id", user.id);

        if (error) throw error;
      } catch (error) {
        setCloudError("Unable to rename conversation: " + error.message);
      }
    }
  }

  async function deleteChat(id) {
    if (loading) return;

    if (user?.id) {
      const { error } = await supabase
        .from("chats")
        .delete()
        .eq("id", id)
        .eq("user_id", user.id);

      if (error) {
        setCloudError("Unable to delete chat: " + error.message);
        return;
      }
    }

    const remainingChats = chats.filter((chat) => chat.id !== id);
    setChats(remainingChats);

    if (activeChatId === id) {
      setActiveChatId(remainingChats[0]?.id ?? null);
      setInput("");
    }
  }

  async function deleteAllChats() {
    if (loading || chats.length === 0) return;

    if (!window.confirm("Are you sure you want to delete all conversations?")) {
      return;
    }

    if (user?.id) {
      const { error } = await supabase
        .from("chats")
        .delete()
        .eq("user_id", user.id);

      if (error) {
        setCloudError("Unable to delete conversations: " + error.message);
        return;
      }
    }

    setChats([]);
    setActiveChatId(null);
    setInput("");
    setStreamingText("");

    if (guestMode) {
      localStorage.removeItem(GUEST_STORAGE_KEY);
    }
  }

  async function signOut() {
    if (loading) return;

    if (guestMode) {
      setGuestMode(false);
      localStorage.removeItem(GUEST_MODE_KEY);
      setChats([]);
      setActiveChatId(null);
      setInput("");
      setStreamingText("");
      setCloudError("");
      return;
    }

    const { error } = await supabase.auth.signOut();

    if (error) {
      setCloudError("Sign out failed: " + error.message);
    }
  }

  async function copyMessage(content, key) {
    const success = await copyText(content);

    if (success) {
      setCopiedMessage(key);
      window.setTimeout(() => setCopiedMessage(null), 1500);
    } else {
      setCloudError("Could not copy. Please check your browser permissions.");
    }
  }

  function toggleVoiceInput() {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setCloudError(
        "Voice input is not supported in this browser. Try Chrome or Edge."
      );
      return;
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = navigator.language || "en-IN";
    recognition.continuous = false;
    recognition.interimResults = true;

    recognition.onstart = () => setListening(true);
    recognition.onend = () => setListening(false);
    recognition.onerror = () => {
      setListening(false);
      setCloudError("Voice input stopped. Please try again.");
    };

    recognition.onresult = (event) => {
      let transcript = "";

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        transcript += event.results[i][0].transcript;
      }

      setInput(transcript);
    };

    recognitionRef.current = recognition;
    recognition.start();
  }

  if (authLoading) {
    return <div className="auth-loading">Loading JESSY AI...</div>;
  }

  if (!session && !guestMode) {
    return <AuthScreen onGuest={enterGuestMode} />;
  }

  return (
    <div className="app">
      {sidebarOpen && (
        <button
          className="sidebar-backdrop"
          aria-label="Close sidebar"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside className={`sidebar ${sidebarOpen ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-orb"><span>J</span></div>
          <div className="brand-name">
            <strong>JESSY AI</strong>
            <small>INTELLIGENCE SYSTEM</small>
          </div>
          <button
            className="mobile-close"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close menu"
          >
            ×
          </button>
        </div>

        <button
          className="new-chat-button"
          onClick={newChat}
          disabled={loading || chatLoading}
        >
          <span>＋</span> New Chat
        </button>

        <div className="history-heading">
          <span>YOUR CONVERSATIONS</span>
          {chats.length > 0 && (
            <button
              className="delete-all-button"
              onClick={deleteAllChats}
              disabled={loading}
            >
              Clear all
            </button>
          )}
        </div>

        <div className="history-search">
          <span>⌕</span>
          <input
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search conversations"
            aria-label="Search conversations"
          />
          {searchQuery && (
            <button onClick={() => setSearchQuery("")} aria-label="Clear search">
              ×
            </button>
          )}
        </div>

        <div className="chat-history">
          {chatLoading && <p className="history-status">Loading chats...</p>}

          {!chatLoading && filteredChats.length === 0 && (
            <p className="history-status">
              {searchQuery ? "No matching conversations." : "No conversations yet."}
            </p>
          )}

          {filteredChats.map((chat) => (
            <div
              key={chat.id}
              className={`history-item ${activeChatId === chat.id ? "active" : ""}`}
            >
              <button
                className="history-open"
                onClick={() => openChat(chat.id)}
                title={chat.title}
                disabled={loading}
              >
                <span className="history-icon">◷</span>
                <span>{chat.title || "New conversation"}</span>
              </button>

              <div className="history-actions">
                <button
                  onClick={() => renameChat(chat.id)}
                  title="Rename conversation"
                  aria-label="Rename conversation"
                  disabled={loading}
                >
                  ✎
                </button>
                <button
                  onClick={() => deleteChat(chat.id)}
                  title="Delete conversation"
                  aria-label="Delete conversation"
                  disabled={loading}
                >
                  ×
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="sidebar-bottom">
          <div className="account-panel">
            <div className="account-avatar">
              {(guestMode ? "G" : user?.email?.[0] || "U").toUpperCase()}
            </div>
            <div className="account-details">
              <strong>{guestMode ? "Guest Mode" : "Your account"}</strong>
              <span>{guestMode ? "Local conversations" : user?.email}</span>
            </div>
          </div>

          <button className="signout-button" onClick={signOut} disabled={loading}>
            {guestMode ? "Exit Guest Mode" : "Sign Out"}
          </button>

          <div className="company-label">UBINTZE TECHNOLOGIES</div>
          <div className="founder-label">
            Founder: TEJAS GOWDA C
            <br />
            Co-Founder & CEO: BINDHUSHREE L
          </div>
        </div>
      </aside>

      <main className="chat-area">
        <header className="header">
          <div className="header-left">
            <button
              className="menu-button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
            >
              ☰
            </button>
            <div>
              <h3>JESSY AI <span>V4.2</span></h3>
              <div className="connection-status">
                <i /> AI ASSISTANT
              </div>
            </div>
          </div>

          <button className="header-new-chat" onClick={newChat} disabled={loading}>
            ＋ <span>New chat</span>
          </button>
        </header>

        {cloudError && (
          <div className="cloud-error">
            <span>{cloudError}</span>
            <button onClick={() => setCloudError("")}>×</button>
          </div>
        )}

        <div className="messages">
          {messages.length === 0 && !loading && (
            <div className="welcome">
              <div className="welcome-orb"><span>J</span></div>
              <div className="welcome-eyebrow">YOUR AI ASSISTANT</div>
              <h1>Think bigger.<br /><span>Ask JESSY.</span></h1>
              <p>Your AI. Your Ideas. Your Future.</p>
              <div className="welcome-prompts">
                {[
                  "Help me write some code",
                  "Explain a difficult topic",
                  "Give me creative ideas",
                ].map((suggestion) => (
                  <button
                    key={suggestion}
                    onClick={() => setInput(suggestion)}
                  >
                    {suggestion} <span>↗</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((message, index) => {
            const messageKey = `${activeChatId}-${index}`;

            return (
              <article
                key={messageKey}
                className={`message ${message.role}`}
              >
                <div className="message-avatar">
                  {message.role === "user" ? "Y" : "J"}
                </div>

                <div className="message-body">
                  <div className="message-topline">
                    <strong>
                      {message.role === "user" ? "You" : "JESSY AI"}
                    </strong>
                  </div>

                  <div className="message-content">
                    <FormattedMessage content={message.content} />
                  </div>

                  <div className="message-actions">
                    <button
                      onClick={() => copyMessage(message.content || "", messageKey)}
                    >
                      {copiedMessage === messageKey ? "Copied!" : "Copy"}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}

          {loading && (
            <article className="message assistant">
              <div className="message-avatar">J</div>
              <div className="message-body">
                <div className="message-topline"><strong>JESSY AI</strong></div>
                {streamingText ? (
                  <div className="message-content">
                    <FormattedMessage content={streamingText} />
                  </div>
                ) : (
                  <div className="thinking-indicator">
                    <span /><span /><span />
                    <small>JESSY is thinking...</small>
                  </div>
                )}
              </div>
            </article>
          )}

          <div ref={messagesEndRef} />
        </div>

        <div className="composer-wrap">
          <div className="input-area">
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  sendMessage();
                }
              }}
              placeholder="Message JESSY AI..."
              rows={1}
              disabled={loading || chatLoading}
            />

            <div className="composer-actions">
              <div className="composer-hint">
                <span>↵</span> Send · Shift + Enter for a new line
              </div>

              <div className="composer-buttons">
                <button
                  type="button"
                  className={`voice-button ${listening ? "listening" : ""}`}
                  onClick={toggleVoiceInput}
                  title="Voice input"
                  aria-label="Voice input"
                  disabled={loading}
                >
                  {listening ? "●" : "🎙"}
                </button>

                <button
                  type="button"
                  className="send-button"
                  onClick={sendMessage}
                  disabled={loading || !input.trim() || chatLoading}
                  aria-label="Send message"
                >
                  {loading ? "…" : "↑"}
                </button>
              </div>
            </div>
          </div>

          <p className="composer-disclaimer">
            JESSY AI can make mistakes. Check important information.
          </p>
        </div>

        <footer>JESSY AI · UBINTZE TECHNOLOGIES</footer>
      </main>
    </div>
  );
}
.google-signin-button {
  width: 100%;
  min-height: 48px;
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 12px;
  background: #ffffff;
  color: #202124;
  border: 1px solid #dadce0;
  border-radius: 12px;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
  margin: 20px 0 16px;
}

.google-signin-button:hover {
  background: #f5f5f5;
}

.google-signin-button:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.auth-divider {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 12px 0 20px;
  color: #999;
  font-size: 12px;
}

.auth-divider::before,
.auth-divider::after {
  content: "";
  flex: 1;
  height: 1px;
  background: #444;
}
