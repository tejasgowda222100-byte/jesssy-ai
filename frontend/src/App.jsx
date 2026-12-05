
import React, { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { supabase } from "./supabaseClient";
import "./App.css";

// ==========================================
// JESSY AI V4.1 CONFIGURATION
// ==========================================

const API_URL = (
  import.meta.env.VITE_API_URL ||
  "https://jesssy-ai.onrender.com"
).replace(/\/+$/, "");

const CHAT_STREAM_URL = `${API_URL}/api/chat/stream`;
const MAX_HISTORY_MESSAGES = 10;
const MARKDOWN_PLUGINS = [remarkGfm];

// ==========================================
// AUTHENTICATION SCREEN
// ==========================================

function AuthScreen() {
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

        if (!data.session) {
          setNotice(
            "Account created! Please check your email to confirm your account before signing in."
          );
        } else {
          setNotice("Account created successfully!");
        }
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

  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="brand-orb auth-orb">
          <span>J</span>
        </div>

        <h1>JESSY AI</h1>

        <p className="auth-subtitle">
          UBINTZE TECHNOLOGIES
        </p>

        <h2>
          {mode === "login"
            ? "Welcome back"
            : "Create your account"}
        </h2>

        <p className="auth-description">
          {mode === "login"
            ? "Sign in to continue to your AI assistant."
            : "Create an account to start using JESSY AI."}
        </p>

        <form onSubmit={handleAuth} className="auth-form">
          <label htmlFor="auth-email">
            Email address
          </label>

          <input
            id="auth-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            required
          />

          <label htmlFor="auth-password">
            Password
          </label>

          <input
            id="auth-password"
            type="password"
            autoComplete={
              mode === "login"
                ? "current-password"
                : "new-password"
            }
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="At least 6 characters"
            minLength={6}
            required
          />

          {error && (
            <p className="auth-error">{error}</p>
          )}

          {notice && (
            <p className="auth-notice">{notice}</p>
          )}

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
            : "Already have an account?"}

          {" "}

          <button
            type="button"
            onClick={() => {
              setMode((current) =>
                current === "login" ? "signup" : "login"
              );
              setError("");
              setNotice("");
            }}
          >
            {mode === "login" ? "Sign up" : "Sign in"}
          </button>
        </p>

        <footer>
          JESSY AI by UBINTZE TECHNOLOGIES
        </footer>
      </section>
    </main>
  );
}

// ==========================================
// MAIN APPLICATION
// ==========================================

