
import React, { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { supabase } from "./supabaseClient";
import "./App.css";

// ==========================================
// JESSY AI V4.2 CONFIGURATION
// ==========================================

const API_URL = (
  import.meta.env.VITE_API_URL ||
  "https://jesssy-ai.onrender.com"
).replace(/\/+$/, "");

const CHAT_STREAM_URL = `${API_URL}/api/chat/stream`;
const MAX_HISTORY_MESSAGES = 10;
const MARKDOWN_PLUGINS = [remarkGfm];

const GUEST_STORAGE_KEY = "jessy_ai_guest_chats_v1";
const GUEST_MODE_KEY = "jessy_ai_guest_mode_v1";

// ==========================================
// AUTHENTICATION SCREEN
// ==========================================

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

  async function handleGoogleSignIn() {
    setError("");
    setNotice("");
    setLoading(true);

    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: window.location.origin,
          queryParams: {
            prompt: "select_account",
          },
        },
      });

      if (error) throw error;
    } catch (err) {
      setError(err.message || "Google sign-in failed.");
      setLoading(false);
    }
  }

  function handleGuest() {
    setError("");
    setNotice("");
    onGuest();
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

        {error && (
          <p className="auth-error">{error}</p>
        )}

        {notice && (
          <p className="auth-notice">{notice}</p>
        )}

        <button
          type="button"
          className="google-signin-button"
          onClick={handleGoogleSignIn}
          disabled={loading}
        >
          {loading ? "Please wait..." : "Continue with Google"}
        </button>

        <div className="auth-divider">
          <span>OR</span>
        </div>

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

        <button
          type="button"
          className="guest-mode-button"
          onClick={handleGuest}
          disabled={loading}
        >
          Continue as Guest
        </button>

        <p className="auth-description">
          Guest conversations are saved only in this browser.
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
  const [guestMode, setGuestMode] = useState(false);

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

          if (newSession) {
            setGuestMode(false);
            localStorage.removeItem(GUEST_MODE_KEY);
          }
        }
      }
    );

    async function restoreSession() {
      try {
        const { data, error } = await supabase.auth.getSession();

        if (error) throw error;

        if (mounted && !authEventReceived.current) {
          const restoredSession = data?.session ?? null;

          setSession(restoredSession);

          if (!restoredSession) {
            const savedGuestMode =
              localStorage.getItem(GUEST_MODE_KEY) === "true";

            setGuestMode(savedGuestMode);
          }
        }
      } catch (error) {
        console.error(
          "JESSY session restoration error:",
          error
        );

        if (mounted) {
          setSession(null);
          setGuestMode(
            localStorage.getItem(GUEST_MODE_KEY) === "true"
          );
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
  // LOAD AND SAVE GUEST CONVERSATIONS
  // ========================================

  useEffect(() => {
    if (!guestMode || user) return;

    try {
      const stored = localStorage.getItem(GUEST_STORAGE_KEY);
      const parsed = stored ? JSON.parse(stored) : [];

      const guestChats = Array.isArray(parsed) ? parsed : [];

      setChats(guestChats);

      setActiveChatId(
        guestChats[0]?.id ?? null
      );
    } catch (error) {
      console.error("Guest history loading error:", error);
      setChats([]);
      setActiveChatId(null);
    }
  }, [guestMode, user?.id]);

  useEffect(() => {
    if (!guestMode || user) return;

    try {
      localStorage.setItem(
        GUEST_STORAGE_KEY,
        JSON.stringify(chats)
      );
    } catch (error) {
      console.error("Guest history save error:", error);
      setCloudError(
        "Unable to save guest history in this browser."
      );
    }
  }, [chats, guestMode, user?.id]);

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
  // ENTER GUEST MODE
  // ========================================

  function enterGuestMode() {
    setSession(null);
    setGuestMode(true);
    localStorage.setItem(GUEST_MODE_KEY, "true");
    setCloudError("");
    setInput("");
  }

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
      (!user && !guestMode) ||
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

    if (!chatId) {
      chatId = crypto.randomUUID();

      chat = {
        id: chatId,
        user_id: user?.id ?? null,
        title:
          text.length > 35
            ? text.slice(0, 35) + "..."
            : text,
        messages: updatedMessages,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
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
      // Signed-in users save to Supabase.
      // Guests save only to local browser storage.

      if (user) {
        await saveCloudChat(chat);
      }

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

      if (!response.body) {
        throw new Error(
          "Streaming is not supported by this browser."
        );
      }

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

      aiReply += decoder.decode();

      if (!aiReply.trim()) {
        throw new Error(
          "JESSY returned an empty response."
        );
      }

      const finalMessages = [
        ...updatedMessages,
        {
          role: "assistant",
          content: aiReply.trim(),
        },
      ];

      updateChat(chatId, finalMessages);
      setStreamingText("");

      if (user) {
        await saveCloudChat({
          ...chat,
          messages: finalMessages,
        });
      }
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

      if (user) {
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
    if (loading) return;

    if (user?.id) {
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
      chats.length === 0
    ) {
      return;
    }

    const confirmed = window.confirm(
      "Are you sure you want to delete all conversations?"
    );

    if (!confirmed) return;

    if (user?.id) {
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
    }

    setChats([]);
    setActiveChatId(null);
    setInput("");
    setStreamingText("");

    if (guestMode) {
      localStorage.removeItem(GUEST_STORAGE_KEY);
    }
  }

  // ========================================
  // SIGN OUT / EXIT GUEST MODE
  // ========================================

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

  if (!session && !guestMode) {
    return <AuthScreen onGuest={enterGuestMode} />;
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
          <span title={guestMode ? "Guest Mode" : user?.email}>
            {guestMode ? "Guest Mode" : user?.email}
          </span>

          <button
            onClick={signOut}
            disabled={loading}
          >
            {guestMode ? "Exit Guest Mode" : "Sign Out"}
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
          <h3>JESSY AI V4.2</h3>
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
        </div>

        {/* STREAMING PREVIEW */}

        {loading && streamingText && (
          <div className="message assistant">
            <div className="message-name">
              JESSY AI
            </div>

            <div className="message-content">
              <ReactMarkdown
                remarkPlugins={MARKDOWN_PLUGINS}
              >
                {streamingText}
              </ReactMarkdown>
            </div>
          </div>
        )}

        {/* THINKING INDICATOR */}

        {loading && !streamingText && (
          <div className="message assistant">
            <div className="message-name">
              JESSY AI
            </div>

            <p>Thinking...</p>
          </div>
        )}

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
