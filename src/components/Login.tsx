import React from "react";
import { signInWithGoogle } from "../firebase";
import { FileText, LogIn } from "lucide-react";

export function Login() {
  const handleLogin = async () => {
    try {
      await signInWithGoogle();
    } catch (error) {
      console.error("Login failed:", error);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-red-500 to-blue-600 flex items-center justify-center p-4 text-white">
      <div className="max-w-md w-full bg-black/30 backdrop-blur-xl rounded-3xl border border-white/20 shadow-2xl p-8 text-center animate-in fade-in zoom-in duration-500">
        <div className="w-16 h-16 bg-white rounded-2xl flex items-center justify-center text-zinc-900 mx-auto mb-6 shadow-xl">
          <FileText size={32} />
        </div>
        <h1 className="text-2xl font-bold tracking-tight mb-2">Welcome to PDF AI Chat</h1>
        <p className="text-white/60 text-sm mb-8 leading-relaxed">
          Upload your documents, extract insights, and chat with your PDFs using advanced AI. Sign in to save your chat history.
        </p>
        
        <button
          onClick={handleLogin}
          className="w-full flex items-center justify-center gap-3 py-3 px-4 bg-white text-zinc-900 rounded-xl font-medium hover:bg-white/90 transition-all active:scale-[0.98] shadow-lg"
        >
          <LogIn size={20} />
          Sign in with Google
        </button>
        
        <div className="mt-8 pt-8 border-t border-white/10">
          <p className="text-[10px] text-white/30 uppercase tracking-[0.2em] font-semibold">
            Secure Document Analysis &bull; Private Processing
          </p>
        </div>
      </div>
    </div>
  );
}