export default function App() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [chats, setChats] = useState([]);
  const [activeChatId, setActiveChatId] = useState(null);

  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [chatLoading, setChatLoading] = useState(false);

  const [cloudError, setCloudError] = useState("");
  const [streamingText, setStreamingText] = useState("");

  const authEventReceived = useRef(false);
  const userIdRef = useRef(null);

  const user = session?.user;

  // ========================================
  // RESTORE AUTHENTICATION SESSION
  // ========================================

  useEffect(() => {
    let mounted = true;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(
      (_event, newSession) => {
        authEventReceived.current = true;

        if (mounted) {
          setSession(newSession);
        }
      }
    );

    async function restoreSession() {
      try {
        const { data, error } =
          await supabase.auth.getSession();

        if (error) throw error;

        if (mounted && !authEventReceived.current) {
          setSession(data?.session ?? null);
        }
      } catch (error) {
        console.error(
          "JESSY session restoration error:",
          error
        );

        if (mounted) {
          setSession(null);
        }
      } finally {
        if (mounted) {
          setAuthLoading(false);
        }
      }
    }

    restoreSession();

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // ========================================
  // RESET USER-SPECIFIC STATE ON ACCOUNT CHANGE
  // ========================================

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

  // ========================================
  // LOAD USER CLOUD CONVERSATIONS
  // ========================================

  useEffect(() => {
    if (!user?.id) {
      setChats([]);
      setActiveChatId(null);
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
          .select(
            "id, user_id, title, messages, created_at, updated_at"
          )
          .eq("user_id", user.id)
          .order("updated_at", {
            ascending: false,
          });

        if (error) throw error;

        if (cancelled) return;

        const formattedChats = (data || []).map((chat) => ({
          ...chat,
          messages: Array.isArray(chat.messages)
            ? chat.messages
            : [],
        }));

        setChats(formattedChats);

        // IMPORTANT:
        // Restore the most recent conversation after refresh.

        setActiveChatId((currentId) => {
          const existingChat = formattedChats.find(
            (chat) => chat.id === currentId
          );

          return (
            existingChat?.id ??
            formattedChats[0]?.id ??
            null
          );
        });
      } catch (error) {
        if (!cancelled) {
          console.error(
            "Cloud chat loading error:",
            error
          );

          setCloudError(
            "Unable to load cloud chat history: " +
              error.message
          );
        }
      } finally {
        if (!cancelled) {
          setChatLoading(false);
        }
      }
    }

    loadCloudChats();

    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  // ========================================
  // ACTIVE CONVERSATION
  // ========================================

  const activeChat = useMemo(
    () =>
      chats.find(
        (chat) => chat.id === activeChatId
      ) ?? null,
    [chats, activeChatId]
  );

  const messages = activeChat?.messages ?? [];

  // ========================================
  // SAVE CONVERSATION TO SUPABASE
  // ========================================

  async function saveCloudChat(chat) {
    if (!user?.id) {
      throw new Error("You must sign in first.");
    }

    const row = {
      id: chat.id,
      user_id: user.id,
      title: chat.title,
      messages: chat.messages,
      updated_at: new Date().toISOString(),
    };

    const { error } = await supabase
      .from("chats")
      .upsert(row, {
        onConflict: "id",
      });

    if (error) {
      console.error("Cloud save error:", error);
      throw error;
    }
  }

  // ========================================
  // CREATE NEW CHAT
  // ========================================

  function newChat() {
    if (loading || chatLoading) return;

    setActiveChatId(null);
    setInput("");
    setStreamingText("");
    setCloudError("");
  }

  // ========================================
  // OPEN EXISTING CHAT
  // ========================================

  function openChat(id) {
    if (loading) return;

    setActiveChatId(id);
    setInput("");
    setStreamingText("");
    setCloudError("");
  }

  // ========================================
  // UPDATE CHAT MESSAGES
  // ========================================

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

  // ========================================
  // SEND MESSAGE + STREAMING AI RESPONSE
  // ========================================

  async function sendMessage() {
    if (
      !input.trim() ||
      loading ||
      !user ||
      chatLoading
    ) {
      return;
    }

    const text = input.trim();

    const userMessage = {
      role: "user",
      content: text,
    };

    const previousMessages = [...messages];

    const updatedMessages = [
      ...previousMessages,
      userMessage,
    ];

    let chatId = activeChatId;
    let chat;

    // Create a new conversation if required.

    if (!chatId) {
      chatId = crypto.randomUUID();

      chat = {
        id: chatId,
        user_id: user.id,
        title:
          text.length > 35
            ? text.slice(0, 35) + "..."
            : text,
        messages: updatedMessages,
      };

      setChats((previous) => [
        chat,
        ...previous,
      ]);

      setActiveChatId(chatId);
    } else {
      chat = {
        ...activeChat,
        messages: updatedMessages,
      };

      updateChat(chatId, updatedMessages);
    }

    setInput("");
    setLoading(true);
    setStreamingText("");
    setCloudError("");

    let aiReply = "";

    try {
      // Save the user message first.

      await saveCloudChat(chat);

      // ====================================
      // CONNECT TO JESSY AI BACKEND
      // ====================================

      const response = await fetch(
        CHAT_STREAM_URL,
        {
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
        }
      );

      // ====================================
      // HANDLE SERVER ERRORS
      // ====================================

      if (!response.ok) {
        let errorMessage = "JESSY AI server error.";

        try {
          const errorData = await response.json();

          errorMessage =
            errorData.detail ||
            errorData.error ||
            errorMessage;
        } catch {
          // Use default error message.
        }

        throw new Error(errorMessage);
      }

      // ====================================
      // CHECK STREAM SUPPORT
      // ====================================

      if (!response.body) {
        throw new Error(
          "Streaming is not supported by this browser."
        );
      }

      // ====================================
      // READ STREAM
      // ====================================

      const reader = response.body.getReader();
      const decoder = new TextDecoder();

      let lastUpdate = 0;

      while (true) {
        const { done, value } = await reader.read();

        if (done) break;

        aiReply += decoder.decode(value, {
          stream: true,
        });

        if (Date.now() - lastUpdate >= 50) {
          const partialMessages = [
            ...updatedMessages,
            {
              role: "assistant",
              content: aiReply,
            },
          ];

          updateChat(chatId, partialMessages);
          setStreamingText(aiReply);

          lastUpdate = Date.now();
        }
      }

      // Flush remaining decoder bytes.

      aiReply += decoder.decode();

      if (!aiReply.trim()) {
        throw new Error(
          "JESSY returned an empty response."
        );
      }

      // ====================================
      // FINAL AI RESPONSE
      // ====================================

      const finalMessages = [
        ...updatedMessages,
        {
          role: "assistant",
          content: aiReply.trim(),
        },
      ];

      updateChat(chatId, finalMessages);
      setStreamingText("");

      // Save completed conversation.

      await saveCloudChat({
        ...chat,
        messages: finalMessages,
      });
    } catch (error) {
      console.error("JESSY AI chat error:", error);

      const errorText = aiReply
        ? aiReply +
          "\n\n*Connection interrupted. Please try again.*"
        : `Unable to complete your request. ${error.message}`;

      const finalMessages = [
        ...updatedMessages,
        {
          role: "assistant",
          content: errorText,
        },
      ];

      updateChat(chatId, finalMessages);
      setStreamingText("");

      try {
        await saveCloudChat({
          ...chat,
          messages: finalMessages,
        });
      } catch (saveError) {
        setCloudError(
          "Cloud save failed: " +
            saveError.message +
            ". Your latest conversation may not be saved online."
        );
      }
    } finally {
      setLoading(false);
      setStreamingText("");
    }
  }

  // ========================================
  // DELETE INDIVIDUAL CONVERSATION
  // ========================================

  async function deleteChat(id) {
    if (loading || !user?.id) return;

    const { error } = await supabase
      .from("chats")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) {
      setCloudError(
        "Unable to delete chat: " + error.message
      );
      return;
    }

    setChats((previous) =>
      previous.filter((chat) => chat.id !== id)
    );

    if (activeChatId === id) {
      const remainingChats = chats.filter(
        (chat) => chat.id !== id
      );

      setActiveChatId(
        remainingChats[0]?.id ?? null
      );

      setInput("");
    }
  }

  // ========================================
  // DELETE ALL CONVERSATIONS
  // ========================================

  async function deleteAllChats() {
    if (
      loading ||
      !user?.id ||
      chats.length === 0
    ) {
      return;
    }

    const confirmed = window.confirm(
      "Are you sure you want to delete all conversations?"
    );

    if (!confirmed) return;

    const { error } = await supabase
      .from("chats")
      .delete()
      .eq("user_id", user.id);

    if (error) {
      setCloudError(
        "Unable to delete conversations: " +
          error.message
      );
      return;
    }

    setChats([]);
    setActiveChatId(null);
    setInput("");
    setStreamingText("");
  }

  // ========================================
  // SIGN OUT
  // ========================================

  async function signOut() {
    if (loading) return;

    const { error } = await supabase.auth.signOut();

    if (error) {
      setCloudError(
        "Sign out failed: " + error.message
      );
    }
  }

  // ========================================
  // AUTHENTICATION LOADING
  // ========================================

  if (authLoading) {
    return (
      <div className="auth-loading">
        Loading JESSY AI...
      </div>
    );
  }

  // ========================================
  // AUTHENTICATION REQUIRED
  // ========================================

  if (!session) {
    return <AuthScreen />;
  }

  // ========================================
  // MAIN JESSY AI INTERFACE
  // ========================================

  return (
    <div className="app">
      {/* SIDEBAR */}

      <aside className="sidebar">
        <div className="brand">
          <div className="brand-orb">
            <span>J</span>
          </div>

          <div className="brand-name">
            <strong>JESSY AI</strong>
            <small>INTELLIGENCE SYSTEM</small>
          </div>
        </div>

        <button
          className="new-chat-button"
          onClick={newChat}
          disabled={loading || chatLoading}
        >
          + New Chat
        </button>

        {/* CHAT HISTORY */}

        <div className="history-title">
          {chats.length > 0 && (
            <button
              className="delete-all-button"
              onClick={deleteAllChats}
              disabled={loading}
            >
              Delete All Chats
            </button>
          )}

          CHAT HISTORY
        </div>

        <div className="chat-history">
          {chatLoading && (
            <p className="history-status">
              Loading chats...
            </p>
          )}

          {!chatLoading && chats.length === 0 && (
            <p className="history-status">
              No conversations yet.
            </p>
          )}

          {chats.map((chat) => (
            <div
              key={chat.id}
              className={`history-item ${
                activeChatId === chat.id ? "active" : ""
              }`}
            >
              <button
                className="history-open"
                onClick={() => openChat(chat.id)}
                title={chat.title}
                disabled={loading}
              >
                {chat.title}
              </button>

              <button
                className="history-delete"
                onClick={() => deleteChat(chat.id)}
                title="Delete conversation"
                disabled={loading}
              >
                ×
              </button>
            </div>
          ))}
        </div>

        {/* ACCOUNT */}

        <div className="account-panel">
          <span title={user.email}>
            {user.email}
          </span>

          <button
            onClick={signOut}
            disabled={loading}
          >
            Sign Out
          </button>
        </div>

        <div className="sidebar-bottom">
          UBINTZE TECHNOLOGIES
        </div>
      </aside>

      {/* MAIN CHAT AREA */}

      <main className="chat-area">
        {/* HEADER */}

        <header className="header">
          <h3>JESSY AI V4.1</h3>
        </header>

        {/* CLOUD ERROR */}

        {cloudError && (
          <div className="cloud-error">
            {cloudError}
          </div>
        )}

        {/* MESSAGES */}

        <div className="messages">
          {messages.length === 0 && (
            <div className="welcome">
              <h1>Hello, I'm JESSY AI.</h1>

              <p>
                Your AI. Your Ideas. Your Future.
              </p>

              <p>
                How can I help you today?
              </p>
            </div>
          )}

          {messages.map((message, index) => (
            <div
              key={`${activeChatId}-${index}`}
              className={`message ${message.role}`}
            >
              <div className="message-name">
                {message.role === "user"
                  ? "You"
                  : "JESSY AI"}
              </div>

              <div className="message-content">
                <ReactMarkdown
                  remarkPlugins={MARKDOWN_PLUGINS}
                >
                  {message.content || ""}
                </ReactMarkdown>
              </div>
            </div>
          ))}

          {/* THINKING INDICATOR */}

          {loading && !streamingText && (
            <div className="message assistant">
              <div className="message-name">
                JESSY AI
              </div>

              <p>Thinking...</p>
            </div>
          )}
        </div>

        {/* MESSAGE INPUT */}

        <div className="input-area">
          <textarea
            value={input}
            onChange={(event) =>
              setInput(event.target.value)
            }
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.shiftKey
              ) {
                event.preventDefault();
                sendMessage();
              }
            }}
            placeholder="Ask JESSY AI anything..."
            rows={2}
            disabled={loading || chatLoading}
          />

          <button
            onClick={sendMessage}
            disabled={
              loading ||
              !input.trim() ||
              chatLoading
            }
          >
            {loading ? "..." : "Send"}
          </button>
        </div>

        {/* FOOTER */}

        <footer>
          JESSY AI by UBINTZE TECHNOLOGIES
        </footer>
      </main>
    </div>
  );
}
