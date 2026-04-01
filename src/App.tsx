import React, { useState, useRef, useEffect } from "react";
import { useDropzone } from "react-dropzone";
import { GoogleGenAI } from "@google/genai";
import Markdown from "react-markdown";
import { Upload, Send, FileText, Loader2, User, Bot, Trash2, LogOut, History, Plus, ChevronLeft, ChevronRight } from "lucide-react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { auth, db, logout, handleFirestoreError, OperationType } from "./firebase";
import { onAuthStateChanged, User as FirebaseUser } from "firebase/auth";
import { collection, addDoc, updateDoc, doc, onSnapshot, query, where, orderBy, Timestamp, deleteDoc, getDoc } from "firebase/firestore";
import { Login } from "./components/Login";
import { motion, AnimatePresence } from "framer-motion";

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface Message {
  role: "user" | "bot";
  content: string;
}

export default function App() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [extractedText, setExtractedText] = useState<string>("");
  const [isExtracting, setIsExtracting] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState<string>("");
  const [chatHistory, setChatHistory] = useState<any[]>([]);
  const [currentChatId, setCurrentChatId] = useState<string | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setUser(user);
      setIsAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) return;

    const q = query(
      collection(db, "chats"),
      where("uid", "==", user.uid),
      orderBy("createdAt", "desc")
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const history = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
      setChatHistory(history);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, "chats");
    });

    return () => unsubscribe();
  }, [user]);

  const scrollToBottom = () => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const onDrop = async (acceptedFiles: File[]) => {
    const selectedFile = acceptedFiles[0];
    if (selectedFile && selectedFile.type === "application/pdf") {
      setFile(selectedFile);
      setExtractedText("");
      setMessages([]);
      setIsExtracting(true);

      const formData = new FormData();
      formData.append("pdf", selectedFile);

      try {
        const response = await fetch("/api/extract-pdf", {
          method: "POST",
          body: formData,
        });

        if (!response.ok) throw new Error("Failed to extract text");

        const data = await response.json();
        setExtractedText(data.text);

        // Save new chat session to Firestore
        if (user) {
          const chatRef = await addDoc(collection(db, "chats"), {
            uid: user.uid,
            fileName: selectedFile.name,
            extractedText: data.text,
            messages: [],
            createdAt: Timestamp.now()
          });
          setCurrentChatId(chatRef.id);
        }
      } catch (error) {
        console.error("Error:", error);
        alert("Failed to extract text from PDF. Please try again.");
      } finally {
        setIsExtracting(false);
      }
    } else {
      alert("Please upload a valid PDF file.");
    }
  };

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { "application/pdf": [".pdf"] },
    multiple: false,
  });

  const handleSend = async () => {
    if (!input.trim() || !extractedText || isLoading) return;

    const userMessage = input.trim();
    const userMessageObj: Message = { role: "user", content: userMessage };
    setInput("");
    setMessages((prev) => [...prev, userMessageObj]);
    setIsLoading(true);

    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
      setLoadingStatus("Analyzing document context...");
      
      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `Context from PDF:\n\n${extractedText.substring(0, 30000)}\n\nUser Question: ${userMessage}`,
              },
            ],
          },
        ],
        config: {
          systemInstruction: "You are a helpful assistant that answers questions based on the provided PDF content. If the answer is not in the PDF, say you don't know based on the provided context.",
        },
      });

      setLoadingStatus("Formulating response...");
      const botMessage = response.text || "I'm sorry, I couldn't generate a response.";
      
      setMessages((prev) => {
        const newMessages: Message[] = [...prev, { role: "bot", content: botMessage }];
        if (currentChatId) {
          updateDoc(doc(db, "chats", currentChatId), {
            messages: newMessages
          }).catch(err => handleFirestoreError(err, OperationType.UPDATE, `chats/${currentChatId}`));
        }
        return newMessages;
      });
    } catch (error) {
      console.error("Error calling Gemini API:", error);
      setMessages((prev) => [
        ...prev,
        { role: "bot", content: "Sorry, there was an error processing your request." },
      ]);
    } finally {
      setIsLoading(false);
      setLoadingStatus("");
    }
  };

const reset = () => {
  setFile(null);
  setExtractedText("");
  setMessages([]);
  setInput("");
  setCurrentChatId(null);
};

const loadChat = (chat: any) => {
  setCurrentChatId(chat.id);
  setFile({ name: chat.fileName } as File);
  setExtractedText(chat.extractedText);
  setMessages(chat.messages || []);
};

const deleteChat = async (e: React.MouseEvent, chatId: string) => {
  e.stopPropagation();
  try {
    await deleteDoc(doc(db, "chats", chatId));
    if (currentChatId === chatId) reset();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `chats/${chatId}`);
  }
};

if (isAuthLoading) {
  return (
    <div className="min-h-screen bg-zinc-50 flex items-center justify-center">
      <Loader2 className="animate-spin text-zinc-400" size={32} />
    </div>
  );
}

