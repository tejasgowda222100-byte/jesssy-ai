
import React, { useEffect, useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { supabase } from "./supabaseClient";
import "./App.css";

// Production backend URL, with optional Vercel environment override.
const API_URL = (
  import.meta.env.VITE_API_URL ||
  "https://jesssy-ai.onrender.com"
).replace(/\/+$/, "");

const MAX_HISTORY_MESSAGES = 10;
const MARKDOWN_PLUGINS = [remarkGfm];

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
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });

        if (error) throw error;

        if (!data.session) {
          setNotice(
            "Account created. Check your email to confirm your account, then sign in."
          );
        } else {
          setNotice("Account created successfully.");
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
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
        <p className="auth-subtitle">UBINTZE TECHNOLOGIES</p>

        <h2>
          {mode === "login" ? "Welcome back" : "Create your account"}
        </h2>

        <p className="auth-description">
          {mode === "login"
            ? "Sign in to continue to your AI assistant."
            : "Create an account to start using JESSY AI."}
        </p>

        <form onSubmit={handleAuth} className="auth-form">
          <label htmlFor="auth-email">Email address</label>

          <input
            id="auth-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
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
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 6 characters"
            minLength={6}
            required
          />

          {error && <p className="auth-error">{error}</p>}
          {notice && <p className="auth-notice">{notice}</p>}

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

        <footer>JESSY AI by UBINTZE TECHNOLOGIES</footer>
      </section>
    </main>
  );
}

export default function App() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [chats, setChats] = useState([]);
  const [activeChatId, setActiveChatId] = useState(null);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [chatLoading, setChatLoading] = useState(false);
  const [cloudError, setCloudError] = useState("");

  const user = session?.user;

  // Restore the signed-in session and listen for login/logout changes.
  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data, error }) => {
      if (!mounted) return;

      if (error) console.error("Session error:", error);

      setSession(data?.session ?? null);
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      if (mounted) setSession(newSession);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // Load only this signed-in user's conversations from Supabase.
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

      const { data, error } = await supabase
        .from("chats")
        .select("id, user_id, title, messages, created_at, updated_at")
        .eq("user_id", user.id)
        .order("updated_at", { ascending: false });

      if (cancelled) return;

      if (error) {
        console.error("Chat loading error:", error);
        setCloudError(
          "Unable to load cloud chat history: " + error.message
        );
        setChats([]);
      } else {
        setChats(
          (data || []).map((chat) => ({
            ...chat,
            messages: Array.isArray(chat.messages)
              ? chat.messages
              : [],
          }))
        );
      }

      setChatLoading(false);
    }

    loadCloudChats();

    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  const activeChat = useMemo(
    () => chats.find((chat) => chat.id === activeChatId),
    [chats, activeChatId]
  );

  const messages = activeChat?.messages || [];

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
      .upsert(row, { onConflict: "id" });

    if (error) {
      console.error("Cloud save error:", error);
      throw error;
    }
  }

  function newChat() {
    if (loading) return;

    setActiveChatId(null);
    setInput("");
    setCloudError("");
  }

  function openChat(id) {
    if (loading) return;

    setActiveChatId(id);
    setInput("");
    setCloudError("");
  }

  function updateChat(id, newMessages) {
    setChats((previous) =>
      previous.map((chat) =>
        chat.id === id
          ? { ...chat, messages: newMessages }
          : chat
      )
    );
  }

  async function sendMessage() {
    if (!input.trim() || loading || !user) return;

    const text = input.trim();
    const userMessage = { role: "user", content: text };
    const previousMessages = [...messages];
    const updatedMessages = [...previousMessages, userMessage];

    let chatId = activeChatId;
    let chat;

    if (!chatId) {
      chatId = crypto.randomUUID();

      chat = {
        id: chatId,
        title: text.length > 35 ? text.slice(0, 35) + "..." : text,
        messages: updatedMessages,
      };

      setChats((previous) => [chat, ...previous]);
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
    setCloudError("");

    let aiReply = "";

    try {
      // Save the user's message to their cloud conversation first.
      await saveCloudChat(chat);

      // Connect to the production Render backend.
      const response = await fetch(`${API_URL}/api/chat/stream`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: userMessage.content,
          history: previousMessages
            .slice(-MAX_HISTORY_MESSAGES)
            .map((message) => ({
              role: message.role,
              content: message.content,
            })),
        }),
      });

      if (!response.ok) {
        let errorMessage = "JESSY server error.";

        try {
          const errorData = await response.json();
          errorMessage = errorData.detail || errorMessage;
        } catch {
          // Keep default error.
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

        aiReply += decoder.decode(value, { stream: true });

        if (Date.now() - lastUpdate >= 50) {
          updateChat(chatId, [
            ...updatedMessages,
            { role: "assistant", content: aiReply },
          ]);

          lastUpdate = Date.now();
        }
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

      await saveCloudChat({
        ...chat,
        messages: finalMessages,
      });
    } catch (error) {
      console.error("JESSY chat error:", error);

      const errorText = aiReply
        ? aiReply + "\n\n*Connection interrupted. Please try again.*"
        : `Unable to complete your request. ${error.message}`;

      const finalMessages = [
        ...updatedMessages,
        { role: "assistant", content: errorText },
      ];

      updateChat(chatId, finalMessages);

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
    }
  }

  async function deleteChat(id) {
    if (loading) return;

    const { error } = await supabase
      .from("chats")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) {
      setCloudError("Unable to delete chat: " + error.message);
      return;
    }

    setChats((previous) =>
      previous.filter((chat) => chat.id !== id)
    );

    if (activeChatId === id) {
      setActiveChatId(null);
    }
  }

  async function deleteAllChats() {
    if (loading || chats.length === 0) return;

    if (
      !window.confirm(
        "Are you sure you want to delete all conversations?"
      )
    ) {
      return;
    }

    const { error } = await supabase
      .from("chats")
      .delete()
      .eq("user_id", user.id);

    if (error) {
      setCloudError(
        "Unable to delete conversations: " + error.message
      );
      return;
    }

    setChats([]);
    setActiveChatId(null);
    setInput("");
  }

  async function signOut() {
    if (loading) return;

    const { error } = await supabase.auth.signOut();

    if (error) {
      setCloudError("Sign out failed: " + error.message);
    }
  }

  if (authLoading) {
    return (
      <div className="auth-loading">
        Loading JESSY AI...
      </div>
    );
  }

  if (!session) return <AuthScreen />;

  return (
    <div className="app">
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
          disabled={loading}
        >
          + New Chat
        </button>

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
            <p className="history-status">Loading chats...</p>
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

        <div className="account-panel">
          <span title={user.email}>{user.email}</span>

          <button onClick={signOut} disabled={loading}>
            Sign Out
          </button>
        </div>

        <div className="sidebar-bottom">
          UBINTZE TECHNOLOGIES
        </div>
      </aside>

      <main className="chat-area">
        <header className="header">
          <h3>JESSY AI V3.0</h3>
        </header>

        {cloudError && (
          <div className="cloud-error">{cloudError}</div>
        )}

        <div className="messages">
          {messages.length === 0 && (
            <div className="welcome">
              <h1>Hello, I'm JESSY AI.</h1>
              <p>How can I help you today?</p>
            </div>
          )}

          {messages.map((message, index) => (
            <div
              key={`${activeChatId}-${index}`}
              className={`message ${message.role}`}
            >
              <div className="message-name">
                {message.role === "user" ? "You" : "JESSY AI"}
              </div>

              <div className="message-content">
                <ReactMarkdown remarkPlugins={MARKDOWN_PLUGINS}>
                  {message.content}
                </ReactMarkdown>
              </div>
            </div>
          ))}

          {loading && (
            <div className="message assistant">
              <div className="message-name">JESSY AI</div>
              <p>Thinking...</p>
            </div>
          )}
        </div>

        <div className="input-area">
          <textarea
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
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
              loading || !input.trim() || chatLoading
            }
          >
            {loading ? "..." : "Send"}
          </button>
        </div>

        <footer>
          JESSY AI by UBINTZE TECHNOLOGIES
        </footer>
      </main>
    </div>
  );
}