if (!user) {
  return <Login />;
}

return (
  <div className="min-h-screen bg-gradient-to-br from-red-500 to-blue-600 text-white font-sans selection:bg-white/20 flex overflow-hidden">
    {/* Sidebar */}
    <AnimatePresence mode="wait">
      {isSidebarOpen && (
        <motion.aside
          initial={{ x: -300, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: -300, opacity: 0 }}
          className="w-72 bg-black/40 backdrop-blur-xl border-r border-white/10 flex flex-col shrink-0"
        >
          <div className="p-4 border-b border-white/10 flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold text-sm text-white/90">
              <History size={18} />
              Recent Chats
            </div>
            <button
              onClick={reset}
              className="p-1.5 hover:bg-white/10 rounded-lg text-white/60 hover:text-white transition-colors"
              title="New Chat"
            >
              <Plus size={18} />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {chatHistory.map((chat) => (
              <div
                key={chat.id}
                onClick={() => loadChat(chat)}
                className={cn(
                  "group flex items-center justify-between p-3 rounded-xl cursor-pointer transition-all text-sm",
                  currentChatId === chat.id ? "bg-white text-zinc-900 shadow-lg" : "hover:bg-white/10 text-white/70 hover:text-white"
                )}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <FileText size={16} className="shrink-0" />
                  <span className="truncate font-medium">{chat.fileName}</span>
                </div>
                <button
                  onClick={(e) => deleteChat(e, chat.id)}
                  className={cn(
                    "p-1 rounded-md opacity-0 group-hover:opacity-100 transition-opacity",
                    currentChatId === chat.id ? "hover:bg-black/10" : "hover:bg-white/10"
                  )}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            {chatHistory.length === 0 && (
              <div className="p-8 text-center">
                <p className="text-xs text-white/40">No previous chats found.</p>
              </div>
            )}
          </div>
          <div className="p-4 border-t border-white/10 flex items-center justify-between bg-black/20">
            <div className="flex items-center gap-3 min-w-0">
              <img src={user.photoURL || ""} alt="" className="w-8 h-8 rounded-full bg-white/20" referrerPolicy="no-referrer" />
              <div className="min-w-0">
                <p className="text-xs font-semibold truncate text-white">{user.displayName}</p>
                <p className="text-[10px] text-white/50 truncate">{user.email}</p>
              </div>
            </div>
            <button
              onClick={logout}
              className="p-2 hover:bg-white/10 rounded-lg text-white/60 hover:text-white transition-colors"
              title="Logout"
            >
              <LogOut size={16} />
            </button>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>

    <div className="flex-1 flex flex-col min-w-0 relative">
      {/* Sidebar Toggle */}
      <button
        onClick={() => setIsSidebarOpen(!isSidebarOpen)}
        className="absolute left-4 top-1/2 -translate-y-1/2 z-50 p-1.5 bg-white border border-zinc-200 rounded-full shadow-sm hover:bg-zinc-50 transition-all"
      >
        {isSidebarOpen ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
      </button>

      <div className="max-w-4xl mx-auto w-full px-4 py-8 h-screen flex flex-col">
        {/* Header */}
        <header className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center text-zinc-900 shadow-xl">
              <FileText size={24} />
            </div>
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-white">PDF AI Chat</h1>
            </div>
          </div>
          {file && (
            <button
              onClick={reset}
              className="p-2 hover:bg-white/10 rounded-lg transition-colors text-white/60 hover:text-white"
              title="Upload new file"
            >
              <Trash2 size={20} />
            </button>
          )}
        </header>

        {/* Main Content */}
        <main className="flex-1 flex flex-col min-h-0 bg-black/30 backdrop-blur-xl rounded-2xl border border-white/10 shadow-2xl overflow-hidden">
          {!file ? (
            <div
              {...getRootProps()}
              className={cn(
                "flex-1 flex flex-col items-center justify-center p-12 border-2 border-dashed transition-all cursor-pointer",
                isDragActive ? "border-white bg-white/10" : "border-white/20 hover:border-white/40"
              )}
            >
              <input {...getInputProps()} />
              <div className="w-16 h-16 bg-white/10 rounded-full flex items-center justify-center mb-4 text-white/40">
                <Upload size={32} />
              </div>
              <h2 className="text-lg font-medium mb-2 text-white">Drop your PDF here</h2>
              <p className="text-white/50 text-sm">or click to browse files</p>
            </div>
          ) : (
            <div className="flex-1 flex flex-col min-h-0">
              {/* File Info Bar */}
              <div className="px-6 py-3 border-b border-white/10 bg-white/5 flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-medium text-white/80 truncate">
                  <FileText size={16} className="shrink-0" />
                  <span className="truncate">{file.name}</span>
                </div>
                {isExtracting && (
                  <div className="flex items-center gap-2 text-xs text-white/40 animate-pulse">
                    <Loader2 size={12} className="animate-spin" />
                    Extracting text...
                  </div>
                )}
              </div>

              {/* Chat Area */}
              <div className="flex-1 overflow-y-auto p-6 space-y-6">
                {isExtracting && messages.length === 0 && (
                  <div className="h-full flex flex-col items-center justify-center text-center max-w-xs mx-auto animate-in fade-in zoom-in duration-300">
                    <div className="w-16 h-16 bg-white/10 rounded-2xl flex items-center justify-center mb-6 text-white/40 relative">
                      <FileText size={32} className="animate-pulse" />
                      <div className="absolute -bottom-1 -right-1 w-6 h-6 bg-white rounded-full flex items-center justify-center shadow-sm border border-white/10">
                        <Loader2 size={12} className="animate-spin text-zinc-900" />
                      </div>
                    </div>
                    <h3 className="text-sm font-semibold mb-1 text-white">Reading Document</h3>
                    <p className="text-xs text-white/40 leading-relaxed">
                      We're extracting text and preparing the AI model for your questions.
                    </p>
                  </div>
                )}

                {messages.length === 0 && !isExtracting && (
                  <div className="h-full flex flex-col items-center justify-center text-center max-w-xs mx-auto">
                    <div className="w-12 h-12 bg-white/10 rounded-full flex items-center justify-center mb-4 text-white/40">
                      <Bot size={24} />
                    </div>
                    <p className="text-sm text-white/50">
                      The PDF text has been extracted. Ask me anything about it!
                    </p>
                  </div>
                )}

                {messages.map((msg, idx) => (
                  <div
                    key={idx}
                    className={cn(
                      "flex gap-4 max-w-[85%]",
                      msg.role === "user" ? "ml-auto flex-row-reverse" : "mr-auto"
                    )}
                  >
                    <div
                      className={cn(
                        "w-8 h-8 rounded-lg flex items-center justify-center shrink-0 shadow-lg",
                        msg.role === "user" ? "bg-white text-zinc-900" : "bg-white/10 text-white"
                      )}
                    >
                      {msg.role === "user" ? <User size={16} /> : <Bot size={16} />}
                    </div>
                    <div
                      className={cn(
                        "p-4 rounded-2xl text-sm leading-relaxed shadow-sm",
                        msg.role === "user"
                          ? "bg-white text-zinc-900 rounded-tr-none"
                          : "bg-white/10 text-white/90 rounded-tl-none border border-white/5"
                      )}
                    >
                      <div className="markdown-body prose prose-invert prose-sm max-w-none">
                        <Markdown>{msg.content}</Markdown>
                      </div>
                    </div>
                  </div>
                ))}
                {isLoading && (
                  <div className="flex gap-4 mr-auto max-w-[85%] animate-in fade-in slide-in-from-bottom-2 duration-300">
                    <div className="w-8 h-8 rounded-lg bg-white/10 text-white flex items-center justify-center shrink-0">
                      <Bot size={16} />
                    </div>
                    <div className="p-4 rounded-2xl bg-white/10 text-white/90 rounded-tl-none flex flex-col gap-2 shadow-sm border border-white/5">
                      <div className="flex items-center gap-2 text-xs font-medium text-white/50">
                        <Loader2 size={12} className="animate-spin" />
                        {loadingStatus || "Thinking..."}
                      </div>
                      <div className="flex gap-1">
                        <div className="w-1.5 h-1.5 bg-white/30 rounded-full animate-bounce [animation-delay:-0.3s]" />
                        <div className="w-1.5 h-1.5 bg-white/30 rounded-full animate-bounce [animation-delay:-0.15s]" />
                        <div className="w-1.5 h-1.5 bg-white/30 rounded-full animate-bounce" />
                      </div>
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Input Area */}
              <div className="p-4 border-t border-white/10">
                <div className="relative flex items-center">
                  <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleSend()}
                    placeholder={extractedText ? "Ask a question..." : "Extracting text..."}
                    disabled={!extractedText || isLoading}
                    className="w-full pl-4 pr-12 py-3 bg-white/10 border-none rounded-xl text-sm text-white placeholder:text-white/30 focus:ring-2 focus:ring-white/50 transition-all disabled:opacity-50"
                  />
                  <button
                    onClick={handleSend}
                    disabled={!input.trim() || !extractedText || isLoading}
                    className="absolute right-2 p-2 bg-white text-zinc-900 rounded-lg hover:bg-white/90 transition-colors disabled:opacity-50"
                  >
                    <Send size={18} />
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>

        {/* Footer */}
        <footer className="mt-6 text-center">
          <p className="text-[10px] text-white/30 uppercase tracking-[0.2em] font-semibold">
            Secure Document Analysis & bull; Local Processing
          </p>
        </footer>
      </div>
    </div>
  </div>
);
}
